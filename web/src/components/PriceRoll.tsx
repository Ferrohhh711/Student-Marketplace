import { useEffect, useRef, useState } from 'react'

// A price that "rolls" its digits and flashes when it changes. Used for live bids.
export function PriceRoll({ value, className = '' }: { value: number; className?: string }) {
  const prev = useRef(value)
  const [bump, setBump] = useState(0)
  useEffect(() => {
    if (prev.current !== value) setBump(b => b + 1)
    prev.current = value
  }, [value])
  const text = Math.round(value).toLocaleString('en-KE')
  return (
    <span className={`price-roll num ${bump ? 'price-roll--flash' : ''} ${className}`} key={bump} aria-live="polite">
      <span className="price-roll__cur">KES</span>
      {text.split('').map((ch, i) => (
        <span key={`${bump}-${i}`} className="price-roll__digit" style={{ animationDelay: `${i * 28}ms` }}>{ch}</span>
      ))}
    </span>
  )
}
