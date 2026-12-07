import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useSocketEvent } from '../lib/socket'
import { categoryTone, kes, shortTimeLeft } from '../lib/format'
import { useNow } from '../lib/hooks'
import type { Activity, Item } from '../lib/types'

type Entry = { key: string; itemId: string; name: string; tone: string; amount: number; who?: string; expiresAt: string; fresh?: boolean }

// A scrolling strip of what's happening right now. Starts with the auctions
// closest to ending, and live bids from anywhere on the site jump to the front.
export function LiveTicker({ seed }: { seed: Item[] }) {
  const now = useNow(1000)
  const [live, setLive] = useState<Entry[]>([])
  useSocketEvent<Activity>('activity', a => {
    setLive(list => [{
      key: `${a.itemId}-${a.at}`, itemId: a.itemId, name: a.name, tone: categoryTone[a.category],
      amount: a.amount, who: a.bidder, expiresAt: a.expiresAt, fresh: true,
    }, ...list].slice(0, 6))
  })
  const base: Entry[] = seed.map(i => ({ key: i._id, itemId: i._id, name: i.name, tone: categoryTone[i.category], amount: i.price, expiresAt: i.expiresAt }))
  const entries = [...live, ...base.filter(b => !live.some(l => l.itemId === b.itemId))]
  if (!entries.length) return null
  const loop = [...entries, ...entries] // duplicated so the marquee wraps seamlessly

  return (
    <div className="ticker" aria-label="Live auction activity">
      <span className="ticker__label"><span className="pulse" /> Live floor</span>
      <div className="ticker__track">
        <div className="ticker__rail" style={{ animationDuration: `${Math.max(30, entries.length * 7)}s` }}>
          {loop.map((e, i) => (
            <Link key={`${e.key}-${i}`} to={`/items/${e.itemId}`} className={`ticker__item tone-${e.tone} ${e.fresh ? 'is-fresh' : ''}`} tabIndex={i >= entries.length ? -1 : 0}>
              <span className="ticker__swatch" />
              <span className="ticker__name">{e.name}</span>
              <span className="ticker__amt num">{kes(e.amount)}</span>
              <span className="ticker__meta num">{e.who ? `${e.who} just bid` : shortTimeLeft(e.expiresAt, now) + ' left'}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
