import { useState, useEffect, useRef } from 'react'
import { Package } from 'lucide-react'

const imgCache = new Map<string, string>()

export function ProductImage({ href, token }: { href: string | null; token: string }) {
  const [src, setSrc] = useState<string | null>(() => (href ? imgCache.get(href) ?? null : null))
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    if (!href || imgCache.has(href)) return
    fetch(href, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.blob() : null)
      .then(blob => {
        if (blob && blob.size > 0 && mounted.current) {
          const url = URL.createObjectURL(blob)
          imgCache.set(href, url)
          setSrc(url)
        }
      })
      .catch(() => {})
    return () => { mounted.current = false }
  }, [href, token])

  if (!src) {
    return (
      <div className="w-10 h-10 rounded-lg bg-[#f0e8dc] flex items-center justify-center flex-shrink-0">
        <Package size={15} className="text-[#bda07a]" />
      </div>
    )
  }
  return <img src={src} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
}
