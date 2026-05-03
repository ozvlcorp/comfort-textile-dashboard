import { useState, useEffect, useRef } from 'react'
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
  const pickerRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<PresetKey>('7')
  const [showPicker, setShowPicker] = useState(false)
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')

  useEffect(() => {
    if (!showPicker) return
    function handleOutside(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setShowPicker(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [showPicker])

  function applyPreset(key: PresetKey) {
    setActive(key)
    setShowPicker(false)
    const range = makeRange(key)
    if (range) setInterval(range)
  }

  function applyCustom() {
    if (!customFrom || !customTo) return
    if (customFrom > customTo) return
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

      <div className="relative" ref={pickerRef}>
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
