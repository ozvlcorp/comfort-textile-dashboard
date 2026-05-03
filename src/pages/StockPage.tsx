import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronUp, ChevronDown, ExternalLink } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { Skeleton } from '../components/Skeleton'
import { Amount } from '../components/Amount'
import { getStockSummary } from '../api/moysklad'
import { getCache, patchCache } from '../cache/dashboardCache'
import type { StockRow } from '../api/moysklad'

type SortField = 'name' | 'code' | 'uom' | 'quantity' | 'price' | 'salePrice' | 'sum'
type SortDir = 'asc' | 'desc'

function sortRows(rows: StockRow[], field: SortField, dir: SortDir): StockRow[] {
  return [...rows].sort((a, b) => {
    const cmp =
      field === 'name'      ? a.name.localeCompare(b.name, 'ru') :
      field === 'code'      ? (a.code ?? '').localeCompare(b.code ?? '', 'ru') :
      field === 'uom'       ? (a.uom ?? '').localeCompare(b.uom ?? '', 'ru') :
      field === 'quantity'  ? a.quantity - b.quantity :
      field === 'price'     ? a.price - b.price :
      field === 'salePrice' ? a.salePrice - b.salePrice :
                              a.sum - b.sum
    return dir === 'asc' ? cmp : -cmp
  })
}

export default function StockPage() {
  const navigate = useNavigate()
  const { token, currencies } = useAppContext()
  const [rows, setRows] = useState<StockRow[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortField, setSortField] = useState<SortField>('sum')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  const cc = currencies.find(c => c.isDefault)?.isoCode

  useEffect(() => {
    const cached = getCache()
    if (cached?.stock) {
      setRows(cached.stock.rows)
      setLoading(false)
      return
    }
    getStockSummary(token)
      .then(s => {
        setRows(s.rows)
        setLoading(false)
        patchCache({ stock: s })
      })
      .catch(e => { setError(e instanceof Error ? e.message : 'Xato'); setLoading(false) })
  }, [token])

  function toggleSort(field: SortField) {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortField(field); setSortDir(field === 'name' ? 'asc' : 'desc') }
  }

  const sorted = rows ? sortRows(rows, sortField, sortDir) : null

  const totalValue     = rows ? rows.reduce((s, r) => s + r.sum, 0) / 100 : 0
  const totalQty       = rows ? rows.reduce((s, r) => s + r.quantity, 0) : 0
  const totalSaleValue = rows ? rows.reduce((s, r) => s + r.quantity * r.salePrice, 0) / 100 : 0

  return (
    <div className="fabric-bg min-h-screen">
      <header className="sticky top-0 z-20 bg-white/70 backdrop-blur-md border-b border-[#dfd1b8]">
        <div className="px-6 h-16 flex items-center gap-4">
          <button onClick={() => navigate('/')}
            className="flex items-center gap-2 text-sm text-[#7d6a5a] hover:text-[#2a2420] transition-colors">
            <ArrowLeft size={16} />
            <span>Orqaga</span>
          </button>
          <span className="text-lg font-semibold text-[#2a2420]"
            style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
            Ombor qoldig'i
          </span>
        </div>
      </header>

      <main className="px-6 py-7">
        <div className="bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] card-shadow overflow-hidden">
          <div className="px-6 py-4 border-b border-[#f0e8dc] flex items-center justify-between">
            <div className="flex items-center gap-6 text-sm text-[#7d6a5a]">
              {loading
                ? <Skeleton className="h-4 w-40" />
                : <>
                    <span>{rows?.length ?? 0} ta mahsulot</span>
                    <span>Jami miqdor: <span className="font-mono text-[#2a2420] font-semibold">{totalQty.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</span>{cc && <span className="ml-1 text-[#7d6a5a]">{cc}</span>}</span>
                  </>
              }
            </div>
            <div className="flex items-center gap-4">
              {!loading && (
                <div className="flex items-center gap-4">
                  <span className="text-sm text-[#7d6a5a]">Tan narx jami: <Amount value={totalValue} currency={cc} size="sm" /></span>
                  {totalSaleValue > 0 && <span className="text-sm text-[#7d6a5a]">Sotuv narx jami: <Amount value={totalSaleValue} currency={cc} size="sm" /></span>}
                </div>
              )}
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
                    <th className="text-left px-2 py-3 cursor-pointer select-none group" onClick={() => toggleSort('name')}>
                      <div className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'name' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        Mahsulot
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'name' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'name' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="text-left px-2 py-3 cursor-pointer select-none group" onClick={() => toggleSort('code')}>
                      <div className={`flex items-center gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'code' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        Kod
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'code' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'code' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="text-right px-2 py-3 cursor-pointer select-none group" onClick={() => toggleSort('uom')}>
                      <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'uom' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        O'lchov
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'uom' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'uom' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="text-right px-2 py-3 cursor-pointer select-none group" onClick={() => toggleSort('quantity')}>
                      <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'quantity' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        Miqdor
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'quantity' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'quantity' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="text-right px-2 py-3 cursor-pointer select-none group" onClick={() => toggleSort('price')}>
                      <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'price' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        Narx
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'price' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'price' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="text-right px-2 py-3 cursor-pointer select-none group" onClick={() => toggleSort('salePrice')}>
                      <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'salePrice' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        Цена продажи
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'salePrice' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'salePrice' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="text-right px-4 py-3 cursor-pointer select-none group" onClick={() => toggleSort('sum')}>
                      <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold uppercase tracking-wide transition-colors ${sortField === 'sum' ? 'text-[#b5714e]' : 'text-[#7d6a5a] group-hover:text-[#b5714e]'}`}>
                        Summa
                        <span className="flex flex-col -space-y-1 ml-0.5">
                          <ChevronUp size={10} className={sortField === 'sum' && sortDir === 'asc' ? 'opacity-100' : 'opacity-30'} />
                          <ChevronDown size={10} className={sortField === 'sum' && sortDir === 'desc' ? 'opacity-100' : 'opacity-30'} />
                        </span>
                      </div>
                    </th>
                    <th className="px-4 py-3 w-16" />
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 10 }).map((_, i) => (
                      <tr key={i} className="border-b border-[#faf8f5]">
                        <td className="px-4 py-3"><Skeleton className="h-4 w-5" /></td>
                        <td className="px-2 py-3"><Skeleton className="h-4 w-48" /></td>
                        <td className="px-2 py-3"><Skeleton className="h-4 w-16" /></td>
                        <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-10 ml-auto" /></td>
                        <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-16 ml-auto" /></td>
                        <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-24 ml-auto" /></td>
                        <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-24 ml-auto" /></td>
                        <td className="px-4 py-3 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                        <td className="px-4 py-3" />
                      </tr>
                    ))
                  ) : !sorted || sorted.length === 0 ? (
                    <tr><td colSpan={9} className="px-6 py-12 text-center text-sm text-[#bda07a]">Mahsulot topilmadi</td></tr>
                  ) : sorted.map((r, i) => (
                    <tr key={i} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                      <td className="px-4 py-3 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                      <td className="px-2 py-3 text-sm text-[#2a2420]">{r.name}</td>
                      <td className="px-2 py-3 text-sm text-[#7d6a5a] font-mono">{r.code ?? '—'}</td>
                      <td className="px-2 py-3 text-right text-sm text-[#7d6a5a]">{r.uom ?? '—'}</td>
                      <td className="px-2 py-3 text-right font-mono text-sm text-[#3d3530] font-semibold">
                        {r.quantity.toLocaleString('ru-RU', { minimumFractionDigits: r.quantity % 1 !== 0 ? 2 : 0, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-2 py-3 text-right whitespace-nowrap">
                        <Amount value={r.price / 100} currency={cc} size="sm" />
                      </td>
                      <td className="px-2 py-3 text-right whitespace-nowrap">
                        {r.salePrice > 0
                          ? <Amount value={r.salePrice / 100} currency={cc} size="sm" />
                          : <span className="text-sm text-[#bda07a]">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Amount value={r.sum / 100} currency={cc} size="sm" />
                      </td>
                      <td className="px-4 py-3">
                        {r.uuidHref && (
                          <a href={r.uuidHref} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#dfd1b8] text-xs text-[#7d6a5a] hover:border-[#b5714e] hover:text-[#b5714e] transition-all whitespace-nowrap">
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
          )}
        </div>
      </main>
    </div>
  )
}
