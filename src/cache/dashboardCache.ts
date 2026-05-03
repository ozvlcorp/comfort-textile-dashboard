import type { DayStats, DebtRow, CreditRow, ProductRow, MoneyReport, DemandRow, PaymentRow, StockSummary } from '../api/moysklad'

export interface DayRows {
  demands: DemandRow[]
  payments: PaymentRow[]
}

export interface DashboardCacheData {
  orgName: string
  today: DayStats | null
  todayRows: DayRows | null
  yesterday: DayStats | null
  yesterdayRows: DayRows | null
  intervalStats: DayStats | null
  intervalRows: DayRows | null
  intervalKey: string           // `${from}__${to}` — compare to detect stale interval
  debtors: DebtRow | null
  creditors: CreditRow | null
  products: ProductRow[] | null
  productsIntervalKey: string
  money: MoneyReport | null
  stock: StockSummary | null
}

let cache: DashboardCacheData | null = null

export function getCache(): DashboardCacheData | null { return cache }

export function setCache(data: DashboardCacheData): void { cache = data }

export function patchCache(patch: Partial<DashboardCacheData>): void {
  if (cache) cache = { ...cache, ...patch }
}

export function clearCache(): void { cache = null }
