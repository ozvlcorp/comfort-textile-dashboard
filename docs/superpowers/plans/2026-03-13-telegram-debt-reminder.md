# Telegram Debt Reminder Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Telegram button on each CounterpartyPage row that opens a modal with a pre-filled debt reminder message and sends it via tx-electronics-bot.

**Architecture:** Dashboard fetches Telegram IDs from MoySklad custom attributes, renders a per-row button that opens a modal, and POSTs to a new bot webhook endpoint that uses the existing `sendTelegramMessage` helper to deliver the message.

**Tech Stack:** React 19 + TypeScript + Tailwind CSS (dashboard), Fastify + TypeScript + Prisma (bot)

---

## Chunk 1: API Layer — moysklad.ts + env

### Task 1: Extend CounterpartyRow and add fetchTelegramIds helper

**Files:**
- Modify: `src/api/moysklad.ts`
- Modify: `.env.example` (new file — it doesn't exist yet)

**What to do:**

1. In `src/api/moysklad.ts`, add `telegramChatId: string | null` to the `CounterpartyRow` interface (after `uuidHref`):

```typescript
export interface CounterpartyRow {
  id: string
  name: string
  balance: number         // kopecks; positive = debtor, negative = creditor
  uuidHref: string | null
  telegramChatId: string | null  // "Telegram ID" custom attribute value
}
```

2. In `getDebtAndCredit`, add `telegramChatId: null` to the `rows.push(...)` call:

```typescript
rows.push({
  id: r.id,
  name: r.name,
  balance: bal,
  uuidHref: r.meta?.uuidHref ?? null,
  telegramChatId: null,   // populated below after attribute fetch
})
```

3. Add module-private `fetchTelegramIds` helper directly above `getDebtAndCredit`. Use **manual URL construction** (same as `fetchDemandRows` — the `get()` helper would double-encode the filter):

```typescript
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
```

4. At the end of `getDebtAndCredit`, after building the `rows` array but before the `return`, add the fetch:

```typescript
  if (rows.length > 0) {
    const telegramMap = await fetchTelegramIds(rows.map(r => r.id), token)
    for (const row of rows) {
      row.telegramChatId = telegramMap.get(row.id) ?? null
    }
  }

  return {
    debtors:   { count: debtorCount,   sum: debtorSum   / 100 },
    creditors: { count: creditorCount, sum: creditorSum / 100 },
    rows,
  }
```

5. Create `.env.example` in the dashboard root:

```
VITE_BOT_API_URL=
VITE_BOT_API_KEY=
```

- [ ] **Step 1: Add `telegramChatId: string | null` to `CounterpartyRow` interface**

- [ ] **Step 2: Add `fetchTelegramIds` helper above `getDebtAndCredit`**

- [ ] **Step 3: In `getDebtAndCredit` rows.push call, add `telegramChatId: null`**

- [ ] **Step 4: In `getDebtAndCredit`, after the for-loop, call `fetchTelegramIds` and populate rows**

- [ ] **Step 5: Create `.env.example` with `VITE_BOT_API_URL=` and `VITE_BOT_API_KEY=`**

- [ ] **Step 6: Verify TypeScript compiles — run `npx tsc --noEmit` from dashboard root**

- [ ] **Step 7: Commit**

```bash
git add src/api/moysklad.ts .env.example
git commit -m "feat: extend CounterpartyRow with telegramChatId, fetch from MoySklad attributes"
```

---

## Chunk 2: TelegramReminderModal component

### Task 2: Create TelegramReminderModal.tsx

**Files:**
- Create: `src/components/TelegramReminderModal.tsx`

**Full component:**

```tsx
import { useState } from 'react'
import { Send, X } from 'lucide-react'
import type { CounterpartyRow } from '../api/moysklad'

interface Props {
  counterparty: CounterpartyRow
  currency: string | undefined
  onClose: () => void
  botApiUrl: string
  botApiKey: string
}

function defaultMessage(row: CounterpartyRow, cc: string | undefined): string {
  const amount = (Math.abs(row.balance) / 100).toLocaleString('ru-RU', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  })
  return `Hurmatli mijoz, sizning joriy qarzingiz ${amount}${cc ? ' ' + cc : ''}. Iltimos, qarzni to\u2019lashingizni so\u2019raymiz.`
}

export default function TelegramReminderModal({ counterparty, currency, onClose, botApiUrl, botApiKey }: Props) {
  const [message, setMessage] = useState(() => defaultMessage(counterparty, currency))
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<'idle' | 'success' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleSend() {
    setSending(true)
    setResult('idle')
    setErrorMsg(null)
    try {
      const r = await fetch(`${botApiUrl}/api/send-debt-reminder`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': botApiKey,
        },
        body: JSON.stringify({
          counterpartyId: counterparty.id,
          message,
        }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        setResult('error')
        setErrorMsg((data as { error?: string }).error ?? `Xato: ${r.status}`)
      } else {
        setResult('success')
        setTimeout(onClose, 1500)
      }
    } catch (e) {
      setResult('error')
      setErrorMsg(e instanceof Error ? e.message : 'Tarmoq xatosi')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-xl border border-[#dfd1b8] shadow-xl w-full max-w-md mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#f0e8dc]">
          <span className="text-sm font-semibold text-[#2a2420]" style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
            Telegram xabar — {counterparty.name}
          </span>
          <button
            onClick={onClose}
            className="text-[#7d6a5a] hover:text-[#2a2420] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3">
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            rows={4}
            maxLength={500}
            className="w-full rounded-lg border border-[#dfd1b8] px-3 py-2 text-sm text-[#2a2420] resize-y focus:outline-none focus:border-[#b5714e]"
          />

          {result === 'success' && (
            <p className="text-xs text-green-600 font-medium">Xabar yuborildi ✓</p>
          )}
          {result === 'error' && errorMsg && (
            <p className="text-xs text-red-500">{errorMsg}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 pb-4">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[#dfd1b8] text-sm text-[#7d6a5a] hover:text-[#2a2420] transition-colors"
          >
            Bekor qilish
          </button>
          <button
            onClick={handleSend}
            disabled={sending || !message.trim()}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#2aabee] text-white text-sm font-medium hover:bg-[#1a9bde] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send size={13} />
            Yuborish
          </button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 1: Create `src/components/TelegramReminderModal.tsx` with full content above**

- [ ] **Step 2: Verify TypeScript compiles — run `npx tsc --noEmit`**

- [ ] **Step 3: Commit**

```bash
git add src/components/TelegramReminderModal.tsx
git commit -m "feat: add TelegramReminderModal component"
```

---

## Chunk 3: CounterpartyPage — Telegram button + modal wiring

### Task 3: Update CounterpartyPage.tsx

**Files:**
- Modify: `src/pages/CounterpartyPage.tsx`

**Changes:**

1. Add import for `Send` from `lucide-react` and `TelegramReminderModal`:
```tsx
import { ArrowLeft, ExternalLink, ChevronUp, ChevronDown, Send } from 'lucide-react'
import TelegramReminderModal from '../components/TelegramReminderModal'
```

2. Inside the component, read env vars and add modal state:
```tsx
const botApiUrl = import.meta.env.VITE_BOT_API_URL as string | undefined
const botApiKey = import.meta.env.VITE_BOT_API_KEY as string | undefined

const [telegramModal, setTelegramModal] = useState<CounterpartyRow | null>(null)
```

3. Add handler (narrow env vars before opening modal):
```tsx
function openTelegramModal(row: CounterpartyRow) {
  if (!botApiUrl || !botApiKey) return
  setTelegramModal(row)
}
```

4. In the table, change the last column header from `w-16` to wider to fit two buttons:
```tsx
<th className="px-4 py-3 w-32" />
```

5. In the row render, change the last `<td>` to contain both buttons:
```tsx
<td className="px-4 py-3">
  <div className="flex items-center gap-2">
    {link && (
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#dfd1b8] text-xs text-[#7d6a5a] hover:border-[#b5714e] hover:text-[#b5714e] transition-all whitespace-nowrap"
      >
        <ExternalLink size={11} />
        Ko'rish
      </a>
    )}
    <button
      disabled={!r.telegramChatId || !botApiUrl || !botApiKey}
      onClick={() => openTelegramModal(r)}
      title={r.telegramChatId ? "Telegram orqali xabar yuborish" : "Telegram ro'yxatdan o'tmagan"}
      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs transition-all whitespace-nowrap ${
        r.telegramChatId && botApiUrl && botApiKey
          ? 'border-[#2aabee] text-[#2aabee] hover:bg-[#2aabee]/10'
          : 'border-[#dfd1b8] text-[#bda07a] cursor-not-allowed opacity-50'
      }`}
    >
      <Send size={11} />
      Telegram
    </button>
  </div>
</td>
```

6. Add modal render at the end of the return, before the closing `</div>`:
```tsx
{telegramModal && botApiUrl && botApiKey && (
  <TelegramReminderModal
    counterparty={telegramModal}
    currency={cc}
    onClose={() => setTelegramModal(null)}
    botApiUrl={botApiUrl}
    botApiKey={botApiKey}
  />
)}
```

- [ ] **Step 1: Add `Send` to lucide-react import and add TelegramReminderModal import**

- [ ] **Step 2: Add `botApiUrl`, `botApiKey` env reads and `telegramModal` state inside component**

- [ ] **Step 3: Add `openTelegramModal` handler**

- [ ] **Step 4: Widen last column header to `w-32`**

- [ ] **Step 5: Replace last `<td>` in row render with two-button version**

- [ ] **Step 6: Add modal render before closing `</div>` of the page**

- [ ] **Step 7: Verify TypeScript compiles — run `npx tsc --noEmit`**

- [ ] **Step 8: Commit**

```bash
git add src/pages/CounterpartyPage.tsx
git commit -m "feat: add Telegram reminder button and modal to CounterpartyPage"
```

---

## Chunk 4: Bot webhook endpoint

### Task 4: Add POST /api/send-debt-reminder to tx-electronics-bot

**Files:**
- Modify: `D:\projects\OY\tx-electronics-bot\backend\src\routes\api.ts`
- Modify: `D:\projects\OY\tx-electronics-bot\backend\.env.example`

**Where to insert:** Add the new route at the END of `registerApiRoutes` function, before its closing `}`. Find the last route registration and append after it.

**New route code to add inside `registerApiRoutes`:**

```typescript
  server.post("/api/send-debt-reminder", async (request, reply) => {
    const apiKey = (request.headers as Record<string, string | undefined>)['x-api-key'];
    if (!apiKey || apiKey !== process.env.DASHBOARD_API_KEY) {
      reply.code(401);
      return { error: "Unauthorized" };
    }

    const { counterpartyId, message } = request.body as { counterpartyId?: string; message?: string };

    if (!counterpartyId || !message) {
      reply.code(400);
      return { error: "counterpartyId and message are required" };
    }

    if (message.length > 4096) {
      reply.code(400);
      return { error: "Message too long" };
    }

    const user = await prisma.user.findFirst({ where: { moskladCounterpartyId: counterpartyId } });
    if (!user) {
      reply.code(404);
      return { error: "No Telegram user found for this counterparty" };
    }

    try {
      await sendTelegramMessage(user.telegramId, message);
      return { ok: true };
    } catch (e) {
      reply.code(502);
      return { error: "Telegram delivery failed", detail: e instanceof Error ? e.message : String(e) };
    }
  });
```

**Important:** `sendTelegramMessage` is already a module-private function in this file (defined at line ~1553). It is NOT exported, but the new route is inside `registerApiRoutes` which is in the same file — so it can call it directly. No import needed.

**Add to `.env.example`** (append at the end):

```
# Shared API key for comfort-textile-dashboard → bot communication
DASHBOARD_API_KEY=
```

- [ ] **Step 1: Find the last route inside `registerApiRoutes` in api.ts — use Grep for the closing `});` pattern near end of function**

- [ ] **Step 2: Insert the new route just before the closing `}` of `registerApiRoutes`**

- [ ] **Step 3: Add `DASHBOARD_API_KEY=` to `backend/.env.example`**

- [ ] **Step 4: Verify TypeScript compiles in bot — run `npx tsc --noEmit` from `backend/`**

- [ ] **Step 5: Commit (from the tx-electronics-bot repo)**

```bash
git add backend/src/routes/api.ts backend/.env.example
git commit -m "feat: add POST /api/send-debt-reminder webhook endpoint"
```

---

## Notes

- **API key in use:** `2435bf4aa28a5af3c4ec749de836df9cb3d5e268f14fb2449ed667e4e998b47f` (already generated; set as `DASHBOARD_API_KEY` on bot and `VITE_BOT_API_KEY` on dashboard)
- **`sendTelegramMessage` signature:** `(chatId: string, text: string, parseMode?: "HTML", removeKeyboard?: boolean)` — call with just `(user.telegramId, message)`
- **MoySklad attribute name is exactly:** `"Telegram ID"` (with space, capital T and I)
- **No tests** — this project has no test suite; skip TDD steps
- **Two repos:** dashboard is in `D:\projects\OY\comfort-textile-dashboard`, bot is in `D:\projects\OY\tx-electronics-bot`
