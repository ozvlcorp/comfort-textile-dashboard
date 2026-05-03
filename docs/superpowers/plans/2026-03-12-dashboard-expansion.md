# Dashboard Expansion Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand the single-page dashboard into a multi-page app with routing, a global interval selector, detail pages for today/yesterday/interval demands+payments, a counterparty page, and clickable product/entity links to MoySklad.

**Architecture:** Add HashRouter from react-router-dom; lift token/currencies/interval into AppContext shared across all routes; extract reusable components from DashboardPage into src/components/; add new API fetchers for per-row demand/payment/counterparty data; build DayPage and CounterpartyPage as new route components.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Vite, react-router-dom (HashRouter), lucide-react, MoySklad REST API

---

## Chunk 1: Infrastructure — Router, Context, Component Extraction

### Task 1: Install react-router-dom

**Files:**
- Modify: `package.json` (via npm install)

- [ ] **Step 1: Install the package**

```bash
npm install react-router-dom
```

Expected: `react-router-dom` appears in `package.json` dependencies.

- [ ] **Step 2: Commit**

```bash
git add package.json package-lock.json
git commit -m "feat: install react-router-dom"
```

---

### Task 2: Extract shared components

Currently `Amount`, `Skeleton`, `StatCard`, `ProductImage`, and the `splitAmount` helper are all defined as local functions inside `DashboardPage.tsx`. Move them to `src/components/` so new pages can import them.

**Files:**
- Create: `src/components/Amount.tsx`
- Create: `src/components/Skeleton.tsx`
- Create: `src/components/StatCard.tsx`
- Create: `src/components/ProductImage.tsx`
- Modify: `src/pages/DashboardPage.tsx` — remove the local definitions, import from components

- [ ] **Step 1: Create `src/components/Amount.tsx`**

```tsx
/** Splits integer into thousands groups; extracts decimal string */
export function splitAmount(n: number): { intParts: string[]; dec: string } {
  const abs = Math.abs(n)
  const full = abs.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const commaIdx = full.lastIndexOf(',')
  const intParts = full.slice(0, commaIdx).split('\u00a0')
  return { intParts, dec: full.slice(commaIdx) }
}

export function Amount({
  value, currency, size = 'base', className = ''
}: {
  value: number
  currency?: string
  size?: 'sm' | 'base' | 'lg' | '2xl'
  className?: string
}) {
  const neg = value < 0
  const { intParts, dec } = splitAmount(value)
  const sizes = { sm: 'text-sm', base: 'text-base', lg: 'text-lg', '2xl': 'text-2xl' }
  const mainColor = neg ? 'text-red-500' : 'text-[#2a2420]'
  return (
    <span className={`font-mono ${sizes[size]} ${className}`}>
      {neg && <span className={mainColor}>−</span>}
      <span className={`font-semibold ${mainColor}`}>
        {intParts.flatMap((p, i) =>
          i === 0 ? [p] : [<span key={`s${i}`} className="text-[#d4c4a8] font-light select-none">.</span>, p]
        )}
      </span>
      <span className="text-[#bda07a] font-normal">{dec}</span>
      {currency && <span className="text-[#bda07a] font-normal text-[0.75em] ml-1">{currency}</span>}
    </span>
  )
}
```

- [ ] **Step 2: Create `src/components/Skeleton.tsx`**

```tsx
export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`inline-block bg-[#ede4d4] rounded animate-pulse ${className}`} />
}
```

- [ ] **Step 3: Create `src/components/StatCard.tsx`**

```tsx
import type { ComponentType, ReactNode } from 'react'
import { Skeleton } from './Skeleton'

export function StatCard({
  title, color, icon: Icon, iconColor, loading, error, onClick, children
}: {
  title: string
  color: string
  icon: ComponentType<{ size?: number; className?: string }>
  iconColor: string
  loading: boolean
  error?: string
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <div
      className={`bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] overflow-hidden card-shadow ${onClick ? 'cursor-pointer hover:-translate-y-0.5 transition-transform' : ''}`}
      style={{ borderTop: `4px solid ${color}` }}
      onClick={onClick}
    >
      <div className="p-6">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold tracking-widest uppercase" style={{ color }}>{title}</span>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${color}18` }}>
            <Icon size={20} className={iconColor} />
          </div>
        </div>
        {error ? (
          <p className="text-xs text-red-500">{error}</p>
        ) : loading ? (
          <div className="space-y-2.5"><Skeleton className="h-8 w-32" /><Skeleton className="h-4 w-24" /></div>
        ) : children}
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Create `src/components/ProductImage.tsx`**

```tsx
import { useState, useEffect, useRef } from 'react'
import { Package } from 'lucide-react'

const imgCache = new Map<string, string>()

export function ProductImage({ href, token }: { href: string | null; token: string }) {
  const [src, setSrc] = useState<string | null>(() => (href ? imgCache.get(href) ?? null : null))
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    if (!href || imgCache.has(href)) return
    fetch(href, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.blob() : null)
      .then(blob => {
        if (blob && blob.size > 0 && mounted.current) {
          const url = URL.createObjectURL(blob)
          imgCache.set(href, url)
          setSrc(url)
        }
      })
      .catch(() => {})
    return () => { mounted.current = false }
  }, [href, token])

  if (!src) {
    return (
      <div className="w-10 h-10 rounded-lg bg-[#f0e8dc] flex items-center justify-center flex-shrink-0">
        <Package size={15} className="text-[#bda07a]" />
      </div>
    )
  }
  return <img src={src} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
}
```

- [ ] **Step 5: Update `src/pages/DashboardPage.tsx` imports and remove local definitions**

At the top of `DashboardPage.tsx`, replace the local `Amount`, `Skeleton`, `StatCard`, `ProductImage`, and `splitAmount` function definitions with imports:

```tsx
import { Amount } from '../components/Amount'
import { Skeleton } from '../components/Skeleton'
import { StatCard } from '../components/StatCard'
import { ProductImage } from '../components/ProductImage'
```

Remove the local definitions of these four functions and the `splitAmount` helper and `imgCache` map from `DashboardPage.tsx` (they are now in their respective component files).

- [ ] **Step 6: Verify the app still builds**

```bash
npm run build
```

Expected: no errors. If there are TypeScript errors, fix imports.

- [ ] **Step 7: Commit**

```bash
git add src/components/ src/pages/DashboardPage.tsx
git commit -m "refactor: extract Amount, Skeleton, StatCard, ProductImage to src/components"
```

---

### Task 3: Create AppContext and update App.tsx with HashRouter

**Files:**
- Create: `src/context/AppContext.tsx`
- Modify: `src/App.tsx`
- Modify: `src/pages/DashboardPage.tsx` — consume context instead of props

- [ ] **Step 1: Export `msDate` and add `DateRange` type to `src/api/moysklad.ts`**

Do both changes in one edit to `src/api/moysklad.ts`:

a) Change `function msDate` to `export function msDate` (line 4).

b) After the `CurrencyRate` interface, add:
```typescript
export interface DateRange {
  from: string   // "YYYY-MM-DD HH:MM:SS"
  to: string     // "YYYY-MM-DD HH:MM:SS"
}
```

- [ ] **Step 1b: Create stub files for pages not yet implemented**

Create `src/pages/DayPage.tsx` (stub — will be replaced in Chunk 4):
```tsx
export default function DayPage({ mode }: { mode: 'today' | 'yesterday' | 'interval' }) {
  return <div className="p-8 text-[#7d6a5a]">DayPage — {mode}</div>
}
```

Create `src/pages/CounterpartyPage.tsx` (stub — will be replaced in Chunk 5):
```tsx
export default function CounterpartyPage() {
  return <div className="p-8 text-[#7d6a5a]">CounterpartyPage</div>
}
```

These allow `App.tsx` to compile now. They will be fully replaced later.

- [ ] **Step 2: Create `src/context/AppContext.tsx`**

```tsx
import { createContext, useContext } from 'react'
import type { CurrencyRate, DateRange } from '../api/moysklad'

export interface AppContextValue {
  token: string
  onLogout: () => void
  currencies: CurrencyRate[]
  setCurrencies: (c: CurrencyRate[]) => void
  interval: DateRange
  setInterval: (r: DateRange) => void
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useAppContext must be used inside AppContext.Provider')
  return ctx
}
```

- [ ] **Step 3: Compute default interval helper**

In `src/context/AppContext.tsx`, add this helper that other files can also import:

```typescript
import { msDate } from '../api/moysklad'  // we'll export msDate in Task 4

export function defaultInterval(): DateRange {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 30)
  from.setHours(0, 0, 0, 0)
  to.setHours(23, 59, 59, 999)
  return { from: msDate(from), to: msDate(to) }
}
```

Note: `msDate` must be exported from `moysklad.ts` — add `export` keyword to its declaration in Task 4.

- [ ] **Step 4: Update `src/App.tsx` to use HashRouter + AppContext + routes**

```tsx
import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppContext, defaultInterval } from './context/AppContext'
import type { CurrencyRate, DateRange } from './api/moysklad'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import DayPage from './pages/DayPage'
import CounterpartyPage from './pages/CounterpartyPage'

const STORAGE_KEY = 'ct_token'

function App() {
  const [token, setToken] = useState<string | null>(null)
  const [currencies, setCurrencies] = useState<CurrencyRate[]>([])
  const [interval, setInterval] = useState<DateRange>(defaultInterval)

  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY)
    if (saved) setToken(saved)
  }, [])

  function handleLogin(accessToken: string) {
    sessionStorage.setItem(STORAGE_KEY, accessToken)
    setToken(accessToken)
  }

  function handleLogout() {
    sessionStorage.removeItem(STORAGE_KEY)
    setToken(null)
  }

  if (!token) {
    return <LoginPage onLogin={handleLogin} />
  }

  return (
    <AppContext.Provider value={{ token, onLogout: handleLogout, currencies, setCurrencies, interval, setInterval }}>
      <HashRouter>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/today" element={<DayPage mode="today" />} />
          <Route path="/yesterday" element={<DayPage mode="yesterday" />} />
          <Route path="/interval" element={<DayPage mode="interval" />} />
          <Route path="/counterparty" element={<CounterpartyPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AppContext.Provider>
  )
}

export default App
```

- [ ] **Step 5: Update `DashboardPage.tsx` to use AppContext instead of props**

Remove the `Props` interface and the `{ token, onLogout }: Props` parameter. Instead consume context:

```tsx
// At top of the component function:
const { token, onLogout, currencies, setCurrencies } = useAppContext()
```

Also remove the `[currencies, setCurrencies]` local state (it now comes from context). Update `getCurrencies(token).then(setCurrencies)` to use the context setter — this already works since `setCurrencies` comes from the context.

Remove the `Props` interface entirely from DashboardPage.tsx.

- [ ] **Step 6: Build to verify**

```bash
npm run build
```

Fix any TypeScript errors (likely from DashboardPage no longer accepting props).

- [ ] **Step 7: Commit**

```bash
git add src/context/ src/App.tsx src/pages/DashboardPage.tsx src/api/moysklad.ts
git commit -m "feat: add AppContext, HashRouter, and route structure"
```

---

## Chunk 2: API Layer Updates

### Task 4: Fix moysklad.ts — debtor/creditor inversion, extend types, add new fetchers

**Files:**
- Modify: `src/api/moysklad.ts`

Note: `msDate` export and `DateRange` type were already added in Task 3 Step 1. Do not re-add them here.

- [ ] **Step 1: Fix debtor/creditor inversion in `getDebtAndCredit`**

The current code has the logic swapped. `bal > 0` means the counterparty owes US (debtor), `bal < 0` means we owe them (creditor). Fix lines 141-145:

Change:
```typescript
  for (const r of data.rows) {
    const bal = r.balance || 0
    if (bal > 0) { creditorCount++; creditorSum += bal }
    else if (bal < 0) { debtorCount++;  debtorSum  += Math.abs(bal) }
  }
```

To:
```typescript
  for (const r of data.rows) {
    const bal = r.balance || 0
    if (bal > 0) { debtorCount++;   debtorSum   += bal }
    else if (bal < 0) { creditorCount++; creditorSum += Math.abs(bal) }
  }
```

- [ ] **Step 2: Add new types for per-row data**

After the `DateRange` interface already added in Task 3 Step 1, add the following (do NOT re-add DateRange):

```typescript
/** Per-row demand/retaildemand for DayPage */
export interface DemandRow {
  id: string
  moment: string
  sum: number             // kopecks
  agent: { name: string }
  meta: { uuidHref: string }
  type: 'demand' | 'retaildemand'
}

/** Per-row paymentin for DayPage */
export interface PaymentRow {
  id: string
  moment: string
  sum: number             // kopecks
  agent: { name: string }
  meta: { uuidHref: string }
}

/** Per-row counterparty for CounterpartyPage */
export interface CounterpartyRow {
  id: string
  name: string
  balance: number         // kopecks; positive = debtor, negative = creditor
  uuidHref: string | null
}
```

- [ ] **Step 4: Extend `ProductRow` with link fields**

Change the existing `ProductRow` interface to:

```typescript
export interface ProductRow {
  name: string
  uom: string
  quantity: number
  sum: number
  imageHref: string | null
  uuidHref: string | null       // assortment.meta.uuidHref — direct MoySklad web link
  assortmentId: string | null   // fallback: id for constructing link
  assortmentType: string | null // 'product' | 'variant' — for URL construction
}
```

- [ ] **Step 3: Update `getTopProducts` to return link fields**

In `getTopProducts`, the API response has `assortment.meta` with additional fields. Update the type annotation and mapping:

Change the type annotation inside `get<{...}>` to include:
```typescript
assortment: {
  meta: { href: string; type: string; uuidHref?: string }
  id?: string
  name: string
  uom?: { name: string }
  images?: { rows: Array<{ miniature?: { href: string } }> }
}
```

Update the `.map(r => {...})` to include the new fields:
```typescript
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
```

- [ ] **Step 4: Extend `getDebtAndCredit` to return per-row data**

Change the function signature and implementation to also return `CounterpartyRow[]`:

```typescript
export async function getDebtAndCredit(token: string): Promise<{
  debtors: DebtRow
  creditors: CreditRow
  rows: CounterpartyRow[]
}> {
  const data = await get<{
    rows: Array<{
      id: string
      name: string
      balance: number
      meta: { uuidHref?: string; href: string }
    }>
  }>(
    '/report/counterparty', { limit: '1000' }, token
  ).catch(() => ({ rows: [] as Array<{ id: string; name: string; balance: number; meta: { uuidHref?: string; href: string } }> }))

  let debtorCount = 0, debtorSum = 0
  let creditorCount = 0, creditorSum = 0
  const rows: CounterpartyRow[] = []

  for (const r of data.rows) {
    const bal = r.balance || 0
    if (bal > 0) { debtorCount++;   debtorSum   += bal }
    else if (bal < 0) { creditorCount++; creditorSum += Math.abs(bal) }
    if (bal !== 0) {
      rows.push({
        id: r.id,
        name: r.name,
        balance: bal,
        uuidHref: r.meta?.uuidHref ?? null,
      })
    }
  }

  return {
    debtors:   { count: debtorCount,   sum: debtorSum   / 100 },
    creditors: { count: creditorCount, sum: creditorSum / 100 },
    rows,
  }
}
```

- [ ] **Step 5: Add new list fetchers for DayPage**

Add these three new functions at the end of `moysklad.ts`:

```typescript
/** Fetch individual demand rows with agent name, for DayPage */
export async function listDemands(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<DemandRow[]> {
  const filter = `moment>=${from};moment<=${to}`
  const url = `${BASE}/entity/demand?filter=${encodeURIComponent(filter)}&limit=1000&expand=agent`
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  if (!r.ok) return []
  const data: { rows: Array<{ id: string; moment: string; sum: number; agent?: { name: string }; meta: { uuidHref: string } }> } = await r.json()
  return data.rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref || '' },
    type: 'demand' as const,
  }))
}

/** Fetch individual retaildemand rows with agent name, for DayPage */
export async function listRetailDemands(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<DemandRow[]> {
  const filter = `moment>=${from};moment<=${to}`
  const url = `${BASE}/entity/retaildemand?filter=${encodeURIComponent(filter)}&limit=1000&expand=agent`
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  if (!r.ok) return []
  const data: { rows: Array<{ id: string; moment: string; sum: number; agent?: { name: string }; meta: { uuidHref: string } }> } = await r.json()
  return data.rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref || '' },
    type: 'retaildemand' as const,
  }))
}

/** Fetch individual paymentin rows with agent name, for DayPage */
export async function listPayments(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<PaymentRow[]> {
  const filter = `moment>=${from};moment<=${to}`
  const url = `${BASE}/entity/paymentin?filter=${encodeURIComponent(filter)}&limit=1000&expand=agent`
  const r = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  })
  if (!r.ok) return []
  const data: { rows: Array<{ id: string; moment: string; sum: number; agent?: { name: string }; meta: { uuidHref: string } }> } = await r.json()
  return data.rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref || '' },
  }))
}
```

- [ ] **Step 6: Add `getDayStatsForRange` to `moysklad.ts`**

Add this function at the end of `src/api/moysklad.ts` (before the list fetchers added in Step 7, or after — order doesn't matter):

```typescript
/** Stats for an arbitrary date range (for the Tanlangan davr card and interval page) */
export async function getDayStatsForRange(token: string, from: string, to: string): Promise<DayStats> {
  const dateFilter = `moment>=${from};moment<=${to}`

  type DocRow = { sum: number; rate?: { value?: number } }
  const empty = { rows: [] as DocRow[] }

  const [demands, retail, payments] = await Promise.all([
    get<{ rows: DocRow[] }>('/entity/demand',       { filter: dateFilter, limit: '1000' }, token).catch(() => empty),
    get<{ rows: DocRow[] }>('/entity/retaildemand',  { filter: dateFilter, limit: '1000' }, token).catch(() => empty),
    get<{ rows: DocRow[] }>('/entity/paymentin',     { filter: dateFilter, limit: '1000' }, token).catch(() => ({ rows: [] as DocRow[] }))
  ])

  const toBase = (r: DocRow) => (r.sum || 0) * (r.rate?.value ?? 1)
  const sum = (rows: DocRow[]) => rows.reduce((s, r) => s + toBase(r), 0) / 100
  return {
    count:       demands.rows.length + retail.rows.length,
    demandCount: demands.rows.length,
    retailCount: retail.rows.length,
    orderSum:    sum(demands.rows) + sum(retail.rows),
    demandSum:   sum(demands.rows),
    retailSum:   sum(retail.rows),
    paymentSum:  sum(payments.rows) + sum(retail.rows),
  }
}
```

- [ ] **Step 7: Build to verify**

```bash
npm run build
```

Fix any TypeScript errors.

- [ ] **Step 8: Commit**

```bash
git add src/api/moysklad.ts
git commit -m "feat: fix debtor/creditor inversion, add per-row types, list fetchers, getDayStatsForRange"
```

---

## Chunk 3: Navbar Interval Selector + Dashboard Updates

### Task 5: Create IntervalSelector component

**Files:**
- Create: `src/components/IntervalSelector.tsx`

- [ ] **Step 1: Create `src/components/IntervalSelector.tsx`**

```tsx
import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { msDate } from '../api/moysklad'

type PresetKey = 'all' | '7' | '30' | 'month' | 'custom'

function makeRange(key: PresetKey, customFrom?: string, customTo?: string) {
  const now = new Date()
  const end = new Date(now); end.setHours(23, 59, 59, 999)

  if (key === 'all') {
    const start = new Date(now.getFullYear() - 2, 0, 1, 0, 0, 0, 0)
    return { from: msDate(start), to: msDate(end) }
  }
  if (key === '7') {
    const start = new Date(now); start.setDate(start.getDate() - 6); start.setHours(0, 0, 0, 0)
    return { from: msDate(start), to: msDate(end) }
  }
  if (key === '30') {
    const start = new Date(now); start.setDate(start.getDate() - 29); start.setHours(0, 0, 0, 0)
    return { from: msDate(start), to: msDate(end) }
  }
  if (key === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
    return { from: msDate(start), to: msDate(end) }
  }
  // custom
  if (customFrom && customTo) {
    const s = new Date(customFrom + 'T00:00:00');
    const e = new Date(customTo + 'T23:59:59')
    return { from: msDate(s), to: msDate(e) }
  }
  return null
}

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'all',   label: 'Barcha vaqt' },
  { key: '7',     label: '7 kun' },
  { key: '30',    label: '30 kun' },
  { key: 'month', label: 'Bu oy' },
]

export function IntervalSelector() {
  const { setInterval } = useAppContext()
  const [active, setActive] = useState<PresetKey>('30')
  const [showPicker, setShowPicker] = useState(false)
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')

  function applyPreset(key: PresetKey) {
    setActive(key)
    setShowPicker(false)
    const range = makeRange(key)
    if (range) setInterval(range)
  }

  function applyCustom() {
    if (!customFrom || !customTo) return
    const range = makeRange('custom', customFrom, customTo)
    if (range) {
      setInterval(range)
      setActive('custom')
      setShowPicker(false)
    }
  }

  return (
    <div className="flex items-center gap-1 flex-wrap">
      {PRESETS.map(p => (
        <button
          key={p.key}
          onClick={() => applyPreset(p.key)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
            active === p.key
              ? 'bg-[#b5714e] text-white'
              : 'text-[#7d6a5a] hover:bg-[#f5f0e8] border border-[#dfd1b8]'
          }`}
        >
          {p.label}
        </button>
      ))}

      <div className="relative">
        <button
          onClick={() => setShowPicker(v => !v)}
          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all border ${
            active === 'custom'
              ? 'bg-[#b5714e] text-white border-[#b5714e]'
              : 'text-[#7d6a5a] border-[#dfd1b8] hover:border-[#b5714e] hover:text-[#b5714e]'
          }`}
          title="Sana tanlash"
        >
          <CalendarDays size={14} />
        </button>

        {showPicker && (
          <div className="absolute top-10 right-0 z-50 bg-white border border-[#dfd1b8] rounded-xl shadow-lg p-3 flex items-center gap-2 whitespace-nowrap">
            <input
              type="date"
              value={customFrom}
              max={customTo || undefined}
              onChange={e => setCustomFrom(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#dfd1b8] bg-[#faf8f5] text-sm text-[#2a2420] focus:outline-none focus:border-[#b5714e]"
            />
            <span className="text-[#bda07a] text-sm">—</span>
            <input
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={e => setCustomTo(e.target.value)}
              className="px-2 py-1 rounded-lg border border-[#dfd1b8] bg-[#faf8f5] text-sm text-[#2a2420] focus:outline-none focus:border-[#b5714e]"
            />
            <button
              onClick={applyCustom}
              disabled={!customFrom || !customTo}
              className="px-3 py-1 rounded-lg text-sm font-medium bg-[#b5714e] text-white hover:bg-[#9a5d3d] transition-all disabled:opacity-40"
            >
              OK
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Build to verify**

```bash
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/components/IntervalSelector.tsx
git commit -m "feat: add IntervalSelector navbar component"
```

---

### Task 6: Update DashboardPage — 5 cards, interval card, clickable cards, product links, interval selector in navbar

**Files:**
- Modify: `src/pages/DashboardPage.tsx`

- [ ] **Step 1: Add `useNavigate` import and interval context consumption**

At the top of `DashboardPage.tsx`, update imports to include:

```tsx
import { useNavigate } from 'react-router-dom'
import { IntervalSelector } from '../components/IntervalSelector'
import { useAppContext } from '../context/AppContext'
```

At the top of the component function, add:
```tsx
const navigate = useNavigate()
const { token, onLogout, currencies, setCurrencies, interval } = useAppContext()
```

Remove the old `const { token, onLogout, currencies, setCurrencies } = useAppContext()` line (replace it with this extended version).

- [ ] **Step 2: Add interval stats state**

Add new state for the interval card (alongside existing today/yesterday state):

```tsx
const [intervalStats, setIntervalStats] = useState<DayStats | null>(null)
```

Also add an error key for it: `errors.interval`.

- [ ] **Step 3: Add `getDayStatsForRange` to the import in `DashboardPage.tsx`**

The function was added to `moysklad.ts` in Chunk 2. Just add it to the import at the top of `DashboardPage.tsx`:

```tsx
import {
  getDayStats, getDayStatsForRange, getDebtAndCredit, getTopProducts, getMoneyReport,
  getCurrencies, getOrganizationName,
  type DayStats, type DebtRow, type CreditRow, type ProductRow, type MoneyReport, type CurrencyRate
} from '../api/moysklad'
```

- [ ] **Step 4: Load interval stats in DashboardPage**

In `loadAll`, add interval stats loading in Batch 1 (alongside today/yesterday):

```tsx
await Promise.allSettled([
  getDayStats(token, 0).then(setToday).catch(e => setErr('today', e)),
  getDayStats(token, -1).then(setYesterday).catch(e => setErr('yesterday', e)),
  getDayStatsForRange(token, interval.from, interval.to).then(setIntervalStats).catch(e => setErr('interval', e)),
])
```

Also add a `useEffect` to reload interval stats when `interval` changes (with 400ms debounce):

```tsx
const intervalDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)

useEffect(() => {
  if (intervalDebounce.current) clearTimeout(intervalDebounce.current)
  intervalDebounce.current = setTimeout(() => {
    setIntervalStats(null)
    getDayStatsForRange(token, interval.from, interval.to)
      .then(setIntervalStats)
      .catch(e => setErr('interval', e))
  }, 400)
  return () => { if (intervalDebounce.current) clearTimeout(intervalDebounce.current) }
}, [interval, token])
```

- [ ] **Step 5: Add IntervalSelector to the navbar**

In the header, between the `<div className="flex-1" />` spacer and the date display, add:

```tsx
<IntervalSelector />
```

So the header layout becomes:
- Logo + org name
- `<div className="flex-1" />`
- `<IntervalSelector />`  ← NEW
- Date + last-updated
- Refresh button
- Logout button

- [ ] **Step 6: Update the stat card grid to 5 cards**

First, update the lucide-react import at line 2 of `DashboardPage.tsx` to include `CalendarDays` (already done in Step 1 above if you followed that step — skip if already present):

```tsx
import { RefreshCw, LogOut, Package, Landmark, Clock, TrendingDown, TrendingUp, ShoppingBag, ShoppingCart, CalendarDays } from 'lucide-react'
```

Then change the grid class from `lg:grid-cols-4` to `lg:grid-cols-5` (or use `xl:grid-cols-5 lg:grid-cols-3 sm:grid-cols-2`).

Add the new interval card (3rd position) between Yesterday and Qarzdorlar:

```tsx
{/* Tanlangan davr */}
<StatCard
  title="Tanlangan davr"
  color="#7c3aed"
  icon={CalendarDays}
  iconColor="text-violet-600"
  loading={statLoading && !intervalStats}
  error={errors.interval}
  onClick={() => navigate('/interval')}
>
  {intervalStats && (
    <div>
      <div className="leading-tight">
        {intervalStats.orderSum > 0
          ? <Amount value={intervalStats.orderSum} currency={cc} size="2xl" />
          : <span className="text-[#bda07a] text-lg">Sotuv yo'q</span>}
      </div>
      {intervalStats.orderSum > 0 && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[#7d6a5a] shrink-0">Ulgurji {intervalStats.demandCount > 0 && `(${intervalStats.demandCount})`}</span>
            <Amount value={intervalStats.demandSum} currency={cc} size="sm" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs text-[#7d6a5a] shrink-0">Chakana {intervalStats.retailCount > 0 && `(${intervalStats.retailCount})`}</span>
            <Amount value={intervalStats.retailSum} currency={cc} size="sm" />
          </div>
        </div>
      )}
      <div className="mt-4 pt-4 border-t border-[#f0e8dc]">
        <p className="text-sm text-[#7d6a5a]">Pul kirimlari</p>
        <div className="mt-0.5">
          {intervalStats.paymentSum > 0
            ? <Amount value={intervalStats.paymentSum} currency={cc} size="base" />
            : <span className="text-[#bda07a] text-sm">To'lov yo'q</span>}
        </div>
      </div>
    </div>
  )}
</StatCard>
```

Update the lucide-react import at line 2 of `DashboardPage.tsx` to include `CalendarDays`:

```tsx
import { RefreshCw, LogOut, Package, Landmark, Clock, TrendingDown, TrendingUp, ShoppingBag, ShoppingCart, CalendarDays } from 'lucide-react'
```

- [ ] **Step 7: Add `onClick` to all 5 StatCards**

- Bugun card: `onClick={() => navigate('/today')}`
- Kecha card: `onClick={() => navigate('/yesterday')}`
- Tanlangan davr: `onClick={() => navigate('/interval')}` (already added above)
- Qarzdorlar card: `onClick={() => navigate('/counterparty?tab=debtors')}`
- Kreditorlar card: `onClick={() => navigate('/counterparty?tab=creditors')}`

The `StatCard` component already accepts an `onClick` prop (added in Task 2 Step 3).

- [ ] **Step 8: Make product names clickable**

In the products table, find the product name cell:
```tsx
<span className="text-sm font-medium text-[#2a2420] line-clamp-2 leading-snug">{p.name}</span>
```

Replace with:
```tsx
{p.uuidHref || p.assortmentId ? (
  <a
    href={p.uuidHref || `https://online.moysklad.ru/app/#${p.assortmentType === 'variant' ? 'productvariant' : 'good'}/edit?id=${p.assortmentId}`}
    target="_blank"
    rel="noopener noreferrer"
    className="text-sm font-medium text-[#2a2420] line-clamp-2 leading-snug hover:text-[#b5714e] hover:underline transition-colors"
    onClick={e => e.stopPropagation()}
  >
    {p.name}
  </a>
) : (
  <span className="text-sm font-medium text-[#2a2420] line-clamp-2 leading-snug">{p.name}</span>
)}
```

- [ ] **Step 9: Build and verify**

```bash
npm run build
```

- [ ] **Step 10: Commit**

```bash
git add src/pages/DashboardPage.tsx src/components/IntervalSelector.tsx src/api/moysklad.ts
git commit -m "feat: 5-card dashboard with interval card, clickable cards, product links, interval selector"
```

---

## Chunk 4: DayPage (Today / Yesterday / Interval)

### Task 7: Create DayPage

**Files:**
- Create: `src/pages/DayPage.tsx`

- [ ] **Step 1: Create `src/pages/DayPage.tsx`**

```tsx
import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ExternalLink, ChevronUp, ChevronDown } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { Amount } from '../components/Amount'
import { Skeleton } from '../components/Skeleton'
import { listDemands, listRetailDemands, listPayments, msDate } from '../api/moysklad'
import type { DemandRow, PaymentRow } from '../api/moysklad'

type Mode = 'today' | 'yesterday' | 'interval'
type Tab = 'demands' | 'payments'
type SortField = 'date' | 'name'
type SortDir = 'asc' | 'desc'

function getDayRange(mode: Exclude<Mode, 'interval'>): { from: string; to: string } {
  const offset = mode === 'yesterday' ? -1 : 0
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const s = new Date(d); s.setHours(0, 0, 0, 0)
  const e = new Date(d); e.setHours(23, 59, 59, 999)
  return { from: msDate(s), to: msDate(e) }
}

function formatMoment(moment: string): string {
  const d = new Date(moment)
  return d.toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

function pageTitleFromMode(mode: Mode): string {
  if (mode === 'today') return 'Bugun'
  if (mode === 'yesterday') return 'Kecha'
  return 'Tanlangan davr'
}

type SortState = { field: SortField; dir: SortDir }

// Extracted to module level — must NOT be inside the component (React remounting bug)
function SortBtn({ field, current, onToggle }: {
  field: SortField
  current: SortState
  onToggle: (field: SortField) => void
}) {
  const active = current.field === field
  return (
    <button
      onClick={() => onToggle(field)}
      className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${active ? 'text-[#b5714e]' : 'text-[#7d6a5a] hover:text-[#b5714e]'}`}
    >
      {field === 'date' ? 'Sana' : 'Nomi'}
      <span className="flex flex-col -space-y-1">
        <ChevronUp size={10} className={active && current.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
        <ChevronDown size={10} className={active && current.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
      </span>
    </button>
  )
}

function toggleSort(current: SortState, field: SortField): SortState {
  if (current.field === field) return { field, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { field, dir: field === 'date' ? 'desc' : 'asc' }
}

export default function DayPage({ mode }: { mode: Mode }) {
  const navigate = useNavigate()
  const { token, currencies, interval } = useAppContext()

  const [tab, setTab] = useState<Tab>('demands')
  const [demands, setDemands] = useState<DemandRow[] | null>(null)
  const [payments, setPayments] = useState<PaymentRow[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [truncatedDemands, setTruncatedDemands] = useState(false)
  const [truncatedPayments, setTruncatedPayments] = useState(false)

  // Demand filters
  const [showUlgurji, setShowUlgurji] = useState(true)
  const [showChakana, setShowChakana] = useState(true)

  // Sort state
  const [demandsSort, setDemandsSort] = useState<{ field: SortField; dir: SortDir }>({ field: 'date', dir: 'desc' })
  const [paymentsSort, setPaymentsSort] = useState<{ field: SortField; dir: SortDir }>({ field: 'date', dir: 'desc' })

  const abortRef = useRef<AbortController | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cc = currencies.find(c => c.isDefault)?.isoCode
  const usdRate = currencies.find(c => c.isoCode === 'USD')?.rate ?? null
  const defaultCurrency = currencies.find(c => c.isDefault)
  const showUsdColumn = defaultCurrency?.isoCode === 'UZS' && usdRate !== null

  const getRange = useCallback(() => {
    if (mode === 'interval') return { from: interval.from, to: interval.to }
    return getDayRange(mode)
  }, [mode, interval])

  const loadData = useCallback(async (signal: AbortSignal) => {
    setLoading(true)
    const { from, to } = getRange()
    const [d, rd, p] = await Promise.all([
      listDemands(token, from, to, signal),
      listRetailDemands(token, from, to, signal),
      listPayments(token, from, to, signal),
    ])
    if (signal.aborted) { setLoading(false); return }  // don't leave loading=true
    const merged = [...d, ...rd]
    setDemands(merged)
    setPayments(p)
    setTruncatedDemands(d.length >= 1000 || rd.length >= 1000)  // check per-list, not merged
    setTruncatedPayments(p.length >= 1000)
    setLoading(false)
  }, [token, getRange])

  useEffect(() => {
    if (mode !== 'interval') {
      abortRef.current?.abort()
      abortRef.current = new AbortController()
      loadData(abortRef.current.signal)
      return () => { abortRef.current?.abort() }  // abort on unmount
    }
    // debounce for interval mode
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      abortRef.current?.abort()
      abortRef.current = new AbortController()
      setDemands(null)
      setPayments(null)
      loadData(abortRef.current.signal)
    }, 400)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      abortRef.current?.abort()
    }
  }, [mode, interval, loadData])

  // Sort helper — module-level toggleSort and SortBtn are used here
  function sortRows<T extends { moment: string; agent: { name: string } }>(
    rows: T[], sort: SortState
  ): T[] {
    return [...rows].sort((a, b) => {
      // Use direct string comparison for ISO-like dates (locale-independent)
      const cmp = sort.field === 'date'
        ? (a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0)
        : a.agent.name.localeCompare(b.agent.name, 'ru')
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }

  // Filtered + sorted demands
  const filteredDemands = demands
    ? sortRows(
        demands.filter(d =>
          (showUlgurji && d.type === 'demand') ||
          (showChakana && d.type === 'retaildemand')
        ),
        demandsSort
      )
    : null

  const sortedPayments = payments ? sortRows(payments, paymentsSort) : null

  // Summary totals
  const demandTotal = demands ? demands.reduce((s, d) => s + d.sum / 100, 0) : 0
  const paymentTotal = payments ? payments.reduce((s, p) => s + p.sum / 100, 0) : 0

  return (
    <div className="fabric-bg min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white/70 backdrop-blur-md border-b border-[#dfd1b8]">
        <div className="max-w-screen-xl mx-auto px-6 h-16 flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-sm text-[#7d6a5a] hover:text-[#2a2420] transition-colors"
          >
            <ArrowLeft size={16} />
            <span>Orqaga</span>
          </button>
          <span className="text-lg font-semibold text-[#2a2420]"
            style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
            {pageTitleFromMode(mode)}
          </span>
        </div>
      </header>

      <main className="max-w-screen-xl mx-auto px-6 py-7 space-y-5">
        {/* Summary bar */}
        <div className="bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] px-6 py-4 flex flex-wrap gap-6 card-shadow">
          {loading && !demands ? (
            <>
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-5 w-48" />
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-sm text-[#7d6a5a]">
                <span>{demands?.length ?? 0} ta yetkazib berish</span>
                <span className="text-[#dfd1b8]">·</span>
                <Amount value={demandTotal} currency={cc} size="base" />
              </div>
              <div className="flex items-center gap-2 text-sm text-[#7d6a5a]">
                <span>{payments?.length ?? 0} ta to'lov</span>
                <span className="text-[#dfd1b8]">·</span>
                <Amount value={paymentTotal} currency={cc} size="base" />
              </div>
            </>
          )}
        </div>

        {/* Tabs */}
        <div className="bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] card-shadow overflow-hidden">
          <div className="flex border-b border-[#f0e8dc]">
            {(['demands', 'payments'] as Tab[]).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-6 py-4 text-sm font-medium transition-colors border-b-2 -mb-px ${
                  tab === t
                    ? 'border-[#b5714e] text-[#b5714e]'
                    : 'border-transparent text-[#7d6a5a] hover:text-[#2a2420]'
                }`}
              >
                {t === 'demands' ? 'Yetkazib berishlar' : "To'lovlar"}
              </button>
            ))}
          </div>

          {/* Demands tab */}
          {tab === 'demands' && (
            <>
              {/* Filters + sort */}
              <div className="px-6 py-3 border-b border-[#f0e8dc] flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { if (showChakana) setShowUlgurji(v => !v) }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                      showUlgurji
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'border-[#dfd1b8] text-[#7d6a5a]'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${showUlgurji ? 'bg-blue-500' : 'bg-[#dfd1b8]'}`} />
                    Ulgurji
                  </button>
                  <button
                    onClick={() => { if (showUlgurji) setShowChakana(v => !v) }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                      showChakana
                        ? 'bg-orange-50 border-orange-200 text-orange-700'
                        : 'border-[#dfd1b8] text-[#7d6a5a]'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${showChakana ? 'bg-orange-500' : 'bg-[#dfd1b8]'}`} />
                    Chakana
                  </button>
                </div>
                <div className="flex items-center gap-3 ml-auto">
                  <SortBtn field="date" current={demandsSort} onToggle={f => setDemandsSort(s => toggleSort(s, f))} />
                  <SortBtn field="name" current={demandsSort} onToggle={f => setDemandsSort(s => toggleSort(s, f))} />
                </div>
              </div>

              {truncatedDemands && (
                <div className="px-6 py-2 bg-amber-50 border-b border-amber-100 text-xs text-amber-700">
                  1000 tadan ortiq yozuv mavjud — to'liq ro'yxat ko'rsatilmayapti
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#f0e8dc]">
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-4 py-3 uppercase tracking-wide w-10">#</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide w-24">Turi</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Sana</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Kontragent</th>
                      <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Summa</th>
                      {showUsdColumn && <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">USD</th>}
                      <th className="px-4 py-3 w-16" />
                    </tr>
                  </thead>
                  <tbody>
                    {loading && !demands ? (
                      Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i} className="border-b border-[#faf8f5]">
                          <td className="px-4 py-3"><Skeleton className="h-4 w-5" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-5 w-16 rounded-full" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-4 w-32" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-4 w-40" /></td>
                          <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                          {showUsdColumn && <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>}
                          <td className="px-4 py-3" />
                        </tr>
                      ))
                    ) : !filteredDemands || filteredDemands.length === 0 ? (
                      <tr><td colSpan={showUsdColumn ? 7 : 6} className="px-6 py-12 text-center text-sm text-[#bda07a]">Ma'lumot topilmadi</td></tr>
                    ) : filteredDemands.map((d, i) => (
                      <tr key={d.id} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                        <td className="px-4 py-3 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                        <td className="px-2 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            d.type === 'demand'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-orange-50 text-orange-700'
                          }`}>
                            {d.type === 'demand' ? 'Ulgurji' : 'Chakana'}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-sm text-[#7d6a5a] whitespace-nowrap">{formatMoment(d.moment)}</td>
                        <td className="px-2 py-3 text-sm text-[#2a2420] max-w-xs truncate">{d.agent.name}</td>
                        <td className="px-2 py-3 text-right whitespace-nowrap"><Amount value={d.sum / 100} currency={cc} size="sm" /></td>
                        {showUsdColumn && (
                          <td className="px-2 py-3 text-right whitespace-nowrap text-sm text-[#7d6a5a] font-mono">
                            {usdRate ? `$${((d.sum / 100) / usdRate).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '—'}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          {d.meta.uuidHref && (
                            <a
                              href={d.meta.uuidHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#dfd1b8] text-xs text-[#7d6a5a] hover:border-[#b5714e] hover:text-[#b5714e] transition-all whitespace-nowrap"
                            >
                              <ExternalLink size={11} />
                              Ko'rish
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Payments tab */}
          {tab === 'payments' && (
            <>
              <div className="px-6 py-3 border-b border-[#f0e8dc] flex items-center justify-end gap-3">
                <SortBtn field="date" current={paymentsSort} onToggle={f => setPaymentsSort(s => toggleSort(s, f))} />
                <SortBtn field="name" current={paymentsSort} onToggle={f => setPaymentsSort(s => toggleSort(s, f))} />
              </div>

              {truncatedPayments && (
                <div className="px-6 py-2 bg-amber-50 border-b border-amber-100 text-xs text-amber-700">
                  1000 tadan ortiq yozuv mavjud — to'liq ro'yxat ko'rsatilmayapti
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#f0e8dc]">
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-4 py-3 uppercase tracking-wide w-10">#</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Sana</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Kontragent</th>
                      <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Summa</th>
                      <th className="px-4 py-3 w-16" />
                    </tr>
                  </thead>
                  <tbody>
                    {loading && !payments ? (
                      Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i} className="border-b border-[#faf8f5]">
                          <td className="px-4 py-3"><Skeleton className="h-4 w-5" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-4 w-32" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-4 w-40" /></td>
                          <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                          <td className="px-4 py-3" />
                        </tr>
                      ))
                    ) : !sortedPayments || sortedPayments.length === 0 ? (
                      <tr><td colSpan={5} className="px-6 py-12 text-center text-sm text-[#bda07a]">Ma'lumot topilmadi</td></tr>
                    ) : sortedPayments.map((p, i) => (
                      <tr key={p.id} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                        <td className="px-4 py-3 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                        <td className="px-2 py-3 text-sm text-[#7d6a5a] whitespace-nowrap">{formatMoment(p.moment)}</td>
                        <td className="px-2 py-3 text-sm text-[#2a2420] max-w-xs truncate">{p.agent.name}</td>
                        <td className="px-2 py-3 text-right whitespace-nowrap"><Amount value={p.sum / 100} currency={cc} size="sm" /></td>
                        <td className="px-4 py-3">
                          {p.meta.uuidHref && (
                            <a
                              href={p.meta.uuidHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#dfd1b8] text-xs text-[#7d6a5a] hover:border-[#b5714e] hover:text-[#b5714e] transition-all whitespace-nowrap"
                            >
                              <ExternalLink size={11} />
                              Ko'rish
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
```

- [ ] **Step 2: Build to verify**

```bash
npm run build
```

Fix any TypeScript errors.

- [ ] **Step 3: Commit**

```bash
git add src/pages/DayPage.tsx
git commit -m "feat: add DayPage for today/yesterday/interval demands and payments"
```

---

## Chunk 5: CounterpartyPage

### Task 8: Create CounterpartyPage

**Files:**
- Create: `src/pages/CounterpartyPage.tsx`

- [ ] **Step 1: Create `src/pages/CounterpartyPage.tsx`**

```tsx
import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, ChevronUp, ChevronDown } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { Skeleton } from '../components/Skeleton'
import { Amount } from '../components/Amount'
import { getDebtAndCredit } from '../api/moysklad'
import type { CounterpartyRow } from '../api/moysklad'

type TabKey = 'debtors' | 'creditors'
type SortField = 'name' | 'balance'
type SortDir = 'asc' | 'desc'
type CPSortState = { field: SortField; dir: SortDir }

// Module-level — must NOT be inside the component (React remounting bug)
function CPSortBtn({ field, current, onToggle }: {
  field: SortField
  current: CPSortState
  onToggle: (field: SortField) => void
}) {
  const active = current.field === field
  return (
    <button
      onClick={() => onToggle(field)}
      className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${active ? 'text-[#b5714e]' : 'text-[#7d6a5a] hover:text-[#b5714e]'}`}
    >
      {field === 'name' ? 'Nomi' : 'Balans'}
      <span className="flex flex-col -space-y-1">
        <ChevronUp size={10} className={active && current.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
        <ChevronDown size={10} className={active && current.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
      </span>
    </button>
  )
}

function cpToggleSort(current: CPSortState, field: SortField): CPSortState {
  return {
    field,
    dir: current.field === field ? (current.dir === 'asc' ? 'desc' : 'asc') : (field === 'balance' ? 'desc' : 'asc')
  }
}

export default function CounterpartyPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { token, currencies } = useAppContext()

  // Lazy initializer so it reads searchParams once at mount, not on every render
  const [tab, setTab] = useState<TabKey>(() =>
    searchParams.get('tab') === 'creditors' ? 'creditors' : 'debtors'
  )
  const [rows, setRows] = useState<CounterpartyRow[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [debtorsSort, setDebtorsSort] = useState<CPSortState>({ field: 'balance', dir: 'desc' })
  const [creditorsSort, setCreditorsSort] = useState<CPSortState>({ field: 'balance', dir: 'desc' })

  const cc = currencies.find(c => c.isDefault)?.isoCode

  useEffect(() => {
    setLoading(true)
    getDebtAndCredit(token)
      .then(r => { setRows(r.rows); setLoading(false) })
      .catch(e => { setError(e instanceof Error ? e.message : 'Xato'); setLoading(false) })
  }, [token])

  const debtors = rows?.filter(r => r.balance > 0) ?? []
  const creditors = rows?.filter(r => r.balance < 0) ?? []

  function sortRows(list: CounterpartyRow[], sort: CPSortState) {
    return [...list].sort((a, b) => {
      const cmp = sort.field === 'name'
        ? a.name.localeCompare(b.name, 'ru')
        : Math.abs(a.balance) - Math.abs(b.balance)
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }

  const currentSort = tab === 'debtors' ? debtorsSort : creditorsSort
  const currentToggle = (f: SortField) => {
    if (tab === 'debtors') setDebtorsSort(s => cpToggleSort(s, f))
    else setCreditorsSort(s => cpToggleSort(s, f))
  }
  const currentList = tab === 'debtors' ? debtors : creditors
  const sortedList = sortRows(currentList, currentSort)
  const totalBalance = currentList.reduce((s, r) => s + Math.abs(r.balance) / 100, 0)

  function getLink(row: CounterpartyRow): string | null {
    if (row.uuidHref) return row.uuidHref
    if (row.id) return `https://online.moysklad.ru/app/#company/edit?id=${row.id}`
    return null
  }

  return (
    <div className="fabric-bg min-h-screen">
      <header className="sticky top-0 z-20 bg-white/70 backdrop-blur-md border-b border-[#dfd1b8]">
        <div className="max-w-screen-xl mx-auto px-6 h-16 flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-sm text-[#7d6a5a] hover:text-[#2a2420] transition-colors"
          >
            <ArrowLeft size={16} />
            <span>Orqaga</span>
          </button>
          <span className="text-lg font-semibold text-[#2a2420]"
            style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
            Kontragentlar
          </span>
        </div>
      </header>

      <main className="max-w-screen-xl mx-auto px-6 py-7">
        <div className="bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] card-shadow overflow-hidden">
          {/* Tabs */}
          <div className="flex border-b border-[#f0e8dc]">
            {(['debtors', 'creditors'] as TabKey[]).map(t => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-6 py-4 text-sm font-medium transition-colors border-b-2 -mb-px ${
                  tab === t
                    ? 'border-[#b5714e] text-[#b5714e]'
                    : 'border-transparent text-[#7d6a5a] hover:text-[#2a2420]'
                }`}
              >
                {t === 'debtors' ? 'Qarzdorlar' : 'Kreditorlar'}
                {rows && (
                  <span className="ml-2 text-xs bg-[#f0e8dc] text-[#7d6a5a] px-1.5 py-0.5 rounded-full">
                    {t === 'debtors' ? debtors.length : creditors.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Summary */}
          <div className="px-6 py-4 border-b border-[#f0e8dc] flex items-center justify-between">
            <span className="text-sm text-[#7d6a5a]">
              {loading ? <Skeleton className="h-4 w-32" /> : `${sortedList.length} ta kontragent`}
            </span>
            <div className="flex items-center gap-4">
              <CPSortBtn field="name" current={currentSort} onToggle={currentToggle} />
              <CPSortBtn field="balance" current={currentSort} onToggle={currentToggle} />
              {!loading && <span className="text-sm text-[#7d6a5a]">Jami: <Amount value={totalBalance} currency={cc} size="sm" /></span>}
            </div>
          </div>

          {error ? (
            <div className="px-6 py-12 text-center text-sm text-red-500">{error}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#f0e8dc]">
                    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-4 py-3 uppercase tracking-wide w-10">#</th>
                    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Nomi</th>
                    <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Balans</th>
                    <th className="px-4 py-3 w-16" />
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i} className="border-b border-[#faf8f5]">
                        <td className="px-4 py-3"><Skeleton className="h-4 w-5" /></td>
                        <td className="px-2 py-3"><Skeleton className="h-4 w-48" /></td>
                        <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                        <td className="px-4 py-3" />
                      </tr>
                    ))
                  ) : sortedList.length === 0 ? (
                    <tr><td colSpan={4} className="px-6 py-12 text-center text-sm text-[#bda07a]">Ma'lumot topilmadi</td></tr>
                  ) : sortedList.map((r, i) => {
                    const link = getLink(r)
                    const isDebtor = r.balance > 0
                    return (
                      <tr key={r.id} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                        <td className="px-4 py-3 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                        <td className="px-2 py-3 text-sm text-[#2a2420]">{r.name}</td>
                        {/* Use signed value: Amount shows red for negative (creditors).
                            For debtors (positive balance = they owe us), we negate to force red. */}
                        <td className="px-2 py-3 text-right whitespace-nowrap">
                          <span className={`font-mono text-sm font-semibold ${isDebtor ? 'text-red-600' : 'text-green-700'}`}>
                            {(Math.abs(r.balance) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            {cc && <span className="font-normal text-[0.75em] ml-1 opacity-75">{cc}</span>}
                          </span>
                        </td>
                        <td className="px-4 py-3">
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
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
```

- [ ] **Step 2: Build to verify**

```bash
npm run build
```

Fix any TypeScript errors.

- [ ] **Step 3: Final build + commit**

```bash
git add src/pages/CounterpartyPage.tsx
git commit -m "feat: add CounterpartyPage with debtors/creditors tabs, sort, and Ko'rish links"
```

---

## Chunk 6: Final Integration Check

### Task 9: Smoke test and push

- [ ] **Step 1: Full build**

```bash
npm run build
```

Expected: 0 errors, 0 warnings (or only known pre-existing warnings).

- [ ] **Step 2: Dev server smoke test**

```bash
npm run dev
```

Manually verify:
- Dashboard loads with 5 cards
- Clicking each card navigates to the correct route
- Back button returns to dashboard
- Interval selector changes the "Tanlangan davr" card stats (with debounce)
- Today/Yesterday pages show demands + payments in two tabs
- Ulgurji/Chakana toggles work (at least one stays selected)
- Sort by date and name works on all tables
- Ko'rish buttons exist and link to MoySklad
- USD column appears on demands if default currency is UZS
- Counterparty page opens on correct tab from dashboard cards
- Product names in dashboard are clickable

- [ ] **Step 3: Commit any final fixes**

```bash
git add -A
git commit -m "fix: final integration fixes"
```

- [ ] **Step 4: Push to origin**

```bash
git push origin main
```
