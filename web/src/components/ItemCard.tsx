import { Link } from 'react-router-dom'
import { Heart, MapPin } from 'lucide-react'
import type { Item } from '../lib/types'
import { categoryTone, kes, lotNumber } from '../lib/format'
import { useFavorites } from '../lib/auth'
import { CountdownPill, DrainBar } from './Countdown'

export function ItemCard({ item, badge, index = 0 }: { item: Item; badge?: React.ReactNode; index?: number }) {
  const { isSaved, toggle, signedIn } = useFavorites()
  const saved = isSaved(item._id)
  const ended = item.status !== 'active'
  return (
    <article className={`card tone-${categoryTone[item.category]}`} style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}>
      <Link to={`/items/${item._id}`} className="card__media">
        <div className="card__aura" aria-hidden="true" />
        <img src={item.images[0]} alt="" loading="lazy" />
        <span className="card__lot num">LOT {lotNumber(item._id)}</span>
        <span className="card__timer"><CountdownPill expiresAt={item.expiresAt} ended={ended} /></span>
        {badge && <span className="card__badge">{badge}</span>}
      </Link>
      {signedIn && (
        <button className={`card__save ${saved ? 'is-saved' : ''}`} onClick={() => toggle(item._id)} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save'}>
          <Heart size={18} strokeWidth={2.2} fill={saved ? 'currentColor' : 'none'} />
        </button>
      )}
      <Link to={`/items/${item._id}`} className="card__body">
        <h3 className="card__title">{item.name}</h3>
        <p className="card__meta"><MapPin size={13} /> {item.location} <span aria-hidden="true">·</span> {item.condition.replace('Used - ', '')}</p>
        <div className="card__price-row">
          <span className="card__price num">{kes(item.price)}</span>
          <span className="card__bids">{item.bidCount ? `${item.bidCount} bid${item.bidCount > 1 ? 's' : ''}` : 'No bids yet'}</span>
        </div>
        {!ended && <DrainBar createdAt={item.createdAt} expiresAt={item.expiresAt} />}
      </Link>
    </article>
  )
}

export function CardSkeleton() {
  return (
    <div className="card card--skeleton" aria-hidden="true">
      <div className="card__media shimmer" />
      <div className="card__body"><div className="shimmer line" /><div className="shimmer line short" /></div>
    </div>
  )
}
