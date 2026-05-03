# Dashboard Expansion Design
**Date:** 2026-03-12
**Project:** Comfort Textile Dashboard
**Status:** Approved

---

## Overview

Expand the single-page dashboard into a multi-page app with React Router (HashRouter). Add a time interval selector to the navbar, a new "Tanlangan davr" (Selected Period) card, detail pages for Today/Yesterday/Interval demands+payments, and a shared Counterparty page for debtors/creditors. Make product names link to MoySklad. Add USD equivalent column for UZS-denominated demands. Show both wholesale (`demand`) and retail (`retaildemand`) in demands tab with individual toggle filters.

---

## Bug Fix Required: Debtor/Creditor Inversion

The existing `getDebtAndCredit` in `src/api/moysklad.ts` has inverted logic: rows with `bal > 0` increment creditor counts and rows with `bal < 0` increment debtor counts — the opposite of the comment which correctly states "Positive balance = they owe us (дебитор / receivable)". This must be fixed as part of this work:
- `balance > 0` → debtor (Qarzdor — they owe us)
- `balance < 0` → creditor (Kreditor — we owe them)

The existing dashboard StatCard colors/labels are already swapped to compensate for this bug, so fixing the API logic requires also swapping the card colors/labels back to correct values.

---

## Prerequisites

- Install routing library: `npm install react-router-dom`

---

## Routing

**Library:** `react-router-dom` with `HashRouter` (no nginx changes needed).

| Route | Page | Notes |
|---|---|---|
| `/#/` | Dashboard | Main overview, 5 cards + products + cash accounts |
| `/#/today` | Bugun | Today's demands & payments |
| `/#/yesterday` | Kecha | Yesterday's demands & payments |
| `/#/interval` | Tanlangan davr | Selected interval demands & payments |
| `/#/counterparty` | Kontragentlar | Debtors & creditors with `?tab=debtors` / `?tab=creditors` |

Navigation is driven by clicking cards — no top-level nav menu.

---

## Global State: AppContext

A single `AppContext` (replaces the current prop-drilling) provides to all pages:

```typescript
interface AppContextValue {
  token: string
  onLogout: () => void
  currencies: CurrencyRate[]
  interval: DateRange         // selected interval from navbar
  setInterval: (r: DateRange) => void
}
```

`App.tsx` holds this state and wraps the entire router in `<AppContext.Provider>`. All pages consume it via `useAppContext()` hook. This solves token propagation, currency sharing, and interval sharing in one place.

---

## Navbar Changes

The navbar gains a **time interval selector** visible on all pages.

**Presets (Uzbek labels):**
- `Barcha vaqt` — 2 years back to today (practical limit; avoids timeout on large accounts)
- `7 kun` — last 7 days
- `30 kun` — last 30 days
- `Bu oy` — current calendar month start to today
- `CalendarDays icon` — opens inline custom date range picker (two date inputs: from / to)

Active option highlighted in clay (`#b5714e`). Uses `lucide-react`'s `CalendarDays` icon (not emoji) for visual consistency.

**Affected by interval selector:**
- Dashboard: Tanlangan davr card stats (re-fetches with 400ms debounce on interval change)
- `/#/interval` page: demands & payments list (re-fetches with 400ms debounce)
- `/#/counterparty` page: shown for context (counterparty balances are current; MoySklad API does not filter by date)

**NOT affected:**
- Bugun card / `/#/today`
- Kecha card / `/#/yesterday`

---

## Dashboard Page Changes

### Card Order (5 cards)
1. **Bugun** — today's demand sum, retail sum, payment sum, order count → `/#/today`
2. **Kecha** — same stats for yesterday → `/#/yesterday`
3. **Tanlangan davr** (NEW) — same stats for selected interval → `/#/interval`
4. **Qarzdorlar** — total debtor count + sum (positive balances) → `/#/counterparty?tab=debtors`
5. **Kreditorlar** — total creditor count + sum (absolute of negative balances) → `/#/counterparty?tab=creditors`

All cards are clickable (cursor pointer, hover lift consistent with existing design).

### Product Table
- Product names become clickable links
- Opens `assortment.meta.uuidHref` from the API response in a new tab
- If `uuidHref` is absent on `assortment.meta`, fall back to constructing: `https://online.moysklad.ru/app/#good/edit?id={assortment.id}`
- Visual: underline on hover, clay color

---

## Detail Pages: Today / Yesterday / Interval

All three share a `DayPage` component parametrized by date range and title label.

### Layout
```
← Orqaga    [Title: e.g. "Bugun — 12 mart 2026"]
────────────────────────────────────────────────
[Summary: X ta yetkazib berish | Y so'm | Z ta to'lov | W so'm]
────────────────────────────────────────────────
[Tabs: Yetkazib berishlar | To'lovlar]
────────────────────────────────────────────────
[Filters row (Demands tab only): [✓ Ulgurji] [✓ Chakana] | Sort: [Sana ↕] [Nomi ↕]]
────────────────────────────────────────────────
[Table]
```

### Demands Tab

Fetches **both** `/entity/demand` and `/entity/retaildemand` for the date range in parallel, then merges and displays as one list.

**Toggle filters (at least one must remain selected):**
- `Ulgurji` (Wholesale / demand) — toggle on/off
- `Chakana` (Retail / retaildemand) — toggle on/off
- If user tries to deselect the last active toggle, it stays on (enforce at least one)

**Sort options:**
- By date: ascending / descending (default: descending — newest first)
- By name: A→Z / Z→A

**Columns:**

| Col | Source | Notes |
|---|---|---|
| # | row index after filter+sort | |
| Turi | `demand` or `retaildemand` | Badge: "Ulgurji" (blue) / "Chakana" (orange) |
| Sana | `moment` field | Date + time |
| Kontragent | `agent.name` | Requires `expand=agent` in API call |
| Summa | `sum / 100` | Amount component |
| USD | derived | **Only shown when default currency is UZS.** `usdValue = (sum/100) / usdRate` where `usdRate = CurrencyRate.find(USD).rate` and `rate = moysklad.rate / moysklad.multiplicity` (UZS per 1 USD). Column hidden entirely if default currency is not UZS or USD rate unavailable. |
| Ko'rish | `meta.uuidHref` | Opens in new tab |

### Payments Tab (`/entity/paymentin`)

**Sort options:** By date (asc/desc), by name (A→Z / Z→A)

| Col | Source | Notes |
|---|---|---|
| # | index | |
| Sana | `moment` | |
| Kontragent | `agent.name` | Requires `expand=agent` |
| Summa | `sum / 100` | |
| Ko'rish | `meta.uuidHref` | New tab |

### Data Fetching
- Today / Yesterday: fetch on mount, fixed date range
- Interval: fetch on mount + re-fetch on interval change with **400ms debounce** using `AbortController` to cancel in-flight requests
- All fetches use `limit=1000&expand=agent`
- **Truncation warning:** if returned `rows.length === limit`, show a banner: _"1000 tadan ortiq yozuv mavjud — to'liq ro'yxat ko'rsatilmayapti"_

---

## Counterparty Page (`/#/counterparty`)

### Layout
```
← Orqaga
────────────────────────────────────────────────
[Tabs: Qarzdorlar | Kreditorlar]
────────────────────────────────────────────────
[Summary: X ta kontragent | Jami: Y so'm]
────────────────────────────────────────────────
[Sort: [Nomi ↕] [Balans ↕] [Sana ↕]]
────────────────────────────────────────────────
[Table]
```

### Tab Selection
- `?tab=debtors` → opens on Qarzdorlar tab
- `?tab=creditors` → opens on Kreditorlar tab
- Defaults to Qarzdorlar if no param

### Debtors Table (`balance > 0`)

| Col | Source |
|---|---|
| # | index |
| Nomi | `name` |
| Balans | `balance / 100` — red, Amount component |
| Ko'rish | `meta.uuidHref` → new tab |

**Sort:** by name (A→Z / Z→A), by balance (high→low / low→high)

### Creditors Table (`balance < 0`)

| Col | Source |
|---|---|
| # | index |
| Nomi | `name` |
| Balans | `abs(balance) / 100` — green, Amount component |
| Ko'rish | `meta.uuidHref` → new tab |

**Sort:** by name, by balance

Note: MoySklad counterparty report returns current balances only, not date-filtered. Interval selector does not affect this data.

---

## USD Equivalent Column Logic

```typescript
const usdRate = currencies.find(c => c.isoCode === 'USD')?.rate ?? null
const defaultCurrency = currencies.find(c => c.isDefault)
const showUsdColumn = defaultCurrency?.isoCode === 'UZS' && usdRate !== null

// For each demand row:
const usdValue = showUsdColumn ? (demand.sum / 100) / usdRate! : null
```

Where `CurrencyRate.rate` is already stored as `moysklad.rate / moysklad.multiplicity` (UZS per 1 USD) by the existing `getCurrencies` function. No change needed to the rate calculation.

---

## New Types

### DateRange
```typescript
interface DateRange {
  from: string   // "YYYY-MM-DD HH:MM:SS"
  to: string     // "YYYY-MM-DD HH:MM:SS"
}
```

### DemandRow (new — for DayPage demands list)
```typescript
interface DemandRow {
  id: string
  moment: string                      // ISO datetime string from MoySklad
  sum: number                         // kopecks
  agent: { name: string }             // requires expand=agent in API call
  meta: { uuidHref: string }          // direct link to MoySklad web UI
  type: 'demand' | 'retaildemand'     // set by the fetcher based on which endpoint
}
```

### PaymentRow (new — for DayPage payments list)
```typescript
interface PaymentRow {
  id: string
  moment: string
  sum: number
  agent: { name: string }
  meta: { uuidHref: string }
}
```

### CounterpartyRow (replaces aggregate-only DebtRow/CreditRow for CounterpartyPage)
```typescript
interface CounterpartyRow {
  id: string
  name: string
  balance: number         // kopecks; positive = debtor, negative = creditor
  uuidHref: string | null // web-UI link; may be absent on /report/counterparty rows
}
```

Note: `/report/counterparty` rows may not include `meta.uuidHref`. If absent, construct the link as `https://online.moysklad.ru/app/#company/edit?id={id}`. The `Ko'rish` button should only render if a link can be determined.

The existing `DebtRow` / `CreditRow` aggregate types (count + sum) remain for the dashboard StatCards. The `getDebtAndCredit` function is extended to also return the full `CounterpartyRow[]` list for the detail page.

### ProductRow — add uuidHref and id
Extend the existing `ProductRow` type:
```typescript
interface ProductRow {
  name: string
  uom: string
  quantity: number
  sum: number
  imageHref: string | null
  uuidHref: string | null    // NEW: assortment.meta.uuidHref from API response
  assortmentId: string | null // NEW: fallback for constructing UI link if uuidHref absent
  assortmentType: string | null // NEW: e.g. 'product', 'variant' — used for fallback URL: variants use '#productvariant/edit?id=', products use '#good/edit?id='
}
```

---

## API Changes

### New fetchers for DayPage (these are new functions, not modifications of `getDayStats`)

```typescript
// Fetches /entity/demand with expand=agent, returns per-row DemandRow[]
function listDemands(token: string, from: string, to: string, signal?: AbortSignal): Promise<DemandRow[]>

// Fetches /entity/retaildemand with expand=agent, returns per-row DemandRow[]
function listRetailDemands(token: string, from: string, to: string, signal?: AbortSignal): Promise<DemandRow[]>

// Fetches /entity/paymentin with expand=agent, returns per-row PaymentRow[]
function listPayments(token: string, from: string, to: string, signal?: AbortSignal): Promise<PaymentRow[]>
```

Query params: `filter=moment>={from};moment<={to}&limit=1000&expand=agent`

The existing `getDayStats` (which aggregates sums/counts for StatCards) is unchanged.

### Extend getDebtAndCredit to return per-row data

Current return type: `{ debtors: DebtRow, creditors: CreditRow }` (keep existing field names).
New return type: `{ debtors: DebtRow, creditors: CreditRow, rows: CounterpartyRow[] }`

The `rows` array contains all counterparty rows from `/report/counterparty`. The dashboard uses only `debtors`/`creditors` aggregates; `CounterpartyPage` uses `rows`. No rename of existing fields.

### Extend getTopProducts to expose uuidHref

In `getTopProducts`, read `assortment.meta.uuidHref`, `assortment.id`, and `assortment.type` from the API response and populate the new `ProductRow` fields. Map to `null` if absent.

---

## Component Extraction

The following are currently defined as local functions inside `DashboardPage.tsx` and must be extracted to `src/components/` so new pages can import them:

- `Amount` → `src/components/Amount.tsx`
- `Skeleton` → `src/components/Skeleton.tsx`
- `StatCard` → `src/components/StatCard.tsx`
- `ProductImage` → `src/components/ProductImage.tsx`

---

## File Structure Changes

```
src/
├── App.tsx                      MODIFY — HashRouter, routes, AppContext provider
├── context/
│   └── AppContext.tsx            NEW — token, logout, currencies, interval
├── api/
│   └── moysklad.ts              MODIFY — fix debtor/creditor inversion; extend demand/paymentin fetchers; preserve uuidHref on counterparty
├── types/
│   └── moysklad.ts              MODIFY — add DemandRow, PaymentRow with agent + meta
├── pages/
│   ├── LoginPage.tsx            no change
│   ├── DashboardPage.tsx        MODIFY — 5 cards (clickable), product links, interval card, import from /components
│   ├── DayPage.tsx              NEW — Today/Yesterday/Interval shared detail page
│   └── CounterpartyPage.tsx     NEW — debtors/creditors tabbed page
└── components/
    ├── Amount.tsx               EXTRACTED from DashboardPage
    ├── Skeleton.tsx             EXTRACTED from DashboardPage
    ├── StatCard.tsx             EXTRACTED from DashboardPage
    ├── ProductImage.tsx         EXTRACTED from DashboardPage
    └── IntervalSelector.tsx     NEW — navbar interval selector
```

---

## Design Consistency

All new pages follow the existing aesthetic:
- Cream/clay palette (`#faf8f5`, `#b5714e`, `#dfd1b8`)
- Reused `StatCard`, `Amount`, `Skeleton` components
- Sticky navbar on all pages
- Fade-up animation on page enter
- Uzbek language throughout
- `Ko'rish` buttons: small, outlined, clay border, `target="_blank" rel="noopener noreferrer"`
- Lucide React icons (no raw emoji)

---

## Out of Scope

- No separate Products page (product names link directly to MoySklad)
- No full pagination UI (1000-row limit with truncation warning)
- No editing of MoySklad data
- Counterparty balances are not date-filtered (MoySklad API limitation)
