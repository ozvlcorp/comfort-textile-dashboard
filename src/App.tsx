import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppContext, defaultInterval } from './context/AppContext'
import type { CurrencyRate, DateRange } from './api/moysklad'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import DayPage from './pages/DayPage'
import CounterpartyPage from './pages/CounterpartyPage'
import StockPage from './pages/StockPage'

const STORAGE_KEY = 'ct_token'

function App() {
  const [token, setToken] = useState<string | null>(null)
  const [currencies, setCurrencies] = useState<CurrencyRate[]>([])
  const [interval, setInterval] = useState<DateRange>(defaultInterval)

  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY)
    if (saved) setToken(saved)
  }, [])

  function handleLogin(accessToken: string) {
    sessionStorage.setItem(STORAGE_KEY, accessToken)
    setToken(accessToken)
  }

  function handleLogout() {
    sessionStorage.removeItem(STORAGE_KEY)
    setToken(null)
  }

  useEffect(() => {
    function handleSessionExpired() { handleLogout() }
    window.addEventListener('ms:session-expired', handleSessionExpired)
    return () => window.removeEventListener('ms:session-expired', handleSessionExpired)
  }, [])

  if (!token) {
    return <LoginPage onLogin={handleLogin} />
  }

  return (
    <AppContext.Provider value={{ token, onLogout: handleLogout, currencies, setCurrencies, interval, setInterval }}>
      <HashRouter>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/today" element={<DayPage mode="today" />} />
          <Route path="/yesterday" element={<DayPage mode="yesterday" />} />
          <Route path="/interval" element={<DayPage mode="interval" />} />
          <Route path="/counterparty" element={<CounterpartyPage />} />
          <Route path="/stock" element={<StockPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </HashRouter>
    </AppContext.Provider>
  )
}

export default App
