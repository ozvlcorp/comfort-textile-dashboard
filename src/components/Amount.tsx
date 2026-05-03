/** Splits integer into thousands groups; extracts decimal string */
export function splitAmount(n: number): { intParts: string[]; dec: string } {
  const abs = Math.abs(n)
  const full = abs.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const commaIdx = full.lastIndexOf(',')
  const intParts = full.slice(0, commaIdx).split('\u00a0')
  return { intParts, dec: full.slice(commaIdx) }
}

export function Amount({
  value, currency, size = 'base', className = ''
}: {
  value: number
  currency?: string
  size?: 'sm' | 'base' | 'lg' | '2xl'
  className?: string
}) {
  const neg = value < 0
  const { intParts, dec } = splitAmount(value)
  const sizes = { sm: 'text-sm', base: 'text-base', lg: 'text-lg', '2xl': 'text-2xl' }
  const mainColor = neg ? 'text-red-500' : 'text-[#2a2420]'
  return (
    <span className={`font-mono ${sizes[size]} ${className}`}>
      {neg && <span className={mainColor}>−</span>}
      <span className={`font-semibold ${mainColor}`}>
        {intParts.flatMap((p, i) =>
          i === 0 ? [p] : [<span key={`s${i}`} className="text-[#d4c4a8] font-light select-none">.</span>, p]
        )}
      </span>
      <span className="text-[#bda07a] font-normal">{dec}</span>
      {currency && <span className="text-[#bda07a] font-normal text-[0.75em] ml-1">{currency}</span>}
    </span>
  )
}
