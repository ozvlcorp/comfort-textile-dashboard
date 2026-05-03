# Dashboard Data Improvements Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix data reliability (semaphore + full pagination), cache dashboard data across navigations, add cash-in payments, fix empty agent names, tie products to interval selector, and widen the container.

**Architecture:** All MoySklad fetches go through a shared 10-slot semaphore with 429 retry. A `paginateAll` helper loops offset pages until data is exhausted. A module-level cache stores dashboard data so navigating back doesn't re-fetch. Products drop their own date picker and use the navbar interval.

**Tech Stack:** React 19 + TypeScript + Vite + Tailwind — no new dependencies.

---

## Chunk 1: moysklad.ts — Rate Limiter, Pagination, All Fetcher Updates

### Task 1: Add Semaphore, msFetch, paginateAll; update get()

**Files:**
- Modify: `src/api/moysklad.ts` (lines 15–26 — get() helper)

No tests — this project has no test suite.

- [ ] **Step 1: Insert rate-limiter block immediately before the `get()` helper (before line 15)**

Add this entire block, inserting it so it sits between the `dayBounds` helper and `get()`:

```typescript
// ─── Rate Limiter ──────────────────────────────────────────────────────────────

class Semaphore {
  private slots: number
  private queue: Array<() => void> = []
  constructor(max: number) { this.slots = max }
  acquire(): Promise<void> {
    if (this.slots > 0) { this.slots--; return Promise.resolve() }
    return new Promise(resolve => this.queue.push(resolve))
  }
  release() {
    const next = this.queue.shift()
    if (next) next(); else this.slots++
  }
}
const sem = new Semaphore(10)

/** All MoySklad fetches go through this — respects semaphore + retries on 429 */
async function msFetch(url: string, init: RequestInit = {}): Promise<Response> {
  await sem.acquire()
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await fetch(url, init)
      if (r.status !== 429) return r
      await new Promise(res => setTimeout(res, 1000 * (attempt + 1)))
    }
    throw new Error('Rate limited after 3 retries')
  } finally {
    sem.release()
  }
}

/** Fetches all pages of an endpoint sequentially until exhausted */
async function paginateAll<T>(
  buildUrl: (offset: number) => string,
  init: RequestInit,
  limit: number
): Promise<T[]> {
  const all: T[] = []
  let offset = 0
  while (true) {
    const r = await msFetch(buildUrl(offset), init)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const data: { rows: T[] } = await r.json()
    all.push(...data.rows)
    if (data.rows.length < limit) break
    offset += limit
  }
  return all
}
```

- [ ] **Step 2: Update `get()` to call `msFetch` instead of bare `fetch`**

Replace the entire `get()` function body (currently lines 15–26 — shifts down after insert):

```typescript
async function get<T>(path: string, params: Record<string, string>, token: string): Promise<T> {
  const qs = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')
  const url = qs ? `${BASE}${path}?${qs}` : `${BASE}${path}`
  const r = await msFetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) {
    const text = await r.text().catch(() => '')
    throw new Error(`${r.status}: ${text.slice(0, 200)}`)
  }
  return r.json()
}
```

- [ ] **Step 3: Run TypeScript check**

```bash
cd "D:\projects\OY\comfort-textile-dashboard" && npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/api/moysklad.ts
git commit -m "feat: add Semaphore/msFetch/paginateAll rate-limit infrastructure to moysklad.ts"
```

---

### Task 2: Update PaymentRow + demand/payment fetchers + add listCashIn

**Files:**
- Modify: `src/api/moysklad.ts`

- [ ] **Step 1: Add `type` field to the `PaymentRow` interface**

Find the `PaymentRow` interface and replace it:

```typescript
/** Per-row paymentin/cashin for DayPage */
export interface PaymentRow {
  id: string
  moment: string
  sum: number             // kopecks
  agent: { name: string }
  meta: { uuidHref: string | null }
  type: 'paymentin' | 'cashin'
}
```

- [ ] **Step 2: Replace `fetchDemandRows` with paginating version**

Find `async function fetchDemandRows(` and replace the entire function:

```typescript
async function fetchDemandRows(
  entity: 'demand' | 'retaildemand',
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<DemandRow[]> {
  const filter = `moment>=${from};moment<=${to}`
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<{
    id: string; moment: string; sum: number
    agent?: { name: string }; meta: { uuidHref?: string }
  }>(
    offset => `${BASE}/entity/${entity}?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  return rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    agent: { name: row.agent?.name || (entity === 'retaildemand' ? 'Chakana mijoz' : '—') },
    meta: { uuidHref: row.meta?.uuidHref ?? null },
    type: entity,
  }))
}
```

- [ ] **Step 3: Replace `listPayments` with paginating version that sets `type: 'paymentin'`**

Find `export async function listPayments(` and replace the entire function:

```typescript
/** Fetch individual paymentin rows with agent name, for DayPage */
export async function listPayments(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<PaymentRow[]> {
  const filter = `moment>=${from};moment<=${to}`
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<{
    id: string; moment: string; sum: number
    agent?: { name: string }; meta: { uuidHref?: string }
  }>(
    offset => `${BASE}/entity/paymentin?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  return rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref ?? null },
    type: 'paymentin' as const,
  }))
}
```

- [ ] **Step 4: Add `listCashIn` immediately after `listPayments`**

```typescript
/** Fetch individual cashin rows with agent name, for DayPage */
export async function listCashIn(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<PaymentRow[]> {
  const filter = `moment>=${from};moment<=${to}`
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<{
    id: string; moment: string; sum: number
    agent?: { name: string }; meta: { uuidHref?: string }
  }>(
    offset => `${BASE}/entity/cashin?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  return rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref ?? null },
    type: 'cashin' as const,
  }))
}
```

- [ ] **Step 5: Run TypeScript check**

```bash
npx tsc --noEmit
```
Expected: no errors. If DayPage errors about missing `type` field in PaymentRow, that's expected — will be fixed in Task 6.

- [ ] **Step 6: Commit**

```bash
git add src/api/moysklad.ts
git commit -m "feat: paginate demand/payment fetchers, add cashin, fix retaildemand agent fallback"
```

---

### Task 3: Update getDebtAndCredit, getDayStats, getDayStatsForRange, getTopProducts

**Files:**
- Modify: `src/api/moysklad.ts`

- [ ] **Step 1: Replace `getDebtAndCredit` — switch from `get()` to `paginateAll`**

Find `export async function getDebtAndCredit(` and replace the entire function:

```typescript
/**
 * Uses /report/counterparty — authoritative running balance per counterparty.
 * Positive balance = they owe us (дебитор / receivable).
 * Negative balance = we owe them (кредитор / payable).
 */
export async function getDebtAndCredit(token: string): Promise<{
  debtors: DebtRow
  creditors: CreditRow
  rows: CounterpartyRow[]
}> {
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` } }

  let rawRows: Array<{
    id: string; name: string; balance: number
    meta: { uuidHref?: string; href: string }
  }> = []

  try {
    rawRows = await paginateAll<{
      id: string; name: string; balance: number
      meta: { uuidHref?: string; href: string }
    }>(
      offset => `${BASE}/report/counterparty?limit=${limit}&offset=${offset}`,
      init, limit
    )
  } catch { rawRows = [] }

  let debtorCount = 0, debtorSum = 0
  let creditorCount = 0, creditorSum = 0
  const rows: CounterpartyRow[] = []

  for (const r of rawRows) {
    const bal = r.balance || 0
    if (bal > 0) { debtorCount++;   debtorSum   += bal }
    else if (bal < 0) { creditorCount++; creditorSum += Math.abs(bal) }
    if (bal !== 0) {
      rows.push({
        id: r.id,
        name: r.name,
        balance: bal,
        uuidHref: r.meta?.uuidHref ?? null,
        telegramChatId: null,
      })
    }
  }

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
}
```

- [ ] **Step 2: Replace `getDayStats` — use paginateAll instead of get()**

Find `export async function getDayStats(` and replace the entire function:

```typescript
/** Today / yesterday stats — demand (отгрузка) + retaildemand (розница) */
export async function getDayStats(token: string, offset = 0): Promise<DayStats> {
  const { start, end } = dayBounds(offset)
  const dateFilter = `moment>=${msDate(start)};moment<=${msDate(end)}`
  const limit = 1000
  const init = { headers: { Authorization: `Bearer ${token}` } }

  type DocRow = { sum: number; rate?: { value?: number } }

  const [demands, retail, payments] = await Promise.all([
    paginateAll<DocRow>(
      off => `${BASE}/entity/demand?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
    paginateAll<DocRow>(
      off => `${BASE}/entity/retaildemand?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
    paginateAll<DocRow>(
      off => `${BASE}/entity/paymentin?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
  ])

  const toBase = (r: DocRow) => (r.sum || 0) * (r.rate?.value ?? 1)
  const sum = (rows: DocRow[]) => rows.reduce((s, r) => s + toBase(r), 0) / 100
  return {
    count:       demands.length + retail.length,
    demandCount: demands.length,
    retailCount: retail.length,
    orderSum:    sum(demands) + sum(retail),
    demandSum:   sum(demands),
    retailSum:   sum(retail),
    paymentSum:  sum(payments) + sum(retail),
  }
}
```

- [ ] **Step 3: Replace `getDayStatsForRange` — same pattern as getDayStats**

Find `export async function getDayStatsForRange(` and replace the entire function:

```typescript
/** Stats for an arbitrary date range (for the Tanlangan davr card and interval page) */
export async function getDayStatsForRange(token: string, from: string, to: string): Promise<DayStats> {
  const dateFilter = `moment>=${from};moment<=${to}`
  const limit = 1000
  const init = { headers: { Authorization: `Bearer ${token}` } }

  type DocRow = { sum: number; rate?: { value?: number } }

  const [demands, retail, payments] = await Promise.all([
    paginateAll<DocRow>(
      off => `${BASE}/entity/demand?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
    paginateAll<DocRow>(
      off => `${BASE}/entity/retaildemand?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
    paginateAll<DocRow>(
      off => `${BASE}/entity/paymentin?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
  ])

  const toBase = (r: DocRow) => (r.sum || 0) * (r.rate?.value ?? 1)
  const sum = (rows: DocRow[]) => rows.reduce((s, r) => s + toBase(r), 0) / 100
  return {
    count:       demands.length + retail.length,
    demandCount: demands.length,
    retailCount: retail.length,
    orderSum:    sum(demands) + sum(retail),
    demandSum:   sum(demands),
    retailSum:   sum(retail),
    paymentSum:  sum(payments) + sum(retail),
  }
}
```

- [ ] **Step 4: Replace `getTopProducts` — switch signature to (string, string), use paginateAll**

Find `export async function getTopProducts(` and replace the entire function:

```typescript
/** Top products for a date range. from/to are "YYYY-MM-DD HH:MM:SS" strings. */
export async function getTopProducts(token: string, from: string, to: string): Promise<ProductRow[]> {
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` } }
  const qs = `momentFrom=${encodeURIComponent(from)}&momentTo=${encodeURIComponent(to)}&expand=assortment,assortment.images`

  const rawRows = await paginateAll<{
    assortment: {
      meta: { href: string; type: string; uuidHref?: string }
      id?: string
      name: string
      uom?: { name: string }
      images?: { rows: Array<{ miniature?: { href: string } }> }
    }
    sellQuantity: number
    sellSum: number
  }>(
    offset => `${BASE}/report/profit/byproduct?${qs}&limit=${limit}&offset=${offset}`,
    init, limit
  ).catch(() => [])

  return rawRows
    .filter(r => r.sellQuantity > 0)
    .sort((a, b) => b.sellQuantity - a.sellQuantity)
    .slice(0, 50)
    .map(r => {
      const raw = r.assortment?.images?.rows?.[0]?.miniature?.href ?? null
      const imageHref = raw
        ? raw.replace('https://api.moysklad.ru/api/remap/1.2', '/api/moysklad')
        : null
      return {
        name: r.assortment?.name || '—',
        uom: r.assortment?.uom?.name || 'шт',
        quantity: r.sellQuantity,
        sum: r.sellSum / 100,
        imageHref,
        uuidHref: r.assortment?.meta?.uuidHref ?? null,
        assortmentId: r.assortment?.id ?? null,
        assortmentType: r.assortment?.meta?.type ?? null,
      }
    })
}
```

- [ ] **Step 5: Run TypeScript check**

```bash
npx tsc --noEmit
```
Expected: no errors (or only DashboardPage errors about the changed getTopProducts signature — fixed in Task 5).

- [ ] **Step 6: Commit**

```bash
git add src/api/moysklad.ts
git commit -m "feat: paginate getDebtAndCredit, getDayStats, getDayStatsForRange, getTopProducts"
```

---

## Chunk 2: Cache Module + DashboardPage Refactor

### Task 4: Create src/cache/dashboardCache.ts

**Files:**
- Create: `src/cache/dashboardCache.ts`

- [ ] **Step 1: Create the cache module**

Create `src/cache/dashboardCache.ts` with this exact content:

```typescript
import type { DayStats, DebtRow, CreditRow, ProductRow, MoneyReport } from '../api/moysklad'

export interface DashboardCacheData {
  orgName: string
  today: DayStats | null
  yesterday: DayStats | null
  intervalStats: DayStats | null
  intervalKey: string           // `${from}__${to}` — compare to detect stale interval
  debtors: DebtRow | null
  creditors: CreditRow | null
  products: ProductRow[] | null
  productsIntervalKey: string
  money: MoneyReport | null
}

let cache: DashboardCacheData | null = null

export function getCache(): DashboardCacheData | null { return cache }

export function setCache(data: DashboardCacheData): void { cache = data }

export function patchCache(patch: Partial<DashboardCacheData>): void {
  if (cache) cache = { ...cache, ...patch }
}

export function clearCache(): void { cache = null }
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/cache/dashboardCache.ts
git commit -m "feat: add module-level dashboard cache (no TTL, cleared on manual refresh)"
```

---

### Task 5: Refactor DashboardPage

**Files:**
- Modify: `src/pages/DashboardPage.tsx`

This task replaces most of DashboardPage.tsx. Read the file first, then apply changes carefully.

- [ ] **Step 1: Update imports (lines 1–14)**

Replace the import block with:

```typescript
import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, LogOut, Package, Landmark, Clock, TrendingDown, TrendingUp, ShoppingBag, ShoppingCart, CalendarDays } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  getDayStats, getDayStatsForRange, getDebtAndCredit, getTopProducts, getMoneyReport,
  getCurrencies, getOrganizationName,
  type DayStats, type DebtRow, type CreditRow, type ProductRow, type MoneyReport, type DateRange
} from '../api/moysklad'
import { getCache, setCache, patchCache, clearCache } from '../cache/dashboardCache'
import { Amount } from '../components/Amount'
import { Skeleton } from '../components/Skeleton'
import { StatCard } from '../components/StatCard'
import { ProductImage } from '../components/ProductImage'
import { IntervalSelector } from '../components/IntervalSelector'
import { useAppContext } from '../context/AppContext'
```

- [ ] **Step 2: Remove PRESETS constant and products date helpers (lines 16–37)**

Delete these lines entirely:
- The `fmtTime`, `todayLabel`, `toDateInput`, `fromDateInput` helpers — KEEP these (they're still used)
- `const PRESETS = [...]` — DELETE this

- [ ] **Step 3: Replace the entire component state section (lines 39–65)**

Find the component's state declarations (everything from `const navigate = useNavigate()` down to `const setErr = ...` and `const cc = ...`) and replace with:

```typescript
  const navigate = useNavigate()
  const { token, onLogout, currencies, setCurrencies, interval } = useAppContext()
  const [orgName, setOrgName]       = useState('')

  const [today, setToday]           = useState<DayStats | null>(null)
  const [yesterday, setYesterday]   = useState<DayStats | null>(null)
  const [intervalStats, setIntervalStats] = useState<DayStats | null>(null)
  const [debtors, setDebtors]       = useState<DebtRow | null>(null)
  const [creditors, setCreditors]   = useState<CreditRow | null>(null)
  const [products, setProducts]     = useState<ProductRow[] | null>(null)
  const [money, setMoney]           = useState<MoneyReport | null>(null)

  const [loading, setLoading]       = useState(true)
  const [errors, setErrors]         = useState<Record<string, string>>({})
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const setErr = (key: string, e: unknown) =>
    setErrors(prev => ({ ...prev, [key]: e instanceof Error ? e.message.split(':')[0] : 'Xato' }))

  const cc = currencies.find(c => c.isDefault)?.isoCode

  // Always up-to-date interval ref — lets loadAll read current interval without being in its deps
  const intervalRef = useRef(interval)
  useEffect(() => { intervalRef.current = interval }, [interval])
```

- [ ] **Step 4: Replace loadProducts + loadAll + interval effect + handlePreset + handleDateApply (lines 69–141)**

Delete `loadProducts`, `loadAll`, the `useEffect(() => { loadAll() })`, interval debounce effect, `handlePreset`, and `handleDateApply`. Replace with:

```typescript
  const refreshIntervalData = useCallback(async (iv: DateRange) => {
    const ivKey = `${iv.from}__${iv.to}`
    const [ivRes, prodsRes] = await Promise.allSettled([
      getDayStatsForRange(token, iv.from, iv.to),
      getTopProducts(token, iv.from, iv.to),
    ])
    const ivStatsVal = ivRes.status   === 'fulfilled' ? ivRes.value   : null
    const prodsVal   = prodsRes.status === 'fulfilled' ? prodsRes.value : null
    setIntervalStats(ivStatsVal)
    setProducts(prodsVal)
    patchCache({ intervalStats: ivStatsVal, intervalKey: ivKey, products: prodsVal, productsIntervalKey: ivKey })
  }, [token])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setErrors({})
    const iv = intervalRef.current

    // Currencies first — cards need them before rendering amounts
    const currenciesVal = await getCurrencies(token).catch(() => currencies)
    setCurrencies(currenciesVal)

    // All main data in parallel
    const [todayRes, yestRes, ivRes, dcRes, prodsRes, moneyRes] = await Promise.allSettled([
      getDayStats(token, 0),
      getDayStats(token, -1),
      getDayStatsForRange(token, iv.from, iv.to),
      getDebtAndCredit(token),
      getTopProducts(token, iv.from, iv.to),
      getMoneyReport(token),
    ])

    const todayVal     = todayRes.status  === 'fulfilled' ? todayRes.value  : null
    const yestVal      = yestRes.status   === 'fulfilled' ? yestRes.value   : null
    const ivStatsVal   = ivRes.status     === 'fulfilled' ? ivRes.value     : null
    const debtorsVal   = dcRes.status     === 'fulfilled' ? dcRes.value.debtors   : null
    const creditorsVal = dcRes.status     === 'fulfilled' ? dcRes.value.creditors : null
    const prodsVal     = prodsRes.status  === 'fulfilled' ? prodsRes.value  : null
    const moneyVal     = moneyRes.status  === 'fulfilled' ? moneyRes.value  : null

    setToday(todayVal); setYesterday(yestVal)
    setIntervalStats(ivStatsVal)
    setDebtors(debtorsVal); setCreditors(creditorsVal)
    setProducts(prodsVal); setMoney(moneyVal)

    // orgName is non-critical — fetch after main data
    const orgNameVal = await getOrganizationName(token).catch(() => '')
    setOrgName(orgNameVal)

    setLoading(false)
    setLastUpdated(new Date())

    const ivKey = `${iv.from}__${iv.to}`
    setCache({
      orgName: orgNameVal,
      today: todayVal, yesterday: yestVal,
      intervalStats: ivStatsVal, intervalKey: ivKey,
      debtors: debtorsVal, creditors: creditorsVal,
      products: prodsVal, productsIntervalKey: ivKey,
      money: moneyVal,
    })
  }, [token])  // interval read via intervalRef — no stale closure, won't re-fire on interval change

  // Mount: use cache if available, else fetch
  useEffect(() => {
    const cached = getCache()
    if (cached) {
      setOrgName(cached.orgName)
      setToday(cached.today); setYesterday(cached.yesterday)
      setIntervalStats(cached.intervalStats)
      setDebtors(cached.debtors); setCreditors(cached.creditors)
      setProducts(cached.products); setMoney(cached.money)
      setLoading(false)
      // If interval changed since cache was built, refresh interval-dependent data
      const key = `${interval.from}__${interval.to}`
      if (cached.intervalKey !== key) refreshIntervalData(interval)
      return
    }
    loadAll()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Interval change — debounced, refreshes only interval-dependent data
  const intervalDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isFirstIntervalRender = useRef(true)

  useEffect(() => {
    if (isFirstIntervalRender.current) { isFirstIntervalRender.current = false; return }
    if (intervalDebounce.current) clearTimeout(intervalDebounce.current)
    intervalDebounce.current = setTimeout(() => refreshIntervalData(interval), 400)
    return () => { if (intervalDebounce.current) clearTimeout(intervalDebounce.current) }
  }, [interval, refreshIntervalData])
```

- [ ] **Step 5: Replace handleRefresh (lines 143–147)**

Find `const handleRefresh = () => {` and replace:

```typescript
  const handleRefresh = () => {
    clearCache()
    setToday(null); setYesterday(null); setIntervalStats(null); setDebtors(null)
    setCreditors(null); setProducts(null); setMoney(null)
    loadAll()
  }
```

- [ ] **Step 6: Change container widths — header and main**

Change two classNames:

1. Line with `max-w-screen-xl mx-auto px-6 h-16 flex items-center gap-4` (header inner div):
   → `max-w-screen-2xl mx-auto px-6 h-16 flex items-center gap-4`

2. Line with `max-w-screen-xl mx-auto px-6 py-7 space-y-6` (main):
   → `max-w-screen-2xl mx-auto px-6 py-7 space-y-6`

- [ ] **Step 7: Replace the products date controls section with interval label**

Find the "Date range controls" `<div>` block (lines ~362–396, the flex div containing PRESETS.map and the date inputs). Replace the **entire** `{/* Date range controls */}` div (from `<div className="flex flex-wrap items-center gap-2">` through its closing `</div>`) with:

```tsx
              <p className="text-xs text-[#7d6a5a] mt-1">
                {interval.from.slice(0, 10)} — {interval.to.slice(0, 10)}
              </p>
```

Also update the card header title to make it clearer:
Find `Eng ko'p sotilgan mahsulotlar` heading and in the same `<div className="flex items-center justify-between mb-3">` block, no change needed to the title text.

- [ ] **Step 8: Remove `productsLoading` from the products table loading check**

Find `{(productsLoading || (loading && !products))` and change to:
```tsx
{(loading && !products)
```

Also remove `const [productsLoading, setProductsLoading] = useState(false)` if it was kept from the old state section. The new state section in Step 3 already omits it, so this should be clean.

- [ ] **Step 9: Run TypeScript check**

```bash
npx tsc --noEmit
```
Fix any errors. Common issues:
- `DateRange` import: ensure it's imported (added in Step 1)
- `clearCache` / `patchCache` etc: ensure imported from `../cache/dashboardCache`
- `getTopProducts` signature: now takes strings, interval.from/to are strings ✓

- [ ] **Step 10: Commit**

```bash
git add src/pages/DashboardPage.tsx
git commit -m "feat: cache dashboard data, tie products to interval, remove product date picker"
```

---

## Chunk 3: DayPage Updates + Container Widths

### Task 6: DayPage — add cashin, type badge, remove truncation banners, fix width

**Files:**
- Modify: `src/pages/DayPage.tsx`

- [ ] **Step 1: Add `listCashIn` to imports**

Find the import from `../api/moysklad` and add `listCashIn` to it:

```typescript
import { listDemands, listRetailDemands, listPayments, listCashIn, ... } from '../api/moysklad'
```

(Keep all existing imports, just add `listCashIn`)

- [ ] **Step 2: Remove `truncatedDemands` and `truncatedPayments` state declarations**

Find and delete these two lines:
```typescript
const [truncatedDemands, setTruncatedDemands] = useState(false)
const [truncatedPayments, setTruncatedPayments] = useState(false)
```

- [ ] **Step 3: Update `loadData` — fetch cashin, merge payments, remove truncation logic**

Find `const loadData = useCallback(async (signal: AbortSignal) => {` and replace the entire function:

```typescript
  const loadData = useCallback(async (signal: AbortSignal) => {
    setLoading(true)
    try {
      const { from, to } = getRange()
      const [d, rd, p, ci] = await Promise.all([
        listDemands(token, from, to, signal),
        listRetailDemands(token, from, to, signal),
        listPayments(token, from, to, signal),
        listCashIn(token, from, to, signal),
      ])
      if (signal.aborted) { setLoading(false); return }
      setDemands([...d, ...rd])
      setPayments([...p, ...ci].sort((a, b) => a.moment < b.moment ? 1 : -1))
      setLoading(false)
    } catch {
      if (signal.aborted) { setLoading(false); return }
      setLoading(false)
    }
  }, [token, getRange])
```

- [ ] **Step 4: Remove truncation warning JSX blocks**

Find and delete both truncation warning divs. They look like:
```tsx
{truncatedDemands && (
  <div className="px-6 py-2 bg-amber-50 ...">
    1000 tadan ortiq yozuv mavjud...
  </div>
)}
```
and
```tsx
{truncatedPayments && (
  <div className="px-6 py-2 bg-amber-50 ...">
    1000 tadan ortiq yozuv mavjud...
  </div>
)}
```
Delete both.

- [ ] **Step 5: Add `Turi` column header to the payments table**

Find the payments table `<thead>` and add a `Turi` column after `#`:

```tsx
<thead>
  <tr className="border-b border-[#f0e8dc]">
    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-4 py-3 uppercase tracking-wide w-10">#</th>
    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide w-20">Turi</th>
    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Sana</th>
    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Kontragent</th>
    <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Summa</th>
    <th className="px-4 py-3 w-16" />
  </tr>
</thead>
```

Also update `colSpan={5}` on the empty-state `<td>` to `colSpan={6}`.

- [ ] **Step 6: Add type badge to each payment row**

Find the payment row render (the `.map((p, i) =>` block) and add a `<td>` for the type badge right after the `#` td:

```tsx
<td className="px-2 py-3">
  <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
    p.type === 'cashin'
      ? 'bg-green-100 text-green-700'
      : 'bg-blue-100 text-blue-700'
  }`}>
    {p.type === 'cashin' ? 'Naqd' : 'Bank'}
  </span>
</td>
```

Also update the skeleton loading rows to include an extra `<td>` for the new column (add `<td className="px-2 py-3"><Skeleton className="h-4 w-12" /></td>` after the first skeleton td).

- [ ] **Step 7: Fix container widths**

Find all occurrences of `max-w-screen-xl` in DayPage.tsx and change them to `max-w-screen-2xl`. There should be 2: one in the header div and one in the main element.

- [ ] **Step 8: Run TypeScript check**

```bash
npx tsc --noEmit
```
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add src/pages/DayPage.tsx
git commit -m "feat: add cashin to payments, Naqd/Bank badge, remove truncation warnings, wider container"
```

---

### Task 7: Fix CounterpartyPage container width

**Files:**
- Modify: `src/pages/CounterpartyPage.tsx`

- [ ] **Step 1: Change max-w-screen-xl to max-w-screen-2xl**

There are 2 occurrences of `max-w-screen-xl` in CounterpartyPage.tsx — one in the header inner div and one in the main element. Change both to `max-w-screen-2xl`.

- [ ] **Step 2: Run TypeScript check**

```bash
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add src/pages/CounterpartyPage.tsx
git commit -m "fix: widen CounterpartyPage container to max-w-screen-2xl"
```

---

## Final Check

After all tasks:

- [ ] Run full TypeScript check: `npx tsc --noEmit` — zero errors expected
- [ ] Run dev server: `npm run dev` — verify dashboard loads, products show interval dates, navigating away and back doesn't re-fetch, refresh button triggers fresh fetch, payments show Naqd/Bank badges
