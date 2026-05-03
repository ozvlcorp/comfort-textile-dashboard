import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ExternalLink, ChevronUp, ChevronDown, Send, Check, X } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { Amount } from '../components/Amount'
import { Skeleton } from '../components/Skeleton'
import { listDemands, listRetailDemands, listPayments, listCashIn, msDate } from '../api/moysklad'
import type { DemandRow, PaymentRow } from '../api/moysklad'
import { getCache } from '../cache/dashboardCache'

type Mode = 'today' | 'yesterday' | 'interval'
type Tab = 'demands' | 'payments'
type SortField = 'date' | 'name' | 'sum'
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

function toggleSort(current: SortState, field: SortField): SortState {
  if (current.field === field) return { field, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { field, dir: field === 'date' ? 'desc' : 'asc' }
}

function sortRows<T extends { moment: string; agent: { name: string }; sum: number; rate: number }>(
  rows: T[], sort: SortState
): T[] {
  return [...rows].sort((a, b) => {
    const cmp =
      sort.field === 'date' ? (a.moment < b.moment ? -1 : a.moment > b.moment ? 1 : 0) :
      sort.field === 'sum'  ? (a.sum * a.rate) - (b.sum * b.rate) :
                              a.agent.name.localeCompare(b.agent.name, 'ru')
    return sort.dir === 'asc' ? cmp : -cmp
  })
}

export default function DayPage({ mode }: { mode: Mode }) {
  const navigate = useNavigate()
  const { token, currencies, interval } = useAppContext()
  const botApiKey = import.meta.env.VITE_BOT_API_KEY as string | undefined

  const [tab, setTab] = useState<Tab>('demands')
  const [demands, setDemands] = useState<DemandRow[] | null>(null)
  const [payments, setPayments] = useState<PaymentRow[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [sendingDemand, setSendingDemand] = useState<string | null>(null)
  const [demandSendResult, setDemandSendResult] = useState<Record<string, 'success' | 'no-telegram' | 'error'>>({})

  // Demand type filter: 'all' | 'ulgurji' | 'chakana'
  const [typeFilter, setTypeFilter] = useState<'all' | 'ulgurji' | 'chakana'>('all')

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
    try {
      const { from, to } = getRange()
      const [d, rd, p, ci] = await Promise.all([
        listDemands(token, from, to, signal),
        listRetailDemands(token, from, to, signal),
        listPayments(token, from, to, signal),
        listCashIn(token, from, to, signal),
      ])
      if (signal.aborted) { setLoading(false); return }  // don't leave loading=true
      const merged = [...d, ...rd]
      setDemands(merged)
      setPayments([...p, ...ci].sort((a, b) => (a.moment < b.moment ? 1 : a.moment > b.moment ? -1 : 0)))
      setLoading(false)
    } catch {
      if (signal.aborted) { setLoading(false); return }
      setLoading(false)
    }
  }, [token, getRange])

  useEffect(() => {
    if (mode !== 'interval') {
      // Use dashboard cache if available — avoids re-fetching data already loaded for cards
      const cached = getCache()
      const cachedRows = mode === 'today' ? cached?.todayRows : cached?.yesterdayRows
      if (cachedRows) {
        setDemands(cachedRows.demands)
        setPayments(cachedRows.payments)
        setLoading(false)
        return
      }
      abortRef.current?.abort()
      abortRef.current = new AbortController()
      loadData(abortRef.current.signal)
      return () => { abortRef.current?.abort() }
    }
    // interval mode: use cache if key matches current interval
    const cached = getCache()
    const ivKey = `${interval.from}__${interval.to}`
    if (cached?.intervalRows && cached.intervalKey === ivKey) {
      setDemands(cached.intervalRows.demands)
      setPayments(cached.intervalRows.payments)
      setLoading(false)
      return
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
  }, [mode, loadData]) // eslint-disable-line react-hooks/exhaustive-deps

  // Filtered + sorted demands
  const filteredDemands = demands
    ? sortRows(
        demands.filter(d =>
          typeFilter === 'all' ? true :
          typeFilter === 'ulgurji' ? d.type === 'demand' :
          d.type === 'retaildemand'
        ),
        demandsSort
      )
    : null

  const filteredPayments = payments ? sortRows(payments, paymentsSort) : null

  // Summary totals — preserve full precision per row, divide once at the end
  const demandTotal  = filteredDemands  ? filteredDemands.reduce((s, d) => s + d.sum * (d.rate ?? 1), 0) / 100 : 0
  const paymentTotal = payments         ? payments.reduce((s, p) => s + p.sum * (p.rate ?? 1), 0) / 100 : 0

  async function handleSendDemand(demandId: string) {
    if (!botApiKey || sendingDemand) return
    setSendingDemand(demandId)
    setDemandSendResult(prev => { const n = { ...prev }; delete n[demandId]; return n })
    try {
      const r = await fetch('/api/bot/send-demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': botApiKey },
        body: JSON.stringify({ demandId }),
      })
      const result = r.ok ? 'success' : r.status === 404 ? 'no-telegram' : 'error'
      setDemandSendResult(prev => ({ ...prev, [demandId]: result }))
    } catch {
      setDemandSendResult(prev => ({ ...prev, [demandId]: 'error' }))
    } finally {
      setSendingDemand(null)
    }
  }

  return (
    <div className="fabric-bg min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white/70 backdrop-blur-md border-b border-[#dfd1b8]">
        <div className="px-6 h-16 flex items-center gap-4">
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

      <main className="px-6 py-7 space-y-5">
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
                <span>{filteredDemands?.length ?? 0} ta yetkazib berish</span>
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
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#f0e8dc]">
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-4 py-3 uppercase tracking-wide w-10">#</th>
                      <th className="px-2 py-3 w-28 cursor-pointer select-none"
                          onClick={() => setTypeFilter(f => f === 'all' ? 'ulgurji' : f === 'ulgurji' ? 'chakana' : 'all')}>
                        <div className={`flex items-center gap-1 text-xs font-semibold uppercase tracking-wide transition-colors ${typeFilter !== 'all' ? 'text-[#b5714e]' : 'text-[#7d6a5a] hover:text-[#b5714e]'}`}>
                          {typeFilter === 'ulgurji' ? 'Ulgurji' : typeFilter === 'chakana' ? 'Chakana' : 'Turi'}
                          {typeFilter !== 'all' && <span className="w-1.5 h-1.5 rounded-full bg-[#b5714e] ml-0.5" />}
                        </div>
                      </th>
                      <th className="text-left px-2 py-3 cursor-pointer select-none group"
                          onClick={() => setDemandsSort(s => toggleSort(s, 'date'))}>
                        <div className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${demandsSort.field === 'date' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                          Sana
                          <span className="flex flex-col -space-y-1 ml-0.5">
                            <ChevronUp size={10} className={demandsSort.field === 'date' && demandsSort.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                            <ChevronDown size={10} className={demandsSort.field === 'date' && demandsSort.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                          </span>
                        </div>
                      </th>
                      <th className="text-left px-2 py-3 cursor-pointer select-none group"
                          onClick={() => setDemandsSort(s => toggleSort(s, 'name'))}>
                        <div className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${demandsSort.field === 'name' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                          Kontragent
                          <span className="flex flex-col -space-y-1 ml-0.5">
                            <ChevronUp size={10} className={demandsSort.field === 'name' && demandsSort.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                            <ChevronDown size={10} className={demandsSort.field === 'name' && demandsSort.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                          </span>
                        </div>
                      </th>
                      <th className="text-right px-2 py-3 cursor-pointer select-none group"
                          onClick={() => setDemandsSort(s => toggleSort(s, 'sum'))}>
                        <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${demandsSort.field === 'sum' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                          Summa
                          <span className="flex flex-col -space-y-1 ml-0.5">
                            <ChevronUp size={10} className={demandsSort.field === 'sum' && demandsSort.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                            <ChevronDown size={10} className={demandsSort.field === 'sum' && demandsSort.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                          </span>
                        </div>
                      </th>
                      {showUsdColumn && <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">So'm</th>}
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
                          {showUsdColumn && <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-24 ml-auto" /></td>}
                          {showUsdColumn && <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>}
                          <td className="px-4 py-3" />
                        </tr>
                      ))
                    ) : !filteredDemands || filteredDemands.length === 0 ? (
                      <tr><td colSpan={showUsdColumn ? 8 : 6} className="px-6 py-12 text-center text-sm text-[#bda07a]">Ma'lumot topilmadi</td></tr>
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
                        <td className="px-2 py-3 text-right whitespace-nowrap"><Amount value={d.sum * (d.rate ?? 1) / 100} currency={cc} size="sm" /></td>
                        {showUsdColumn && (
                          <td className="px-2 py-3 text-right whitespace-nowrap text-sm text-[#7d6a5a] font-mono">
                            {(d.rate ?? 1) > 1
                              ? ((d.sum / 100) * d.rate).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
                              : d.sum / 100 > 0 ? (d.sum / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
                          </td>
                        )}
                        {showUsdColumn && (
                          <td className="px-2 py-3 text-right whitespace-nowrap text-sm text-[#7d6a5a] font-mono">
                            {(d.rate ?? 1) > 1
                              ? `$${(d.sum / 100).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
                              : '—'}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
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
                            {botApiKey && d.type === 'demand' && (
                              demandSendResult[d.id] === 'success' ? (
                                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-green-200 text-xs text-green-600 whitespace-nowrap">
                                  <Check size={11} />
                                  Yuborildi
                                </span>
                              ) : demandSendResult[d.id] === 'no-telegram' ? (
                                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#dfd1b8] text-xs text-[#bda07a] whitespace-nowrap" title="Mijoz Telegram'da ro'yxatdan o'tmagan">
                                  <X size={11} />
                                  TG yo'q
                                </span>
                              ) : demandSendResult[d.id] === 'error' ? (
                                <button
                                  onClick={() => handleSendDemand(d.id)}
                                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-xs text-red-500 hover:border-red-400 transition-all whitespace-nowrap"
                                >
                                  <X size={11} />
                                  Xato
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleSendDemand(d.id)}
                                  disabled={sendingDemand === d.id}
                                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#dfd1b8] text-xs text-[#2aabee] hover:border-[#2aabee] transition-all whitespace-nowrap disabled:opacity-50"
                                >
                                  <Send size={11} />
                                  {sendingDemand === d.id ? '...' : 'Xabar'}
                                </button>
                              )
                            )}
                          </div>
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
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#f0e8dc]">
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-4 py-3 uppercase tracking-wide w-10">#</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide w-20">Turi</th>
                      <th className="text-left px-2 py-3 cursor-pointer select-none group"
                          onClick={() => setPaymentsSort(s => toggleSort(s, 'date'))}>
                        <div className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${paymentsSort.field === 'date' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                          Sana
                          <span className="flex flex-col -space-y-1 ml-0.5">
                            <ChevronUp size={10} className={paymentsSort.field === 'date' && paymentsSort.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                            <ChevronDown size={10} className={paymentsSort.field === 'date' && paymentsSort.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                          </span>
                        </div>
                      </th>
                      <th className="text-left px-2 py-3 cursor-pointer select-none group"
                          onClick={() => setPaymentsSort(s => toggleSort(s, 'name'))}>
                        <div className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${paymentsSort.field === 'name' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                          Kontragent
                          <span className="flex flex-col -space-y-1 ml-0.5">
                            <ChevronUp size={10} className={paymentsSort.field === 'name' && paymentsSort.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                            <ChevronDown size={10} className={paymentsSort.field === 'name' && paymentsSort.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                          </span>
                        </div>
                      </th>
                      <th className="text-right px-2 py-3 cursor-pointer select-none group"
                          onClick={() => setPaymentsSort(s => toggleSort(s, 'sum'))}>
                        <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${paymentsSort.field === 'sum' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                          Summa
                          <span className="flex flex-col -space-y-1 ml-0.5">
                            <ChevronUp size={10} className={paymentsSort.field === 'sum' && paymentsSort.dir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                            <ChevronDown size={10} className={paymentsSort.field === 'sum' && paymentsSort.dir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                          </span>
                        </div>
                      </th>
                      <th className="px-4 py-3 w-16" />
                    </tr>
                  </thead>
                  <tbody>
                    {loading && !payments ? (
                      Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i} className="border-b border-[#faf8f5]">
                          <td className="px-4 py-3"><Skeleton className="h-4 w-5" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-5 w-14 rounded-full" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-4 w-32" /></td>
                          <td className="px-2 py-3"><Skeleton className="h-4 w-40" /></td>
                          <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                          <td className="px-4 py-3" />
                        </tr>
                      ))
                    ) : !filteredPayments || filteredPayments.length === 0 ? (
                      <tr><td colSpan={6} className="px-6 py-12 text-center text-sm text-[#bda07a]">Ma'lumot topilmadi</td></tr>
                    ) : filteredPayments.map((p, i) => (
                      <tr key={p.id} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                        <td className="px-4 py-3 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                        <td className="px-2 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            p.type === 'cashin'
                              ? 'bg-green-50 text-green-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}>
                            {p.type === 'cashin' ? 'Naqd' : 'Bank'}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-sm text-[#7d6a5a] whitespace-nowrap">{formatMoment(p.moment)}</td>
                        <td className="px-2 py-3 text-sm text-[#2a2420] max-w-xs truncate">{p.agent.name}</td>
                        <td className="px-2 py-3 text-right whitespace-nowrap"><Amount value={p.sum * (p.rate ?? 1) / 100} currency={cc} size="sm" /></td>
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
