# Dashboard Data Improvements Design
**Date:** 2026-03-13
**Project:** Comfort Textile Dashboard
**Status:** Approved

---

## Overview

Fix six interconnected data quality and UX issues: cache dashboard data so navigation doesn't re-fetch, widen the container so 5 cards fit, fix empty agent names on demand/payment rows, add cash-in alongside payment-in, paginate all list endpoints to return complete data without hitting MoySklad rate limits, and tie the products table to the navbar interval selector.

---

## Section 1: MoySklad Rate-Limiting & Pagination Infrastructure

### 1.1 Concurrency Semaphore

Add a module-level `MoySkladSemaphore` in `src/api/moysklad.ts` that caps concurrent in-flight requests at **10**. All MoySklad `fetch()` calls go through a new `msFetch(url, init)` helper that acquires a slot before sending and releases it when the response (or error) returns.

```typescript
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
```

### 1.2 msFetch — semaphore + 429 retry

```typescript
async function msFetch(url: string, init: RequestInit): Promise<Response> {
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
```

Replace every bare `fetch(url, ...)` call in `moysklad.ts` with `msFetch(url, ...)`. The existing `get()` helper also calls `fetch` — update it too.

### 1.3 paginateAll helper

```typescript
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

The `buildUrl` callback receives the current offset and returns the full URL. Pages are fetched **sequentially** within a single `paginateAll` call (page N+1 waits for page N). Multiple independent `paginateAll` calls (demands vs payments vs cashin) still run concurrently — each holds its own semaphore slots.

### 1.4 Apply paginateAll to fetchers

Update these functions to use `paginateAll` instead of a single fetch. All of them must **stop using the `get()` helper** and build URLs manually so that `paginateAll` can inject the `offset` parameter.

| Function | Endpoint | Current limit | Notes |
|---|---|---|---|
| `fetchDemandRows` | `/entity/demand`, `/entity/retaildemand` | 1000 | Has AbortSignal — pass in `init` |
| `listPayments` | `/entity/paymentin` | 1000 | |
| `listCashIn` (NEW) | `/entity/cashin` | 1000 | |
| `getDebtAndCredit` | `/report/counterparty` | 1000 | Currently uses `get()` — switch to manual URL |
| `getTopProducts` | `/report/profit/byproduct` | 100 → 1000 | Currently uses `get()` — switch to manual URL |

**`fetchDemandRows` pattern** (already uses manual URL — add offset):
```typescript
async function fetchDemandRows(entity, token, from, to, signal?) {
  const filter = `moment>=${from};moment<=${to}`
  const limit = 1000
  const init = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<RawRow>(
    offset => `${BASE}/entity/${entity}?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  return rows.map(row => ({ ... }))
}
```

**`listPayments` / `listCashIn`** — same pattern as `fetchDemandRows` but entity is `paymentin` or `cashin`.

**`getDebtAndCredit`** — switch from `get('/report/counterparty', { limit: '1000' }, token)` to:
```typescript
const limit = 1000
const init = { headers: { Authorization: `Bearer ${token}` } }
const rows = await paginateAll<RawCounterpartyRow>(
  offset => `${BASE}/report/counterparty?limit=${limit}&offset=${offset}`,
  init, limit
)
```

**`getTopProducts`** — switch from `get('/report/profit/byproduct', { momentFrom, momentTo, limit: '100', expand: '...' }, token)` to:
```typescript
const limit = 1000
const init = { headers: { Authorization: `Bearer ${token}` } }
const qs = `momentFrom=${encodeURIComponent(msDate(from))}&momentTo=${encodeURIComponent(msDate(to))}&expand=assortment,assortment.images`
const rows = await paginateAll<RawProductRow>(
  offset => `${BASE}/report/profit/byproduct?${qs}&limit=${limit}&offset=${offset}`,
  init, limit
)
// then filter, sort, slice(0, 50) as before
```

**AbortSignal mid-pagination:** Since `paginateAll` calls `msFetch` sequentially, if the signal fires between pages, the next `msFetch` call will throw an `AbortError`. The caller's existing try/catch (in DayPage's `loadData`) handles it as before — no additional changes needed.

**Also update the `get()` helper** to call `msFetch` instead of `fetch` directly so any remaining callers (e.g. `getDayStats`) also benefit from the semaphore and 429 retry.

---

## Section 2: Agent Name Fix

### Problem

`demand`, `paymentin`, and `cashin` rows show "—" for agent names despite `expand=agent` being in the URL. For `retaildemand`, anonymous walk-in buyers genuinely have no counterparty name — this is expected.

### Fix

**For `retaildemand`:** Change the fallback from `'—'` to `"Chakana mijoz"`:
```typescript
agent: { name: row.agent?.name || (entity === 'retaildemand' ? 'Chakana mijoz' : '—') }
```

**For `demand`, `paymentin`, `cashin`:** If names are still "—" after the semaphore fix (less concurrent pressure on MoySklad expand), the root cause is the nginx proxy. The nginx `proxy_pass` must forward the complete query string including `expand`. Check that the nginx config uses `proxy_pass` with full `$request_uri` (not `$uri` which strips the query string). Standard fix:

```nginx
location /api/moysklad/ {
  proxy_pass https://api.moysklad.ru/api/remap/1.2/;
  proxy_set_header Host api.moysklad.ru;
  # do NOT use rewrite or $uri here — use proxy_pass with trailing slash only
}
```

The implementer should test `expand=agent` directly via the Vite dev proxy first. If it works in dev but not prod, the nginx config is the cause.

---

## Section 3: Cash-In + Payment-In

### API Change

Add `type: 'paymentin' | 'cashin'` to `PaymentRow`:
```typescript
export interface PaymentRow {
  id: string
  moment: string
  sum: number
  agent: { name: string }
  meta: { uuidHref: string | null }
  type: 'paymentin' | 'cashin'   // NEW
}
```

Add `listCashIn` using `/entity/cashin?filter=...&limit=1000&expand=agent` — identical to `listPayments` except endpoint and `type: 'cashin'`. Both functions use `paginateAll`.

### DayPage Change

In `loadData`, fetch all four sources in parallel; store merged payments in the existing `payments` state (keeping `setPayments`):
```typescript
const [d, rd, p, ci] = await Promise.all([
  listDemands(token, from, to, signal),
  listRetailDemands(token, from, to, signal),
  listPayments(token, from, to, signal),
  listCashIn(token, from, to, signal),
])
const mergedPayments = [...p, ...ci].sort((a, b) =>
  a.moment < b.moment ? 1 : -1   // newest first
)
setDemands([...d, ...rd])
setPayments(mergedPayments)
// no truncation state — paginateAll fetches everything
```

The summary bar count `{payments?.length ?? 0} ta to'lov` uses the merged list length automatically since it reads from the same `payments` state.

### Payments Table Badge

Add a `Turi` column (after `#`, before `Sana`) showing the payment type:

```tsx
<span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
  p.type === 'cashin'
    ? 'bg-green-100 text-green-700'
    : 'bg-blue-100 text-blue-700'
}`}>
  {p.type === 'cashin' ? 'Naqd' : 'Bank'}
</span>
```

The sort options (date, name) apply to the merged list.

---

## Section 4: Dashboard Cache

### Cache Module

Create `src/cache/dashboardCache.ts` — a plain module-level object (no React, no TTL):

```typescript
import type { DayStats, DebtRow, CreditRow, CounterpartyRow, ProductRow, MoneyReport } from '../api/moysklad'

export interface DashboardCacheData {
  orgName: string
  today: DayStats | null
  yesterday: DayStats | null
  intervalStats: DayStats | null
  intervalKey: string          // `${from}__${to}` — invalidated when interval changes
  debtors: DebtRow | null
  creditors: CreditRow | null
  products: ProductRow[] | null
  productsIntervalKey: string  // same format, products are also interval-scoped
  money: MoneyReport | null
}
// Note: counterpartyRows are NOT cached here — CounterpartyPage fetches independently.

let cache: DashboardCacheData | null = null

export function getCache(): DashboardCacheData | null { return cache }

export function setCache(data: DashboardCacheData): void { cache = data }

export function patchCache(patch: Partial<DashboardCacheData>): void {
  if (cache) cache = { ...cache, ...patch }
}

export function clearCache(): void { cache = null }
```

### DashboardPage Integration

**Interval ref** — add a ref that always holds the current interval so `loadAll` can read it without being in its dep array:
```typescript
const intervalRef = useRef(interval)
useEffect(() => { intervalRef.current = interval }, [interval])
```

**Restructure `loadAll`** — capture all resolved values in local variables so they can be passed to `setCache`. The current implementation uses `.then(setXxx)` inline; change to awaiting and storing:
```typescript
const loadAll = useCallback(async () => {
  setLoading(true); setErrors({})
  const iv = intervalRef.current

  // currencies: fire and forget (no impact on cache)
  getCurrencies(token).then(setCurrencies).catch(() => {})

  // Batch 1
  const [todayRes, yestRes, ivRes] = await Promise.allSettled([
    getDayStats(token, 0),
    getDayStats(token, -1),
    getDayStatsForRange(token, iv.from, iv.to),
  ])
  const todayVal      = todayRes.status  === 'fulfilled' ? todayRes.value  : null
  const yestVal       = yestRes.status   === 'fulfilled' ? yestRes.value   : null
  const ivStatsVal    = ivRes.status     === 'fulfilled' ? ivRes.value     : null
  setToday(todayVal); setYesterday(yestVal); setIntervalStats(ivStatsVal)

  // Batch 2
  const dcResult = await getDebtAndCredit(token).catch(() => null)
  const debtorsVal   = dcResult?.debtors   ?? null
  const creditorsVal = dcResult?.creditors ?? null
  setDebtors(debtorsVal); setCreditors(creditorsVal)
  // counterpartyRows not stored in DashboardPage state — CounterpartyPage fetches independently

  // Batch 3
  const [prodsRes, moneyRes] = await Promise.allSettled([
    getTopProducts(token, iv.from, iv.to),
    getMoneyReport(token),
  ])
  const prodsVal = prodsRes.status  === 'fulfilled' ? prodsRes.value  : null
  const moneyVal = moneyRes.status  === 'fulfilled' ? moneyRes.value  : null
  setProducts(prodsVal); setMoney(moneyVal)

  // orgName: awaited here so it's available for setCache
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
}, [token])  // interval read via intervalRef — no stale closure, no re-fire on interval change
```


**On mount:**
```typescript
useEffect(() => {
  const cached = getCache()
  if (cached) {
    setOrgName(cached.orgName)
    setToday(cached.today); setYesterday(cached.yesterday)
    setIntervalStats(cached.intervalStats)
    setDebtors(cached.debtors); setCreditors(cached.creditors)
    setProducts(cached.products); setMoney(cached.money)
    // no counterpartyRows setter in DashboardPage — CounterpartyPage handles its own state
    setLoading(false)
    // if interval changed since cache was built, refresh interval-dependent data
    const key = `${interval.from}__${interval.to}`
    if (cached.intervalKey !== key) refreshIntervalData(interval)
    return
  }
  loadAll()
}, [])  // empty deps — intentional, run once on mount
```

**`refreshIntervalData`** — extract interval-dependent fetching into a named function:
```typescript
const refreshIntervalData = useCallback(async (iv: DateRange) => {
  const [ivStats, prods] = await Promise.allSettled([
    getDayStatsForRange(token, iv.from, iv.to),
    getTopProducts(token, iv.from, iv.to),
  ])
  const ivStatsVal = ivStats.status  === 'fulfilled' ? ivStats.value  : null
  const prodsVal   = prods.status    === 'fulfilled' ? prods.value    : null
  setIntervalStats(ivStatsVal)
  setProducts(prodsVal)
  const ivKey = `${iv.from}__${iv.to}`
  patchCache({ intervalStats: ivStatsVal, intervalKey: ivKey, products: prodsVal, productsIntervalKey: ivKey })
}, [token])
```

**Interval debounce effect** — update to call `refreshIntervalData` instead of inline fetching:
```typescript
useEffect(() => {
  if (isFirstIntervalRender.current) { isFirstIntervalRender.current = false; return }
  if (intervalDebounce.current) clearTimeout(intervalDebounce.current)
  intervalDebounce.current = setTimeout(() => refreshIntervalData(interval), 400)
  return () => { if (intervalDebounce.current) clearTimeout(intervalDebounce.current) }
}, [interval, refreshIntervalData])
```

**Refresh button** — already present (`RefreshCw` in navbar). Update `handleRefresh`:
```typescript
function handleRefresh() { clearCache(); loadAll() }
```

**Remove products date picker** — remove `productFrom`, `productTo`, `activePreset` state, the `loadProducts` function, and the date preset row from the products section JSX.

---

## Section 5: Pagination for Stat Cards

`getDayStats` and `getDayStatsForRange` use `limit: '1000'` on demand/retail/payment fetches for the stat cards. These functions aggregate sums and counts. If a business has >1000 documents in a single day, counts and sums would be wrong. Apply `paginateAll` here too — the functions rebuild their aggregation from the full rows array.

However, note: if this makes the dashboard load significantly slower for large accounts, the implementer may leave stat-card fetchers at 1000 with a small visual asterisk. Prefer correctness.

---

## Section 6: Container Width

Change `max-w-screen-xl` → `max-w-screen-2xl` on all pages:
- `DashboardPage.tsx` — header `<div>` and `<main>`
- `DayPage.tsx` — header `<div>` and `<main>`
- `CounterpartyPage.tsx` — header `<div>` and `<main>`

---

## Section 7: Remove Truncation Warnings

Remove these from `DayPage.tsx` since `paginateAll` fetches complete data:
- `truncatedDemands` state + warning banner
- `truncatedPayments` state + warning banner

---

## Data Flow After Changes

```
Dashboard mount
  └─ check cache → HIT: restore state, check interval key
                → MISS: loadAll()
                    ├─ getDayStats (today)          ─┐
                    ├─ getDayStats (yesterday)        │ parallel, semaphore-guarded
                    ├─ getDayStatsForRange (interval) │ each paginates internally
                    ├─ getDebtAndCredit              ─┘
                    ├─ getTopProducts (interval)
                    └─ getMoneyReport
                    → setCache(all results)

Interval change (debounced 400ms)
  ├─ getDayStatsForRange(new interval) → patchCache({intervalStats, intervalKey})
  └─ getTopProducts(new interval)      → patchCache({products, productsIntervalKey})

Refresh button
  └─ clearCache() → loadAll()

DayPage (today/yesterday/interval)
  └─ Promise.all([listDemands, listRetailDemands, listPayments, listCashIn])
       each paginates internally, semaphore-guarded
```

---

## File Changes

### comfort-textile-dashboard
- `src/api/moysklad.ts` — add `Semaphore`, `msFetch`, `paginateAll`; update all fetchers; add `listCashIn`; add `type` to `PaymentRow`; fix retaildemand agent fallback; apply pagination to `getTopProducts` + stat card fetchers
- `src/cache/dashboardCache.ts` — **NEW**: module-level cache
- `src/pages/DashboardPage.tsx` — cache integration; remove products date picker; fix `loadAll` deps; update interval debounce to also refresh products; update `handleRefresh`
- `src/pages/DayPage.tsx` — add `listCashIn`; merge payments; add type badge; remove truncation state/banners; `max-w-screen-2xl`
- `src/pages/CounterpartyPage.tsx` — `max-w-screen-2xl`

---

## Out of Scope

- No server-side caching
- No persistent cache across browser sessions (refresh clears it)
- No loading progress bar during multi-page pagination (spinner is sufficient)
- No pagination UI for CounterpartyPage (all data loaded upfront)
