import type { ComponentType, ReactNode } from 'react'
import { Skeleton } from './Skeleton'

export function StatCard({
  title, color, icon: Icon, iconColor, loading, error, onClick, children
}: {
  title: string
  color: string
  icon: ComponentType<{ size?: number; className?: string }>
  iconColor: string
  loading: boolean
  error?: string
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <div
      className={`bg-white/75 backdrop-blur-sm rounded-xl border border-[#dfd1b8] overflow-hidden card-shadow ${onClick ? 'cursor-pointer hover:-translate-y-0.5 transition-transform' : ''}`}
      style={{ borderTop: `4px solid ${color}` }}
      onClick={onClick}
    >
      <div className="p-6">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-bold tracking-widest uppercase" style={{ color }}>{title}</span>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: `${color}18` }}>
            <Icon size={20} className={iconColor} />
          </div>
        </div>
        {error ? (
          <p className="text-xs text-red-500">{error}</p>
        ) : loading ? (
          <div className="space-y-2.5"><Skeleton className="h-8 w-32" /><Skeleton className="h-4 w-24" /></div>
        ) : children}
      </div>
    </div>
  )
}
