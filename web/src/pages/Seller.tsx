import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { memberSince } from '../lib/format'
import type { Item, PublicUser } from '../lib/types'
import { ItemCard } from '../components/ItemCard'
import { Empty } from '../components/Empty'

export function Seller() {
  const { id = '' } = useParams()
  const { data, isLoading, error } = useQuery({ queryKey: ['seller', id], queryFn: () => api<{ user: PublicUser; items: Item[] }>(`/users/${id}`), retry: false })
  if (isLoading) return <div className="page"><div className="shimmer line" /></div>
  if (error || !data) return <div className="page"><Empty title="Seller not found" /></div>
  const live = data.items.filter(i => i.status === 'active')
  const sold = data.items.filter(i => i.status === 'sold')
  return (
    <div className="page">
      <header className="page-head me__head">
        <span className="avatar avatar--xl">{data.user.name.split(' ').map(p => p[0]).slice(0, 2).join('')}</span>
        <div>
          <p className="eyebrow">{data.user.location || 'Nairobi'} · since {memberSince(data.user.createdAt)} · {sold.length} sold</p>
          <h1>{data.user.name}</h1>
        </div>
      </header>
      <h2 className="section-title">Live lots <span className="section-count num">{live.length}</span></h2>
      {live.length ? <div className="grid">{live.map((i, n) => <ItemCard key={i._id} item={i} index={n} />)}</div> : <Empty title="Nothing live right now" />}
    </div>
  )
}

export function NotFound() {
  return <div className="page"><Empty title="Wrong turn">That page doesn't exist.</Empty></div>
}
