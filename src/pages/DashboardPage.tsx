import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw, LogOut, Package, Landmark, Clock, TrendingDown, TrendingUp, ShoppingBag, ShoppingCart, CalendarDays, Archive } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  getDayFull, dayRange, getDebtAndCredit, getTopProducts, getMoneyReport,
  getCurrencies, getStockSummary,
  type DayStats, type DebtRow, type CreditRow, type ProductRow, type MoneyReport, type DateRange, type StockSummary
} from '../api/moysklad'
import { getCache, setCache, patchCache, clearCache } from '../cache/dashboardCache'
import { Amount } from '../components/Amount'
import { Skeleton } from '../components/Skeleton'
import { StatCard } from '../components/StatCard'
import { ProductImage } from '../components/ProductImage'
import { IntervalSelector } from '../components/IntervalSelector'
import { useAppContext } from '../context/AppContext'

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtTime(d: Date) {
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}
function todayLabel() {
  return new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const navigate = useNavigate()
  const { token, onLogout, currencies, setCurrencies, interval } = useAppContext()


  const [today, setToday]           = useState<DayStats | null>(null)
  const [yesterday, setYesterday]   = useState<DayStats | null>(null)
  const [intervalStats, setIntervalStats] = useState<DayStats | null>(null)
  const [debtors, setDebtors]       = useState<DebtRow | null>(null)
  const [creditors, setCreditors]   = useState<CreditRow | null>(null)
  const [products, setProducts]     = useState<ProductRow[] | null>(null)
  const [money, setMoney]           = useState<MoneyReport | null>(null)
  const [stock, setStock]           = useState<StockSummary | null>(null)

  const [loading, setLoading]       = useState(true)
  const [errors, setErrors]         = useState<Record<string, string>>({})
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const setErr = (key: string, e: unknown) =>
    setErrors(prev => ({ ...prev, [key]: e instanceof Error ? e.message.split(':')[0] : 'Xato' }))

  const cc = currencies.find(c => c.isDefault)?.isoCode

  // Always up-to-date interval ref — lets loadAll read current interval without being in its deps
  const intervalRef = useRef(interval)
  useEffect(() => { intervalRef.current = interval }, [interval])

  const refreshIntervalData = useCallback(async (iv: DateRange) => {
    const ivKey = `${iv.from}__${iv.to}`
    const [ivRes, prodsRes] = await Promise.allSettled([
      getDayFull(token, iv.from, iv.to),
      getTopProducts(token, iv.from, iv.to),
    ])
    const ivStatsVal = ivRes.status    === 'fulfilled' ? ivRes.value.stats : null
    const ivRowsVal  = ivRes.status    === 'fulfilled' ? { demands: ivRes.value.demands, payments: ivRes.value.payments } : null
    const prodsVal   = prodsRes.status === 'fulfilled' ? prodsRes.value   : null
    setIntervalStats(ivStatsVal)
    setProducts(prodsVal)
    patchCache({ intervalStats: ivStatsVal, intervalRows: ivRowsVal, intervalKey: ivKey, products: prodsVal, productsIntervalKey: ivKey })
  }, [token])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setErrors({})
    const iv = intervalRef.current

    // Currencies first — cards need them before rendering amounts
    const currenciesVal = await getCurrencies(token).catch(() => currencies)
    setCurrencies(currenciesVal)

    // Single interval fetch + non-time-range data in parallel
    const [ivRes, dcRes, prodsRes, moneyRes, stockRes] = await Promise.allSettled([
      getDayFull(token, iv.from, iv.to),
      getDebtAndCredit(token),
      getTopProducts(token, iv.from, iv.to),
      getMoneyReport(token),
      getStockSummary(token),
    ])

    const ivFull       = ivRes.status    === 'fulfilled' ? ivRes.value    : null
    const ivStatsVal   = ivFull?.stats   ?? null
    const ivRowsVal    = ivFull ? { demands: ivFull.demands, payments: ivFull.payments } : null
    const debtorsVal   = dcRes.status    === 'fulfilled' ? dcRes.value.debtors   : null
    const creditorsVal = dcRes.status    === 'fulfilled' ? dcRes.value.creditors : null
    const prodsVal     = prodsRes.status === 'fulfilled' ? prodsRes.value        : null
    const moneyVal     = moneyRes.status === 'fulfilled' ? moneyRes.value        : null
    const stockVal     = stockRes.status === 'fulfilled' ? stockRes.value        : null

    if (ivRes.status    === 'rejected') setErr('interval', ivRes.reason)
    if (dcRes.status    === 'rejected') setErr('debtors',  dcRes.reason)
    if (prodsRes.status === 'rejected') setErr('products', prodsRes.reason)
    if (moneyRes.status === 'rejected') setErr('accounts', moneyRes.reason)
    if (stockRes.status === 'rejected') setErr('stock',    stockRes.reason)

    // Extract today/yesterday from interval result if they fall within [from, to]
    let todayVal     = ivFull?.todayStats     ?? null
    let todayRowsVal = ivFull?.todayRows      ?? null
    let yestVal      = ivFull?.yesterdayStats ?? null
    let yestRowsVal  = ivFull?.yesterdayRows  ?? null

    // Fall back to separate fetches only when interval doesn't cover today/yesterday
    if (!todayVal || !yestVal) {
      const { from: todayFrom, to: todayTo } = dayRange(0)
      const { from: yestFrom,  to: yestTo  } = dayRange(-1)
      const todayFallback = !todayVal ? getDayFull(token, todayFrom, todayTo) : Promise.resolve(null)
      const yestFallback  = !yestVal  ? getDayFull(token, yestFrom,  yestTo)  : Promise.resolve(null)
      const [todayFallRes, yestFallRes] = await Promise.allSettled([todayFallback, yestFallback])
      if (!todayVal) {
        if (todayFallRes.status === 'fulfilled' && todayFallRes.value) {
          todayVal     = todayFallRes.value.stats
          todayRowsVal = { demands: todayFallRes.value.demands, payments: todayFallRes.value.payments }
        } else if (todayFallRes.status === 'rejected') { setErr('today', todayFallRes.reason) }
      }
      if (!yestVal) {
        if (yestFallRes.status === 'fulfilled' && yestFallRes.value) {
          yestVal     = yestFallRes.value.stats
          yestRowsVal = { demands: yestFallRes.value.demands, payments: yestFallRes.value.payments }
        } else if (yestFallRes.status === 'rejected') { setErr('yesterday', yestFallRes.reason) }
      }
    }

    setToday(todayVal); setYesterday(yestVal)
    setIntervalStats(ivStatsVal)
    setDebtors(debtorsVal); setCreditors(creditorsVal)
    setProducts(prodsVal); setMoney(moneyVal); setStock(stockVal)

    setLoading(false)
    setLastUpdated(new Date())

    const ivKey = `${iv.from}__${iv.to}`
    setCache({
      orgName: '',
      today: todayVal, todayRows: todayRowsVal,
      yesterday: yestVal, yesterdayRows: yestRowsVal,
      intervalStats: ivStatsVal, intervalRows: ivRowsVal, intervalKey: ivKey,
      debtors: debtorsVal, creditors: creditorsVal,
      products: prodsVal, productsIntervalKey: ivKey,
      money: moneyVal,
      stock: stockVal,
    })
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mount: use cache if available, else fetch
  useEffect(() => {
    const cached = getCache()
    if (cached) {
      setToday(cached.today); setYesterday(cached.yesterday)
      setIntervalStats(cached.intervalStats)
      setDebtors(cached.debtors); setCreditors(cached.creditors)
      setProducts(cached.products); setMoney(cached.money); setStock(cached.stock ?? null)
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

  const handleRefresh = () => {
    clearCache()
    setToday(null); setYesterday(null); setIntervalStats(null); setDebtors(null)
    setCreditors(null); setProducts(null); setMoney(null); setStock(null)
    loadAll()
  }

  const statLoading = loading && !today

  return (
    <div className="fabric-bg min-h-screen">

      {/* ── Header ── */}
      <header className="sticky top-0 z-20 bg-white/70 backdrop-blur-md border-b border-[#dfd1b8]">
        <div className="px-6 h-16 flex items-center gap-4">
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="w-9 h-9 rounded-xl overflow-hidden flex-shrink-0">
              <img src="/logo.jpg" alt="Comfort Textile" className="w-full h-full object-cover" />
            </div>
            <span className="text-lg font-semibold text-[#2a2420]"
              style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
              Comfort Textile
            </span>
          </div>

          <div className="flex-1" />

          <IntervalSelector />

          <div className="hidden sm:flex items-center gap-2 text-sm text-[#7d6a5a]">
            <Clock size={14} />
            <span>{todayLabel()}</span>
            {lastUpdated && <span className="text-[#bda07a]">· yangilandi {fmtTime(lastUpdated)}</span>}
          </div>

          <button onClick={handleRefresh} disabled={loading}
            className="w-9 h-9 rounded-xl flex items-center justify-center border border-[#dfd1b8] text-[#7d6a5a] hover:border-[#b5714e] hover:text-[#b5714e] transition-all disabled:opacity-40"
            title="Yangilash">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>

          <div className="flex items-center gap-2">
            <button onClick={onLogout}
              className="flex items-center gap-1.5 text-sm text-[#7d6a5a] border border-[#dfd1b8] px-3 py-1.5 rounded-xl hover:border-[#b5714e] hover:text-[#2a2420] transition-all">
              <LogOut size={14} />
              <span>Chiqish</span>
            </button>
          </div>
        </div>
      </header>

      <main className="px-6 py-7 space-y-6">

        {/* ── Stat cards ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 lg:grid-cols-3 gap-5 stagger">

          {/* Today */}
          <StatCard title="Bugun" color="#2563eb" icon={ShoppingBag} iconColor="text-blue-600" loading={statLoading} error={errors.today} onClick={() => navigate('/today')}>
            {today && (
              <div>
                <div className="leading-tight">
                  {today.orderSum > 0 ? <Amount value={today.orderSum} currency={cc} size="2xl" /> : <span className="text-[#bda07a] text-lg">Sotuv yo'q</span>}
                </div>
                {today.orderSum > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-[#7d6a5a] shrink-0">Ulgurji {today.demandCount > 0 && `(${today.demandCount})`}</span>
                      <Amount value={today.demandSum} currency={cc} size="sm" />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-[#7d6a5a] shrink-0">Chakana {today.retailCount > 0 && `(${today.retailCount})`}</span>
                      <Amount value={today.retailSum} currency={cc} size="sm" />
                    </div>
                  </div>
                )}
                <div className="mt-4 pt-4 border-t border-[#f0e8dc]">
                  <p className="text-sm text-[#7d6a5a]">Pul kirimlari</p>
                  <div className="mt-0.5">
                    {today.paymentSum > 0 ? <Amount value={today.paymentSum} currency={cc} size="base" /> : <span className="text-[#bda07a] text-sm">To'lov yo'q</span>}
                  </div>
                </div>
              </div>
            )}
          </StatCard>

          {/* Yesterday */}
          <StatCard title="Kecha" color="#ea580c" icon={ShoppingCart} iconColor="text-orange-600" loading={statLoading} error={errors.yesterday} onClick={() => navigate('/yesterday')}>
            {yesterday && (
              <div>
                <div className="leading-tight">
                  {yesterday.orderSum > 0 ? <Amount value={yesterday.orderSum} currency={cc} size="2xl" /> : <span className="text-[#bda07a] text-lg">Sotuv yo'q</span>}
                </div>
                {yesterday.orderSum > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-[#7d6a5a] shrink-0">Ulgurji {yesterday.demandCount > 0 && `(${yesterday.demandCount})`}</span>
                      <Amount value={yesterday.demandSum} currency={cc} size="sm" />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-[#7d6a5a] shrink-0">Chakana {yesterday.retailCount > 0 && `(${yesterday.retailCount})`}</span>
                      <Amount value={yesterday.retailSum} currency={cc} size="sm" />
                    </div>
                  </div>
                )}
                <div className="mt-4 pt-4 border-t border-[#f0e8dc]">
                  <p className="text-sm text-[#7d6a5a]">Pul kirimlari</p>
                  <div className="mt-0.5">
                    {yesterday.paymentSum > 0 ? <Amount value={yesterday.paymentSum} currency={cc} size="base" /> : <span className="text-[#bda07a] text-sm">To'lov yo'q</span>}
                  </div>
                </div>
              </div>
            )}
          </StatCard>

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

          {/* Debtors — customers who owe us (дебиторка) */}
          <StatCard title="Qarzdorlar" color="#dc2626" icon={TrendingDown} iconColor="text-red-600" loading={statLoading} error={errors.debtors} onClick={() => navigate('/counterparty?tab=debtors')}>
            {debtors && (
              <div>
                <p className="text-sm text-[#7d6a5a] mb-1">
                  {debtors.count > 0
                    ? `${debtors.count} ta qarzdor`
                    : 'Qarzdor yo\'q'}
                </p>
                <div className="mt-0.5">
                  {debtors.count > 0
                    ? <Amount value={debtors.sum} currency={cc} size="2xl" />
                    : <span className="text-[#bda07a] text-lg">—</span>}
                </div>
                {debtors.count > 0 && (
                  <p className="text-xs text-[#7d6a5a] mt-3">
                    Mijozlar to'lamagan hisob-fakturalar yig'indisi
                  </p>
                )}
              </div>
            )}
          </StatCard>

          {/* Creditors — suppliers we owe (кредиторка) */}
          <StatCard title="Kreditorlar" color="#16a34a" icon={TrendingUp} iconColor="text-green-700" loading={statLoading} error={errors.creditors} onClick={() => navigate('/counterparty?tab=creditors')}>
            {creditors && (
              <div>
                <p className="text-sm text-[#7d6a5a] mb-1">
                  {creditors.count > 0
                    ? `${creditors.count} ta kreditor`
                    : 'Kreditor yo\'q'}
                </p>
                <div className="mt-0.5">
                  {creditors.count > 0
                    ? <Amount value={creditors.sum} currency={cc} size="2xl" />
                    : <span className="text-[#bda07a] text-lg">—</span>}
                </div>
                {creditors.count > 0 && (
                  <p className="text-xs text-[#7d6a5a] mt-3">
                    Kontragentlarga bo'lgan majburiyatlar yig'indisi
                  </p>
                )}
              </div>
            )}
          </StatCard>

          {/* Stock */}
          <StatCard title="Ombor" color="#0891b2" icon={Archive} iconColor="text-cyan-600" loading={statLoading} error={errors.stock} onClick={() => navigate('/stock')}>
            {stock && (
              <div>
                <p className="text-sm text-[#7d6a5a] mb-1">
                  {stock.productCount > 0
                    ? `${stock.productCount} ta mahsulot`
                    : 'Ombor bo\'sh'}
                </p>
                <div className="mt-0.5">
                  {stock.totalValue > 0
                    ? <Amount value={stock.totalValue} currency={cc} size="2xl" />
                    : <span className="text-[#bda07a] text-lg">—</span>}
                </div>
                {stock.totalQuantity > 0 && (
                  <p className="text-xs text-[#7d6a5a] mt-3">
                    Jami {stock.totalQuantity.toLocaleString('ru-RU', { maximumFractionDigits: 0 })} birlik
                  </p>
                )}
              </div>
            )}
          </StatCard>
        </div>

        {/* ── Bottom grid ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Top products — 2/3 */}
          <div className="lg:col-span-2 bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] card-shadow overflow-hidden animate-fade-up" style={{ animationDelay: '0.2s', opacity: 0 }}>
            <div className="px-6 py-5 border-b border-[#f0e8dc]">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-semibold text-[#2a2420]"
                  style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
                  Eng ko'p sotilgan mahsulotlar
                </h2>
              </div>

              <p className="text-xs text-[#7d6a5a] mt-1">
                {interval.from.slice(0, 10)} — {interval.to.slice(0, 10)}
              </p>
            </div>

            {errors.products ? (
              <div className="px-6 py-10 text-center text-sm text-red-500">{errors.products}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#f0e8dc]">
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-6 py-3.5 uppercase tracking-wide w-12">#</th>
                      <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3.5 uppercase tracking-wide">Mahsulot</th>
                      <th className="text-right text-xs font-semibold text-[#7d6a5a] px-5 py-3.5 uppercase tracking-wide">Miqdori</th>
                      <th className="text-right text-xs font-semibold text-[#7d6a5a] px-6 py-3.5 uppercase tracking-wide">Summa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(loading && !products) ? (
                      Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i} className="border-b border-[#faf8f5]">
                          <td className="px-6 py-4"><Skeleton className="h-4 w-5" /></td>
                          <td className="px-2 py-4">
                            <div className="flex items-center gap-3">
                              <Skeleton className="h-10 w-10 rounded-lg flex-shrink-0" />
                              <Skeleton className="h-4 w-40" />
                            </div>
                          </td>
                          <td className="px-5 py-4 text-right"><Skeleton className="h-4 w-20 ml-auto" /></td>
                          <td className="px-6 py-4 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                        </tr>
                      ))
                    ) : !products || products.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-6 py-14 text-center">
                          <Package size={32} className="text-[#dfd1b8] mx-auto mb-2" />
                          <p className="text-sm text-[#bda07a]">Tanlangan davr uchun mahsulot topilmadi</p>
                        </td>
                      </tr>
                    ) : (
                      products.map((p, i) => (
                        <tr key={i} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                          <td className="px-6 py-3.5 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                          <td className="px-2 py-3.5 max-w-xs">
                            <div className="flex items-center gap-3">
                              <ProductImage href={p.imageHref} token={token} />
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
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono text-[#3d3530] text-sm whitespace-nowrap">
                            <span className="font-semibold">{p.quantity.toLocaleString('ru-RU', { minimumFractionDigits: p.quantity % 1 !== 0 ? 2 : 0, maximumFractionDigits: p.quantity % 1 !== 0 ? 2 : 0 })}</span>
                            <span className="text-xs text-[#bda07a] ml-1">{p.uom}</span>
                          </td>
                          <td className="px-6 py-3.5 text-right whitespace-nowrap">
                            <Amount value={p.sum} currency={cc} size="sm" />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Cash accounts — 1/3 */}
          <div className="bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] card-shadow overflow-hidden animate-fade-up" style={{ animationDelay: '0.25s', opacity: 0 }}>
            {/* Total header */}
            <div className="px-6 py-5 border-b border-[#f0e8dc]">
              <div className="flex items-center gap-2 mb-3">
                <Landmark size={16} className="text-[#b5714e]" />
                <h2 className="text-base font-semibold text-[#2a2420]"
                  style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
                  Kassalar
                </h2>
              </div>
              {(loading && !money) ? (
                <Skeleton className="h-8 w-40" />
              ) : money ? (
                <Amount value={money.total} currency={cc} size="2xl" />
              ) : null}
            </div>

            {errors.accounts ? (
              <div className="px-6 py-10 text-center text-sm text-red-500">{errors.accounts}</div>
            ) : (
              <>
                {/* Column headers */}
                {money && money.accounts.length > 0 && (
                  <div className="px-6 py-2 flex justify-between border-b border-[#f0e8dc] bg-[#faf8f5]/50">
                    <span className="text-xs font-semibold text-[#7d6a5a] uppercase tracking-wide">Hisob / Kassa</span>
                    <span className="text-xs font-semibold text-[#7d6a5a] uppercase tracking-wide">Qoldiq</span>
                  </div>
                )}
                <div className="divide-y divide-[#f0e8dc]">
                  {(loading && !money) ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="px-6 py-4 flex justify-between items-center">
                        <Skeleton className="h-4 w-32" />
                        <Skeleton className="h-4 w-24" />
                      </div>
                    ))
                  ) : !money || money.accounts.length === 0 ? (
                    <div className="px-6 py-14 text-center">
                      <Landmark size={32} className="text-[#dfd1b8] mx-auto mb-2" />
                      <p className="text-sm text-[#bda07a]">Hisob raqamlar topilmadi</p>
                    </div>
                  ) : (
                    money.accounts.map((acc, i) => (
                      <div key={i} className="px-6 py-3.5 flex items-baseline justify-between gap-4 hover:bg-[#faf8f5]/60 transition-colors">
                        <span className="text-sm text-[#3d3530] truncate">{acc.name}</span>
                        <Amount value={acc.balance} currency={cc} size="sm" className="shrink-0" />
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
