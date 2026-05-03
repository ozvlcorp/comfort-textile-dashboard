export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`inline-block bg-[#ede4d4] rounded animate-pulse ${className}`} />
}
