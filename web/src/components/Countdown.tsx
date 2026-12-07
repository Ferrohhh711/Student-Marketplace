import { useNow } from '../lib/hooks'
import { shortTimeLeft, timeLeft } from '../lib/format'

const URGENT_MS = 15 * 60 * 1000
const SNIPE_MS = 2 * 60 * 1000

export function urgency(expiresAt: string, now: number) {
  const ms = new Date(expiresAt).getTime() - now
  if (ms <= 0) return 'ended'
  if (ms <= SNIPE_MS) return 'snipe'
  if (ms <= URGENT_MS) return 'urgent'
  return 'calm'
}

export function CountdownPill({ expiresAt, ended }: { expiresAt: string; ended?: boolean }) {
  const now = useNow()
  const state = ended ? 'ended' : urgency(expiresAt, now)
  return (
    <span className={`cd-pill cd-pill--${state} num`}>
      <span className="cd-pill__dot" />
      {state === 'ended' ? 'Ended' : shortTimeLeft(expiresAt, now)}
    </span>
  )
}

export function CountdownBig({ expiresAt }: { expiresAt: string }) {
  const now = useNow()
  const t = timeLeft(expiresAt, now)
  const state = urgency(expiresAt, now)
  const hours = t.days * 24 + t.hours
  const parts: [string, number][] = [['hrs', hours], ['min', t.minutes], ['sec', t.seconds]]
  return (
    <div className={`cd-big cd-big--${state}`} role="timer" aria-label={`Ends in ${shortTimeLeft(expiresAt, now)}`}>
      {parts.map(([label, v]) => (
        <div key={label} className="cd-big__cell">
          <span className="cd-big__value num">{String(v).padStart(2, '0')}</span>
          <span className="cd-big__label">{label}</span>
        </div>
      ))}
    </div>
  )
}

// Thin bar that drains over the 48 hours of an auction.
export function DrainBar({ createdAt, expiresAt }: { createdAt: string; expiresAt: string }) {
  const now = useNow(5000)
  const start = new Date(createdAt).getTime()
  const end = new Date(expiresAt).getTime()
  const left = Math.min(1, Math.max(0, (end - now) / Math.max(1, end - start)))
  return <div className="drain" aria-hidden="true"><span style={{ transform: `scaleX(${left})` }} /></div>
}
