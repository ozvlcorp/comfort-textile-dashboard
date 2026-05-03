import { useState } from 'react'
import { Send, X } from 'lucide-react'
import type { CounterpartyRow } from '../api/moysklad'

interface Props {
  counterparty: CounterpartyRow
  currency: string | undefined
  onClose: () => void
  botApiKey: string
}

function defaultMessage(row: CounterpartyRow, cc: string | undefined): string {
  const balanceUSD = row.balance / 100
  const curr = cc ?? 'USD'
  const amount = balanceUSD.toLocaleString('ru-RU', {
    minimumFractionDigits: 2, maximumFractionDigits: 2
  })
  if (row.balance < 0) {
    return `Assalomu Alaykum Hurmatli\n${row.name},\nqarzingizni to'lashni unutmang. Sizning\nqarzingiz: ${amount} ${curr} .`
  } else {
    return `Assalomu Alaykum Hurmatli\n${row.name},\nbalansingiz: ${amount} ${curr} .`
  }
}

export default function TelegramReminderModal({ counterparty, currency, onClose, botApiKey }: Props) {
  const [message, setMessage] = useState(() => defaultMessage(counterparty, currency))
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<'idle' | 'success' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleSend() {
    setSending(true)
    setResult('idle')
    setErrorMsg(null)
    try {
      console.log('[BOT debug] key prefix:', botApiKey ? botApiKey.slice(0, 8) : 'undefined')
      const r = await fetch('/api/bot/send-debt-reminder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': botApiKey,
        },
        body: JSON.stringify({
          counterpartyId: counterparty.id,
          message,
        }),
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok) {
        setResult('error')
        setErrorMsg((data as { error?: string }).error ?? `Xato: ${r.status}`)
      } else {
        setResult('success')
        setTimeout(onClose, 1500)
      }
    } catch (e) {
      setResult('error')
      setErrorMsg(e instanceof Error ? e.message : 'Tarmoq xatosi')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-xl border border-[#dfd1b8] shadow-xl w-full max-w-md mx-4">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#f0e8dc]">
          <span className="text-sm font-semibold text-[#2a2420]" style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
            Telegram xabar — {counterparty.name}
          </span>
          <button
            onClick={onClose}
            className="text-[#7d6a5a] hover:text-[#2a2420] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3">
          <textarea
            value={message}
            onChange={e => setMessage(e.target.value)}
            rows={4}
            maxLength={500}
            className="w-full rounded-lg border border-[#dfd1b8] px-3 py-2 text-sm text-[#2a2420] resize-y focus:outline-none focus:border-[#b5714e]"
          />

          {result === 'success' && (
            <p className="text-xs text-green-600 font-medium">Xabar yuborildi ✓</p>
          )}
          {result === 'error' && errorMsg && (
            <p className="text-xs text-red-500">{errorMsg}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 pb-4">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[#dfd1b8] text-sm text-[#7d6a5a] hover:text-[#2a2420] transition-colors"
          >
            Bekor qilish
          </button>
          <button
            onClick={handleSend}
            disabled={sending || !message.trim()}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#2aabee] text-white text-sm font-medium hover:bg-[#1a9bde] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send size={13} />
            Yuborish
          </button>
        </div>
      </div>
    </div>
  )
}
