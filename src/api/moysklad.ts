// Requests go to /api/moysklad/* — proxied by Vite (dev) or nginx (prod)
const BASE = '/api/moysklad'

export function msDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function dayBounds(offset = 0) {
  const s = new Date(); s.setDate(s.getDate() + offset); s.setHours(0, 0, 0, 0)
  const e = new Date(); e.setDate(e.getDate() + offset); e.setHours(23, 59, 59, 999)
  return { start: s, end: e }
}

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
      if (r.status === 401) {
        window.dispatchEvent(new CustomEvent('ms:session-expired'))
        throw new Error('SESSION_EXPIRED')
      }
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

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function authenticate(login: string, password: string): Promise<string> {
  const r = await fetch(`${BASE}/security/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${login}:${password}`)}` }
  })
  if (!r.ok) {
    const text = await r.text().catch(() => '')
    throw new Error(`${r.status}: ${text.slice(0, 200)}`)
  }
  const data = await r.json()
  if (!data.access_token) throw new Error('Token not returned')
  return data.access_token as string
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface DayStats {
  count: number         // demand + retail combined
  demandCount: number   // отгрузка (wholesale shipments)
  retailCount: number   // розница (POS retail sales)
  orderSum: number      // combined total
  demandSum: number     // отгрузка total
  retailSum: number     // розница total
  paymentSum: number
}

/** Дебиторка: customers who owe us */
export interface DebtRow {
  count: number
  sum: number
}

/** Кредиторка: suppliers we owe */
export interface CreditRow {
  count: number
  sum: number
}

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

/** Per-row demand/retaildemand for DayPage */
export interface DemandRow {
  id: string
  moment: string
  sum: number             // kopecks in document's own currency
  rate: number            // exchange rate: sum * rate = base-currency kopecks
  agent: { name: string }
  meta: { uuidHref: string | null }
  type: 'demand' | 'retaildemand'
}

/** Per-row paymentin/cashin for DayPage */
export interface PaymentRow {
  id: string
  moment: string
  sum: number             // kopecks in document's own currency
  rate: number            // exchange rate: sum * rate = base-currency kopecks
  agent: { name: string }
  meta: { uuidHref: string | null }
  type: 'paymentin' | 'cashin'
}

/** Per-row counterparty for CounterpartyPage */
export interface CounterpartyRow {
  id: string
  name: string
  balance: number         // kopecks; negative = debtor (owes us), positive = creditor (we owe them)
  uuidHref: string | null
  telegramChatId: string | null  // "Telegram ID" custom attribute value
  phone: string | null
}

export interface StockRow {
  name: string
  code: string | null
  uom: string | null      // unit of measure name
  uuidHref: string | null // direct MoySklad link
  quantity: number
  price: number      // kopecks per unit (average cost / себестоимость)
  salePrice: number  // kopecks per unit (Цена продажи)
  sum: number        // kopecks total = quantity * price
}

export interface StockSummary {
  productCount: number
  totalQuantity: number
  totalValue: number    // base-currency rubles
  rows: StockRow[]
}

export interface AccountRow {
  name: string
  balance: number
}

export interface CurrencyRate {
  isoCode: string
  symbol: string
  name: string
  /** Base-currency units per 1 unit of this currency (rate / multiplicity) */
  rate: number
  isDefault: boolean
}

export interface DateRange {
  from: string   // "YYYY-MM-DD HH:MM:SS"
  to: string     // "YYYY-MM-DD HH:MM:SS"
}

// ─── Fetchers ─────────────────────────────────────────────────────────────────

/** Today / yesterday stats — demand (отгрузка) + retaildemand (розница) */
export async function getDayStats(token: string, offset = 0): Promise<DayStats> {
  const { start, end } = dayBounds(offset)
  const dateFilter = `moment>=${msDate(start)};moment<=${msDate(end)};applicable=true`
  const limit = 1000
  const init = { headers: { Authorization: `Bearer ${token}` } }

  type DocRow = { sum: number; rate?: { value?: number } }

  const [demands, retail, payments, cashin] = await Promise.all([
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
    paginateAll<DocRow>(
      off => `${BASE}/entity/cashin?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
  ])

  const toBase = (r: DocRow) => Math.round((r.sum || 0) * (r.rate?.value ?? 1))
  const kp = (rows: DocRow[]) => rows.reduce((s, r) => s + toBase(r), 0)
  const dK = kp(demands), rK = kp(retail), pK = kp(payments), cK = kp(cashin)
  return {
    count:       demands.length + retail.length,
    demandCount: demands.length,
    retailCount: retail.length,
    orderSum:    (dK + rK) / 100,
    demandSum:   dK / 100,
    retailSum:   rK / 100,
    paymentSum:  (pK + cK) / 100,
  }
}

/** MoySklad attribute ID for the "Telegram ID" custom field on counterparties */
const TELEGRAM_ATTR_ID = '8666aeb7-192b-11f1-0a80-00f20005e1af'

/**
 * Uses /report/counterparty — authoritative running balance per counterparty.
 * Negative balance = they owe us (дебитор / receivable / Qarzdor).
 * Positive balance = we owe them (кредитор / payable / Kreditor).
 *
 * /report/counterparty does NOT include custom attributes even with expand=counterparty.
 * We batch-fetch the entity objects separately to get the Telegram attribute.
 */
export async function getDebtAndCredit(token: string): Promise<{
  debtors: DebtRow
  creditors: CreditRow
  rows: CounterpartyRow[]
}> {
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` } }

  type RawRow = {
    counterparty: {
      id: string; name: string
      meta: { uuidHref?: string; href: string }
    }
    balance: number
  }

  let rawRows: RawRow[] = []
  try {
    rawRows = await paginateAll<RawRow>(
      offset => `${BASE}/report/counterparty?limit=${limit}&offset=${offset}`,
      init, limit
    )
  } catch { rawRows = [] }

  // Collect counterparties with non-zero balance
  const active = rawRows.filter(r => (r.balance || 0) !== 0)

  // Batch-fetch entity objects to get custom attributes + phone (not returned by report endpoint)
  const tgMap    = new Map<string, string>() // id → telegramChatId
  const phoneMap = new Map<string, string>() // id → phone
  const ids = active.map(r => r.counterparty.id).filter(Boolean)
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100)
    const filter = batch.map(id => `id=${id}`).join(';')
    const url = `${BASE}/entity/counterparty?filter=${encodeURIComponent(filter)}&limit=${batch.length}`
    const r = await msFetch(url, init)
    if (!r.ok) continue
    const data: { rows: Array<{ id: string; phone?: string; attributes?: Array<{ id: string; value?: unknown }> }> } = await r.json()
    for (const cp of data.rows) {
      const attr = cp.attributes?.find(a => a.id === TELEGRAM_ATTR_ID)
      if (attr?.value) tgMap.set(cp.id, String(attr.value))
      if (cp.phone) phoneMap.set(cp.id, cp.phone)
    }
  }

  let debtorCount = 0, debtorSum = 0
  let creditorCount = 0, creditorSum = 0
  const rows: CounterpartyRow[] = []

  for (const r of rawRows) {
    const bal = r.balance || 0
    // Negative = they owe us (debtor/Qarzdor), Positive = we owe them (creditor/Kreditor)
    if (bal < 0) { debtorCount++;  debtorSum   += Math.abs(bal) }
    else if (bal > 0) { creditorCount++; creditorSum += bal }
    if (bal !== 0) {
      rows.push({
        id: r.counterparty.id,
        name: r.counterparty.name,
        balance: bal,
        uuidHref: r.counterparty.meta?.uuidHref ?? null,
        telegramChatId: tgMap.get(r.counterparty.id) ?? null,
        phone: phoneMap.get(r.counterparty.id) ?? null,
      })
    }
  }

  return {
    debtors:   { count: debtorCount,   sum: debtorSum   / 100 },
    creditors: { count: creditorCount, sum: creditorSum / 100 },
    rows,
  }
}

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

export interface MoneyReport {
  total: number          // sum across all accounts
  accounts: AccountRow[] // per-account breakdown
}

export async function getMoneyReport(token: string): Promise<MoneyReport> {
  const data = await get<{
    rows: Array<{
      organization?: { name: string }
      account?: { name: string }
      balance: number
    }>
  }>('/report/money/byaccount', {}, token)
    .catch(() => ({ rows: [] }))

  const accounts = data.rows
    .map(r => ({
      // account.name for bank/cash accounts; fall back to org name for unnamed default cash
      name: r.account?.name || r.organization?.name || 'Kassa',
      balance: r.balance / 100,
    }))
    .filter(r => r.balance !== 0)

  const total = accounts.reduce((s, a) => s + a.balance, 0)
  return { total, accounts }
}

export async function getCurrencies(token: string): Promise<CurrencyRate[]> {
  const data = await get<{
    rows: Array<{
      isoCode: string; symbol: string; name: string
      // MoySklad uses "default" (not "isDefault") for the accounting currency flag
      default: boolean; rate: number; multiplicity: number
    }>
  }>('/entity/currency', { limit: '50' }, token)
  return data.rows.map(c => ({
    isoCode: c.isoCode,
    symbol: c.symbol,
    name: c.name,
    rate: (c.rate || 1) / (c.multiplicity || 1),
    isDefault: c.default ?? false,
  }))
}

export async function getContextEmployee(token: string) {
  return get<{ name: string }>(
    '/context/employee', {}, token
  ).catch(() => ({ name: '' }))
}

export async function getOrganizationName(token: string) {
  const data = await get<{ rows: Array<{ name: string }> }>(
    '/entity/organization', { limit: '1' }, token
  ).catch(() => ({ rows: [] }))
  return data.rows[0]?.name || ''
}

/** Row shape that includes agent meta-ref (before potential expand resolution) */
type RawAgentRow = {
  agent?: { meta?: { href?: string; type?: string }; name?: string }
}

/**
 * When expand=agent doesn't work (nginx strips it or MoySklad ignores it),
 * the agent field is a bare meta-reference with no name.
 * This helper batch-fetches missing counterparty names by ID extracted from the meta href.
 */
async function resolveAgentNames(rows: RawAgentRow[], token: string): Promise<void> {
  const missing = rows.filter(
    r => !r.agent?.name && r.agent?.meta?.type === 'counterparty' && r.agent?.meta?.href
  )
  if (missing.length === 0) return

  const idToRows = new Map<string, RawAgentRow[]>()
  for (const row of missing) {
    const id = row.agent!.meta!.href!.split('/').pop()
    if (!id) continue
    const list = idToRows.get(id) ?? []
    list.push(row)
    idToRows.set(id, list)
  }

  const ids = [...idToRows.keys()]
  const init = { headers: { Authorization: `Bearer ${token}` } }
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100)
    const filter = batch.map(id => `id=${id}`).join(';')
    const url = `${BASE}/entity/counterparty?filter=${encodeURIComponent(filter)}&limit=${batch.length}`
    const r = await msFetch(url, init)
    if (!r.ok) continue
    const data: { rows: Array<{ id: string; name: string }> } = await r.json()
    for (const cp of data.rows) {
      for (const row of (idToRows.get(cp.id) ?? [])) {
        if (row.agent) row.agent.name = cp.name
      }
    }
  }
}

async function fetchDemandRows(
  entity: 'demand' | 'retaildemand',
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<DemandRow[]> {
  const filter = `moment>=${from};moment<=${to};applicable=true`
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<RawAgentRow & {
    id: string; moment: string; sum: number; rate?: { value?: number }; meta: { uuidHref?: string }
  }>(
    offset => `${BASE}/entity/${entity}?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  await resolveAgentNames(rows, token)
  return rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    rate: row.rate?.value ?? 1,
    agent: { name: row.agent?.name || (entity === 'retaildemand' ? 'Chakana mijoz' : '—') },
    meta: { uuidHref: row.meta?.uuidHref ?? null },
    type: entity,
  }))
}

/** Fetch individual demand rows with agent name, for DayPage */
export async function listDemands(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<DemandRow[]> {
  return fetchDemandRows('demand', token, from, to, signal)
}

/** Fetch individual retaildemand rows with agent name, for DayPage */
export async function listRetailDemands(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<DemandRow[]> {
  return fetchDemandRows('retaildemand', token, from, to, signal)
}

/** Fetch individual paymentin rows with agent name, for DayPage */
export async function listPayments(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<PaymentRow[]> {
  const filter = `moment>=${from};moment<=${to};applicable=true`
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<RawAgentRow & {
    id: string; moment: string; sum: number; rate?: { value?: number }; meta: { uuidHref?: string }
  }>(
    offset => `${BASE}/entity/paymentin?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  await resolveAgentNames(rows, token)
  return rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    rate: row.rate?.value ?? 1,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref ?? null },
    type: 'paymentin' as const,
  }))
}

/** Fetch individual cashin rows with agent name, for DayPage */
export async function listCashIn(
  token: string, from: string, to: string, signal?: AbortSignal
): Promise<PaymentRow[]> {
  const filter = `moment>=${from};moment<=${to};applicable=true`
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` }, signal }
  const rows = await paginateAll<RawAgentRow & {
    id: string; moment: string; sum: number; rate?: { value?: number }; meta: { uuidHref?: string }
  }>(
    offset => `${BASE}/entity/cashin?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${offset}`,
    init, limit
  )
  await resolveAgentNames(rows, token)
  return rows.map(row => ({
    id: row.id,
    moment: row.moment,
    sum: row.sum,
    rate: row.rate?.value ?? 1,
    agent: { name: row.agent?.name || '—' },
    meta: { uuidHref: row.meta?.uuidHref ?? null },
    type: 'cashin' as const,
  }))
}

/** Stats for an arbitrary date range (for the Tanlangan davr card and interval page) */
export async function getDayStatsForRange(token: string, from: string, to: string): Promise<DayStats> {
  const dateFilter = `moment>=${from};moment<=${to};applicable=true`
  const limit = 1000
  const init = { headers: { Authorization: `Bearer ${token}` } }

  type DocRow = { sum: number; rate?: { value?: number } }

  const [demands, retail, payments, cashin] = await Promise.all([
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
    paginateAll<DocRow>(
      off => `${BASE}/entity/cashin?filter=${encodeURIComponent(dateFilter)}&limit=${limit}&offset=${off}`,
      init, limit
    ).catch(() => [] as DocRow[]),
  ])

  const toBase = (r: DocRow) => Math.round((r.sum || 0) * (r.rate?.value ?? 1))
  const kp = (rows: DocRow[]) => rows.reduce((s, r) => s + toBase(r), 0)
  const dK = kp(demands), rK = kp(retail), pK = kp(payments), cK = kp(cashin)
  return {
    count:       demands.length + retail.length,
    demandCount: demands.length,
    retailCount: retail.length,
    orderSum:    (dK + rK) / 100,
    demandSum:   dK / 100,
    retailSum:   rK / 100,
    paymentSum:  (pK + cK) / 100,
  }
}

/** Returns today/yesterday bounds as msDate strings */
export function dayRange(offset = 0): { from: string; to: string } {
  const { start, end } = dayBounds(offset)
  return { from: msDate(start), to: msDate(end) }
}

export interface DayFull {
  stats: DayStats
  demands: DemandRow[]
  payments: PaymentRow[]
  /** Non-null when today's date falls within [from, to] */
  todayStats: DayStats | null
  /** Non-null when yesterday's date falls within [from, to] */
  yesterdayStats: DayStats | null
  /** Non-null when today's date falls within [from, to] */
  todayRows: { demands: DemandRow[]; payments: PaymentRow[] } | null
  /** Non-null when yesterday's date falls within [from, to] */
  yesterdayRows: { demands: DemandRow[]; payments: PaymentRow[] } | null
}

/**
 * Fetches demands, retaildemand, paymentin and cashin with expand=agent,
 * derives DayStats from the rows, and returns both.
 * DashboardPage uses this so the rows can be cached for DayPage to reuse.
 */
export async function getDayFull(token: string, from: string, to: string): Promise<DayFull> {
  const filter = `moment>=${from};moment<=${to};applicable=true`
  const limit = 1000
  const init = { headers: { Authorization: `Bearer ${token}` } }
  type FRow = RawAgentRow & {
    id: string; moment: string; sum: number
    rate?: { value?: number }
    meta: { uuidHref?: string }
  }

  const [demands, retail, pmts, cis] = await Promise.all([
    paginateAll<FRow>(off => `${BASE}/entity/demand?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${off}`, init, limit).catch(() => [] as FRow[]),
    paginateAll<FRow>(off => `${BASE}/entity/retaildemand?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${off}`, init, limit).catch(() => [] as FRow[]),
    paginateAll<FRow>(off => `${BASE}/entity/paymentin?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${off}`, init, limit).catch(() => [] as FRow[]),
    paginateAll<FRow>(off => `${BASE}/entity/cashin?filter=${encodeURIComponent(filter)}&limit=${limit}&expand=agent&offset=${off}`, init, limit).catch(() => [] as FRow[]),
  ])

  // Resolve any missing agent names in parallel (fallback when expand=agent is ignored)
  await Promise.all([
    resolveAgentNames(demands, token),
    resolveAgentNames(retail, token),
    resolveAgentNames(pmts, token),
    resolveAgentNames(cis, token),
  ])

  const toBase = (r: FRow) => Math.round((r.sum || 0) * (r.rate?.value ?? 1))

  const toDR = (rows: FRow[], type: 'demand' | 'retaildemand'): DemandRow[] =>
    rows.map(r => ({ id: r.id, moment: r.moment, sum: r.sum, rate: r.rate?.value ?? 1, agent: { name: r.agent?.name || (type === 'retaildemand' ? 'Chakana mijoz' : '—') }, type, meta: { uuidHref: r.meta?.uuidHref ?? null } }))

  const toPR = (rows: FRow[], type: 'paymentin' | 'cashin'): PaymentRow[] =>
    rows.map(r => ({ id: r.id, moment: r.moment, sum: r.sum, rate: r.rate?.value ?? 1, agent: { name: r.agent?.name || '—' }, meta: { uuidHref: r.meta?.uuidHref ?? null }, type }))

  // Check if today/yesterday fall within the requested [from, to] range
  const todayStr = msDate(dayBounds(0).start).slice(0, 10)
  const yestStr  = msDate(dayBounds(-1).start).slice(0, 10)
  const inRange  = (d: string) => from.slice(0, 10) <= d && d <= to.slice(0, 10)

  const kp = (rows: FRow[]) => rows.reduce((s, r) => s + toBase(r), 0)

  const subStats = (ds: FRow[], rs: FRow[], ps: FRow[], cs: FRow[]): DayStats => {
    const dK = kp(ds), rK = kp(rs), pK = kp(ps), cK = kp(cs)
    return {
      count:       ds.length + rs.length,
      demandCount: ds.length,
      retailCount: rs.length,
      orderSum:    (dK + rK) / 100,
      demandSum:   dK / 100,
      retailSum:   rK / 100,
      paymentSum:  (pK + cK) / 100,
    }
  }

  const filterDay = (rows: FRow[], d: string) => rows.filter(r => r.moment.slice(0, 10) === d)

  let todayStats:     DayStats | null = null
  let todayRows:      { demands: DemandRow[]; payments: PaymentRow[] } | null = null
  let yesterdayStats: DayStats | null = null
  let yesterdayRows:  { demands: DemandRow[]; payments: PaymentRow[] } | null = null

  if (inRange(todayStr)) {
    const td = filterDay(demands, todayStr); const tr = filterDay(retail, todayStr)
    const tp = filterDay(pmts, todayStr);    const tc = filterDay(cis, todayStr)
    todayStats = subStats(td, tr, tp, tc)
    todayRows  = {
      demands:  [...toDR(td, 'demand'), ...toDR(tr, 'retaildemand')],
      payments: [...toPR(tp, 'paymentin'), ...toPR(tc, 'cashin')]
        .sort((a, b) => (a.moment < b.moment ? 1 : -1)),
    }
  }

  if (inRange(yestStr)) {
    const yd = filterDay(demands, yestStr); const yr = filterDay(retail, yestStr)
    const yp = filterDay(pmts, yestStr);    const yc = filterDay(cis, yestStr)
    yesterdayStats = subStats(yd, yr, yp, yc)
    yesterdayRows  = {
      demands:  [...toDR(yd, 'demand'), ...toDR(yr, 'retaildemand')],
      payments: [...toPR(yp, 'paymentin'), ...toPR(yc, 'cashin')]
        .sort((a, b) => (a.moment < b.moment ? 1 : -1)),
    }
  }

  const dK = kp(demands), rK = kp(retail), pK = kp(pmts), cK = kp(cis)
  return {
    stats: {
      count:       demands.length + retail.length,
      demandCount: demands.length,
      retailCount: retail.length,
      orderSum:    (dK + rK) / 100,
      demandSum:   dK / 100,
      retailSum:   rK / 100,
      paymentSum:  (pK + cK) / 100,
    },
    demands: [...toDR(demands, 'demand'), ...toDR(retail, 'retaildemand')],
    payments: [...toPR(pmts, 'paymentin'), ...toPR(cis, 'cashin')]
      .sort((a, b) => (a.moment < b.moment ? 1 : a.moment > b.moment ? -1 : 0)),
    todayStats, todayRows, yesterdayStats, yesterdayRows,
  }
}

export async function getStockSummary(token: string): Promise<StockSummary> {
  // /report/stock/all returns salePrice directly — no expand needed, use max limit
  const limit = 1000
  const init: RequestInit = { headers: { Authorization: `Bearer ${token}` } }

  type RawStock = {
    meta?: { uuidHref?: string }
    name: string
    code?: string
    uom?: { name?: string }
    stock: number      // physical balance
    quantity: number   // available = stock − reserve
    price: number      // kopecks per unit (average cost)
    salePrice?: number // kopecks per unit (selling price)
  }

  const rows = await paginateAll<RawStock>(
    off => `${BASE}/report/stock/all?limit=${limit}&offset=${off}`,
    init, limit
  ).catch(() => [] as RawStock[])

  // Don't filter client-side — the API already excludes zero-stock items by default.
  // Any additional client-side filter causes mismatches with MoySklad's UI.
  const inStock = rows
  return {
    productCount:  inStock.length,
    totalQuantity: inStock.reduce((s, r) => s + r.quantity, 0),
    totalValue:    inStock.reduce((s, r) => s + r.quantity * (r.price ?? 0), 0) / 100,
    rows: inStock.map(r => ({
      name:      r.name,
      code:      r.code ?? null,
      uom:       r.uom?.name ?? null,
      uuidHref:  r.meta?.uuidHref ?? null,
      quantity:  r.quantity,
      price:     r.price ?? 0,
      salePrice: r.salePrice ?? 0,
      sum:       r.quantity * (r.price ?? 0),
    })),
  }
}
