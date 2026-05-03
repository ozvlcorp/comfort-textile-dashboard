import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, ChevronUp, ChevronDown, Send, Search, Copy, Check } from 'lucide-react'
import { useAppContext } from '../context/AppContext'
import { Skeleton } from '../components/Skeleton'
import { Amount } from '../components/Amount'
import { getDebtAndCredit } from '../api/moysklad'
import type { CounterpartyRow } from '../api/moysklad'
import TelegramReminderModal from '../components/TelegramReminderModal'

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

function cpSortRows(list: CounterpartyRow[], sort: CPSortState): CounterpartyRow[] {
  return [...list].sort((a, b) => {
    const cmp = sort.field === 'name'
      ? a.name.localeCompare(b.name, 'ru')
      : Math.abs(a.balance) - Math.abs(b.balance)
    return sort.dir === 'asc' ? cmp : -cmp
  })
}

function getLink(row: CounterpartyRow): string | null {
  if (row.uuidHref) return row.uuidHref
  if (row.id) return `https://online.moysklad.ru/app/#company/edit?id=${row.id}`
  return null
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
  const [search, setSearch] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const cc = currencies.find(c => c.isDefault)?.isoCode
  const botApiKey = import.meta.env.VITE_BOT_API_KEY as string | undefined

  const [telegramModal, setTelegramModal] = useState<CounterpartyRow | null>(null)

  useEffect(() => {
    setLoading(true)
    getDebtAndCredit(token)
      .then(r => { setRows(r.rows); setLoading(false) })
      .catch(e => { setError(e instanceof Error ? e.message : 'Xato'); setLoading(false) })
  }, [token])

  const debtors = rows?.filter(r => r.balance < 0) ?? []
  const creditors = rows?.filter(r => r.balance > 0) ?? []

  const currentSort = tab === 'debtors' ? debtorsSort : creditorsSort
  const currentToggle = (f: SortField) => {
    if (tab === 'debtors') setDebtorsSort(s => cpToggleSort(s, f))
    else setCreditorsSort(s => cpToggleSort(s, f))
  }
  const currentList = tab === 'debtors' ? debtors : creditors
  const filteredList = search.trim()
    ? currentList.filter(r =>
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        (r.phone ?? '').includes(search)
      )
    : currentList
  const sortedList = cpSortRows(filteredList, currentSort)
  const totalBalance = filteredList.reduce((s, r) => s + Math.abs(r.balance) / 100, 0)

  function copyPhone(id: string, phone: string) {
    navigator.clipboard.writeText(phone).then(() => {
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 1500)
    })
  }

  function openTelegramModal(row: CounterpartyRow) {
    if (!botApiKey) return
    setTelegramModal(row)
  }

  return (
    <div className="fabric-bg min-h-screen">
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
            Kontragentlar
          </span>
        </div>
      </header>

      <main className="px-6 py-7">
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

          {/* Search + Summary */}
          <div className="px-6 py-4 border-b border-[#f0e8dc] space-y-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#bda07a]" />
              <input
                type="text"
                placeholder="Qidirish (ism yoki telefon)..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm rounded-lg border border-[#dfd1b8] focus:outline-none focus:border-[#b5714e] text-[#2a2420] placeholder-[#bda07a] bg-white/60"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-[#7d6a5a]">
                {loading ? <Skeleton className="h-4 w-32" /> : `${sortedList.length} ta kontragent`}
              </span>
              <div className="flex items-center gap-4">
                {!loading && (
                  <>
                    <CPSortBtn field="name" current={currentSort} onToggle={currentToggle} />
                    <CPSortBtn field="balance" current={currentSort} onToggle={currentToggle} />
                  </>
                )}
                {!loading && <span className="text-sm text-[#7d6a5a]">Jami: <Amount value={totalBalance} currency={cc} size="sm" /></span>}
              </div>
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
                    <th className="text-left text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Telefon</th>
                    <th className="text-right text-xs font-semibold text-[#7d6a5a] px-2 py-3 uppercase tracking-wide">Balans</th>
                    <th className="px-4 py-3 w-32" />
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 8 }).map((_, i) => (
                      <tr key={i} className="border-b border-[#faf8f5]">
                        <td className="px-4 py-3"><Skeleton className="h-4 w-5" /></td>
                        <td className="px-2 py-3"><Skeleton className="h-4 w-48" /></td>
                        <td className="px-2 py-3"><Skeleton className="h-4 w-28" /></td>
                        <td className="px-2 py-3 text-right"><Skeleton className="h-4 w-28 ml-auto" /></td>
                        <td className="px-4 py-3" />
                      </tr>
                    ))
                  ) : sortedList.length === 0 ? (
                    <tr><td colSpan={5} className="px-6 py-12 text-center text-sm text-[#bda07a]">Ma'lumot topilmadi</td></tr>
                  ) : sortedList.map((r, i) => {
                    const link = getLink(r)
                    const isDebtor = r.balance < 0
                    return (
                      <tr key={r.id} className="border-b border-[#faf8f5] hover:bg-[#faf8f5]/60 transition-colors">
                        <td className="px-4 py-3 text-sm text-[#bda07a] font-mono">{i + 1}</td>
                        <td className="px-2 py-3 text-sm text-[#2a2420]">{r.name}</td>
                        <td className="px-2 py-3">
                          {r.phone ? (
                            <button
                              onClick={() => copyPhone(r.id, r.phone!)}
                              title="Nusxalash"
                              className="flex items-center gap-1 text-sm font-mono text-[#7d6a5a] hover:text-[#2a2420] transition-colors group"
                            >
                              <span>{r.phone}</span>
                              {copiedId === r.id
                                ? <Check size={12} className="text-green-600" />
                                : <Copy size={12} className="opacity-0 group-hover:opacity-60 transition-opacity" />}
                            </button>
                          ) : <span className="text-[#bda07a] text-sm">—</span>}
                        </td>
                        <td className="px-2 py-3 text-right whitespace-nowrap">
                          <span className={`font-mono text-sm font-semibold ${isDebtor ? 'text-red-600' : 'text-green-700'}`}>
                            {(Math.abs(r.balance) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            {cc && <span className="font-normal text-[0.75em] ml-1 opacity-75">{cc}</span>}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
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
                            <button
                              disabled={!r.telegramChatId || !botApiKey}
                              onClick={() => openTelegramModal(r)}
                              title={r.telegramChatId ? "Telegram orqali xabar yuborish" : "Telegram ro'yxatdan o'tmagan"}
                              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs transition-all whitespace-nowrap ${
                                r.telegramChatId && botApiKey
                                  ? 'border-[#2aabee] text-[#2aabee] hover:bg-[#2aabee]/10'
                                  : 'border-[#dfd1b8] text-[#bda07a] cursor-not-allowed opacity-50'
                              }`}
                            >
                              <Send size={11} />
                              Telegram
                            </button>
                          </div>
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
      {telegramModal && botApiKey && (
        <TelegramReminderModal
          counterparty={telegramModal}
          currency={cc}
          onClose={() => setTelegramModal(null)}
          botApiKey={botApiKey}
        />
      )}
    </div>
  )
}
