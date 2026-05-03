import { createContext, useContext } from 'react'
import type { CurrencyRate, DateRange } from '../api/moysklad'
import { msDate } from '../api/moysklad'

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

export function defaultInterval(): DateRange {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 6)
  from.setHours(0, 0, 0, 0)
  to.setHours(23, 59, 59, 999)
  return { from: msDate(from), to: msDate(to) }
}
