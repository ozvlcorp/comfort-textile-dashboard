import { useState } from 'react'
import { authenticate } from '../api/moysklad'

interface Props {
  onLogin: (token: string) => void
}

export default function LoginPage({ onLogin }: Props) {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!login.trim() || !password.trim()) return
    setError('')

    if (!login.trim().toLowerCase().includes('comfort_txt')) {
      setError('Kirish faqat Comfort Tekstil akkountlari uchun')
      return
    }

    setLoading(true)
    try {
      const token = await authenticate(login.trim(), password)
      onLogin(token)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Avtorizatsiya xatosi'
      setError(msg.includes('401') || msg.includes('403') ? "Login yoki parol noto'g'ri" : msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fabric-bg min-h-screen flex items-center justify-center p-4">
      <div className="fixed top-0 left-0 w-64 h-64 opacity-20 pointer-events-none">
        <svg viewBox="0 0 200 200" fill="none"><path d="M0 0 L200 0 L0 200 Z" fill="#b5714e" opacity="0.3"/><path d="M0 0 L120 0 L0 120 Z" fill="#b5714e" opacity="0.2"/></svg>
      </div>
      <div className="fixed bottom-0 right-0 w-64 h-64 opacity-20 pointer-events-none rotate-180">
        <svg viewBox="0 0 200 200" fill="none"><path d="M0 0 L200 0 L0 200 Z" fill="#b5714e" opacity="0.3"/></svg>
      </div>

      <div className="w-full max-w-sm animate-fade-up">
        <div className="text-center mb-10">
          <div className="w-16 h-16 rounded-2xl overflow-hidden mb-4 mx-auto">
            <img src="/logo.jpg" alt="Comfort Textile" className="w-full h-full object-cover" />
          </div>
          <h1 className="text-3xl font-semibold text-[#2a2420] tracking-tight mb-1"
            style={{ fontFamily: '"Playfair Display", Georgia, serif' }}>
            Comfort Textile
          </h1>
          <p className="text-sm text-[#7d6a5a]">Tahlil paneli</p>
        </div>

        <div className="bg-white/70 backdrop-blur-sm rounded-2xl card-shadow border border-[#dfd1b8] p-8">
          <p className="text-xs font-medium text-[#7d6a5a] uppercase tracking-widest mb-6">
            MoySklad orqali kirish
          </p>

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
            <div>
              <label htmlFor="ms-login" className="block text-xs font-medium text-[#3d3530] mb-1.5">Login</label>
              <input
                id="ms-login"
                type="text"
                value={login}
                onChange={e => setLogin(e.target.value)}
                placeholder="example@company.com"
                autoComplete="off"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd1b8] bg-[#faf8f5] text-[#2a2420] text-sm placeholder:text-[#bda07a] focus:outline-none focus:border-[#b5714e] focus:ring-2 focus:ring-[#b5714e]/15 transition-all"
              />
            </div>

            <div>
              <label htmlFor="ms-password" className="block text-xs font-medium text-[#3d3530] mb-1.5">Parol</label>
              <input
                id="ms-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#dfd1b8] bg-[#faf8f5] text-[#2a2420] text-sm placeholder:text-[#bda07a] focus:outline-none focus:border-[#b5714e] focus:ring-2 focus:ring-[#b5714e]/15 transition-all"
              />
            </div>

            {error && (
              <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !login || !password}
              className="w-full mt-2 py-2.5 px-4 rounded-lg bg-[#2a2420] text-[#f5f0e8] text-sm font-medium tracking-wide hover:bg-[#3d3530] active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                  Tekshirilmoqda...
                </>
              ) : 'Kirish'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-[#bda07a] mt-6">
          Ma'lumotlar faqat brauzeringizda saqlanadi
        </p>
      </div>
    </div>
  )
}
