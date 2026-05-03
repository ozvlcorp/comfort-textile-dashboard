
# Telegram Debt Reminder Design
**Date:** 2026-03-13
**Projects:** comfort-textile-dashboard (frontend) + tx-electronics-bot (backend)
**Status:** Approved

---

## Overview

Add a Telegram button to each row in the CounterpartyPage (both Qarzdorlar and Kreditorlar tabs). Pressing it opens a modal with a pre-filled, editable debt reminder message. Pressing Send calls the bot's new webhook endpoint which finds the counterparty's registered Telegram user and delivers the message.

---

## Prerequisites

- `VITE_BOT_API_URL` — URL of the tx-electronics-bot backend (e.g. `http://localhost:4000`)
- `VITE_BOT_API_KEY` — shared secret for authenticating dashboard → bot requests
- `DASHBOARD_API_KEY` — env var on the bot side matching the above

---

## Section 1: Telegram Status Check (Dashboard)

### Problem
`/report/counterparty` (used by `getDebtAndCredit`) does not return MoySklad custom attributes. We need to know which counterparties have a "Telegram ID" attribute set to enable/disable the button per row.

### Solution
After fetching the balance report, make one additional MoySklad call to fetch the "Telegram ID" attribute for all counterparties in the list:

```
GET /entity/counterparty?filter=id=<id1>;id=<id2>;...&limit=100
```

Parse the `attributes` array on each returned entity:
```typescript
const telegramAttr = entity.attributes?.find(a => a.name === 'Telegram ID')
const telegramChatId = telegramAttr?.value ? String(telegramAttr.value) : null
```

### Type Change: CounterpartyRow

Add one field to the existing `CounterpartyRow` interface in `src/api/moysklad.ts`:

```typescript
export interface CounterpartyRow {
  id: string
  name: string
  balance: number         // kopecks; positive = debtor, negative = creditor
  uuidHref: string | null
  telegramChatId: string | null  // NEW: "Telegram ID" custom attribute value
}
```

### API Change: getDebtAndCredit

**Initialize `telegramChatId: null` in the `rows.push(...)` call** (required for TypeScript):
```typescript
rows.push({
  id: r.id,
  name: r.name,
  balance: bal,
  uuidHref: r.meta?.uuidHref ?? null,
  telegramChatId: null,   // populated below after attribute fetch
})
```

Then, after building the `rows[]` array, make one additional MoySklad call using **manual URL construction** (consistent with `fetchDemandRows` pattern in the codebase — the `get()` helper double-encodes filter values):

```typescript
// Fetch Telegram IDs — batch by 100 (MoySklad filter limit)
async function fetchTelegramIds(
  ids: string[], token: string
): Promise<Map<string, string | null>> {
  const map = new Map<string, string | null>()
  const batches: string[][] = []
  for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100))

  await Promise.all(batches.map(async batch => {
    const filter = batch.map(id => `id=${id}`).join(';')
    const url = `${BASE}/entity/counterparty?filter=${encodeURIComponent(filter)}&limit=${batch.length}`
    const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
    if (!r.ok) return
    const data: { rows: Array<{ id: string; attributes?: Array<{ name: string; value: unknown }> }> } = await r.json()
    for (const e of data.rows) {
      const attr = e.attributes?.find(a => a.name === 'Telegram ID')
      map.set(e.id, attr?.value ? String(attr.value) : null)
    }
  }))
  return map
}

// In getDebtAndCredit, after building rows[]:
if (rows.length > 0) {
  const telegramMap = await fetchTelegramIds(rows.map(r => r.id), token)
  for (const row of rows) {
    row.telegramChatId = telegramMap.get(row.id) ?? null
  }
}
```

`fetchTelegramIds` is a module-private helper (not exported). Place it above `getDebtAndCredit` in `moysklad.ts`.

**Performance note:** `/report/counterparty` is limited to 1000 rows. Batches of 100 are fetched in parallel.

---

## Section 2: Telegram Button + Modal (Dashboard)

### CounterpartyPage — Row Change

Each row in both Qarzdorlar and Kreditorlar tables gets a Telegram button next to the Ko'rish button:

```tsx
<button
  disabled={!r.telegramChatId}
  onClick={() => openTelegramModal(r)}
  title={r.telegramChatId ? "Telegram orqali xabar yuborish" : "Telegram ro'yxatdan o'tmagan"}
  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs transition-all whitespace-nowrap ${
    r.telegramChatId
      ? 'border-[#2aabee] text-[#2aabee] hover:bg-[#2aabee]/10'
      : 'border-[#dfd1b8] text-[#bda07a] cursor-not-allowed opacity-50'
  }`}
>
  <Send size={11} />
  Telegram
</button>
```

### Modal State

```typescript
type TelegramModalState = {
  counterparty: CounterpartyRow
  message: string
  sending: boolean
  result: 'idle' | 'success' | 'error'
  errorMsg: string | null
}
```

Modal opens with `message` pre-filled. `cc` comes from `currencies.find(c => c.isDefault)?.isoCode` — the same value already used in the balance column (from `useAppContext().currencies`):
```typescript
function defaultMessage(row: CounterpartyRow, cc: string | undefined): string {
  const amount = (Math.abs(row.balance) / 100).toLocaleString('ru-RU', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  })
  return `Hurmatli mijoz, sizning joriy qarzingiz ${amount}${cc ? ' ' + cc : ''}. Iltimos, qarzni to\u2019lashingizni so\u2019raymiz.`
}
```

### Modal Layout

```
┌─────────────────────────────────────────────────┐
│ Telegram xabar — {counterparty.name}          ✕ │
├─────────────────────────────────────────────────┤
│                                                  │
│  ┌────────────────────────────────────────────┐  │
│  │ Hurmatli mijoz, sizning joriy qarzingiz    │  │
│  │ 1 250 000,00 UZS. Iltimos, qarzni         │  │
│  │ to'lashingizni so'raymiz.                  │  │
│  └────────────────────────────────────────────┘  │
│                                                  │
│  [Bekor qilish]              [✈ Yuborish]        │
└─────────────────────────────────────────────────┘
```

- Textarea: 4 rows, resizable, max 500 chars
- On success: brief "Xabar yuborildi ✓" green message inside modal, then auto-close after 1.5s
- On error: red error message shown, modal stays open

### Env Variables in React

`CounterpartyPage` reads bot connection details directly from Vite env — **not** from AppContext:

```typescript
const botApiUrl = import.meta.env.VITE_BOT_API_URL as string | undefined
const botApiKey = import.meta.env.VITE_BOT_API_KEY as string | undefined
```

If either is undefined (not configured), all Telegram buttons are disabled regardless of `telegramChatId`. Add `VITE_BOT_API_URL=` and `VITE_BOT_API_KEY=` to the dashboard's `.env.example`.

Before opening the modal, `CounterpartyPage` must narrow both values to `string` (e.g., `if (!botApiUrl || !botApiKey) return`) — the modal's `Props` declares them as required `string`, so the page must guard before passing them in.

### New Component

Extract the modal to `src/components/TelegramReminderModal.tsx` with props:
```typescript
interface Props {
  counterparty: CounterpartyRow
  currency: string | undefined
  onClose: () => void
  botApiUrl: string   // from import.meta.env.VITE_BOT_API_URL
  botApiKey: string   // from import.meta.env.VITE_BOT_API_KEY
}
```

---

## Section 3: Bot Webhook Endpoint

### New Route

Add to `backend/src/routes/api.ts` in tx-electronics-bot:

```
POST /api/send-debt-reminder
```

**Request headers:**
```
x-api-key: <DASHBOARD_API_KEY>
Content-Type: application/json
```

**Request body:**
```json
{
  "counterpartyId": "string",   // MoySklad counterparty UUID
  "message": "string"            // pre-rendered, user-edited message text
}
```

**Logic:**
1. Verify `request.headers['x-api-key'] === process.env.DASHBOARD_API_KEY` → 401 if mismatch
2. Validate body: both fields required, message max 4096 chars (Telegram limit) → 400 if invalid
3. `prisma.user.findFirst({ where: { moskladCounterpartyId: counterpartyId } })` → 404 if not found
4. Use the existing `sendTelegramMessage(user.telegramId, message)` helper (already defined in `api.ts`) — do **not** use `bot.telegram.sendMessage`; the `registerApiRoutes` function does not receive a `bot` instance → catch errors → 502 if fails
5. Return `200 { ok: true }`

**Error responses:**
- `401 { error: "Unauthorized" }` — wrong API key
- `400 { error: "counterpartyId and message are required" }` — missing fields
- `400 { error: "Message too long" }` — over 4096 chars
- `404 { error: "No Telegram user found for this counterparty" }` — not registered
- `502 { error: "Telegram delivery failed", detail: string }` — Telegram API error
- `200 { ok: true }` — success

**Environment variable:**
Add `DASHBOARD_API_KEY=` to `.env.example` in bot project.

---

## Data Flow

```
Dashboard CounterpartyPage
    │
    ├─ 1. GET /report/counterparty (MoySklad via proxy)
    │       → rows[] with id, name, balance
    │
    ├─ 2. GET /entity/counterparty?filter=id=X;id=Y... (MoySklad via proxy)
    │       → attributes[] → find "Telegram ID" → telegramChatId per row
    │
    └─ User clicks Telegram button → modal opens
            │
            └─ User edits message → clicks Yuborish
                    │
                    └─ POST /api/send-debt-reminder (to bot, with x-api-key)
                            │
                            ├─ findFirst User by moskladCounterpartyId
                            └─ sendTelegramMessage(telegramId, message)  // existing helper in api.ts
```

---

## File Changes

### comfort-textile-dashboard
- `src/api/moysklad.ts` — extend `CounterpartyRow` with `telegramChatId: null` init; add private `fetchTelegramIds` helper; update `getDebtAndCredit` to call it
- `src/components/TelegramReminderModal.tsx` — NEW: modal component
- `src/pages/CounterpartyPage.tsx` — add Telegram button per row; read `import.meta.env.VITE_BOT_API_URL/KEY`; modal state
- `.env.example` — add `VITE_BOT_API_URL=` and `VITE_BOT_API_KEY=`

### tx-electronics-bot
- `backend/src/routes/api.ts` — add `POST /api/send-debt-reminder` route
- `backend/.env.example` — add `DASHBOARD_API_KEY=`

---

## Out of Scope

- No message history / audit log
- No rate limiting per counterparty (can send multiple times)
- No scheduled/bulk sending
- Bot does not store which messages were sent via this feature
- Telegram button not shown on the dashboard's main 5-card view (only on CounterpartyPage rows)
