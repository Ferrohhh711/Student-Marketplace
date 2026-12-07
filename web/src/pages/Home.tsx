import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ArrowRight, Handshake, Search, ShieldCheck, Zap } from 'lucide-react'
import { api } from '../lib/api'
import { CATEGORIES, type Category, type ItemPage } from '../lib/types'
import { categoryTone, kes } from '../lib/format'
import { useDebounced } from '../lib/hooks'
import { useSocketEvent } from '../lib/socket'
import { CardSkeleton, ItemCard } from '../components/ItemCard'
import { LiveTicker } from '../components/LiveTicker'
import { CountdownPill } from '../components/Countdown'
import { Empty } from '../components/Empty'
import { useAtmosphere } from '../components/Atmosphere'

const SORTS = [['ending-soon', 'Ending soon'], ['newest', 'Just listed'], ['price-asc', 'Lowest price'], ['price-desc', 'Highest price']] as const

export function Home() {
  useAtmosphere()
  const [category, setCategory] = useState<Category | ''>('')
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('ending-soon')
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim(), 300)

  const featured = useQuery({ queryKey: ['items', 'featured'], queryFn: () => api<ItemPage>('/items?sort=ending-soon&limit=8') })

  const list = useInfiniteQuery({
    queryKey: ['items', { category, sort, q }],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ sort, page: String(pageParam), limit: '12' })
      if (category) params.set('category', category)
      if (q.length >= 2) params.set('search', q)
      return api<ItemPage>(`/items?${params}`)
    },
    initialPageParam: 1,
    getNextPageParam: last => (last.page < last.totalPages ? last.page + 1 : undefined),
  })

  // Any bid anywhere: refresh the grid quietly so prices stay true.
  useSocketEvent('activity', () => { list.refetch(); featured.refetch() })

  const items = list.data?.pages.flatMap(p => p.items) ?? []
  const total = list.data?.pages[0]?.total ?? 0
  const hero = featured.data?.items.slice(0, 3) ?? []

  return (
    <>
      <section className="hero">
        <div className="hero__copy">
          <p className="eyebrow hero__eyebrow"><span className="pulse" /> {featured.data ? `${featured.data.total} lots live across Nairobi` : 'Live across Nairobi'}</p>
          <h1 className="hero__title">
            Good furniture<br />deserves a <span className="serif hero__accent">second semester.</span>
          </h1>
          <p className="hero__lede">
            Bid on what students leave behind: sofas, desks, beds and fridges, from Juja to Kilimani.
            48-hour auctions, live prices, and every buyer is a verified phone number.
          </p>
          <div className="hero__cta">
            <a href="#browse" className="btn btn--molten btn--lg">Start bidding <ArrowRight size={18} /></a>
            <Link to="/sell" className="btn btn--glass btn--lg">Sell your stuff</Link>
          </div>
          <ul className="hero__promises">
            <li><Zap size={15} /> Prices move live</li>
            <li><ShieldCheck size={15} /> Verified phone numbers</li>
            <li><Handshake size={15} /> No-show protection</li>
          </ul>
        </div>

        <div className="hero__stack" aria-hidden={hero.length === 0}>
          {hero.map((item, i) => (
            <Link key={item._id} to={`/items/${item._id}`} className={`hero__lot hero__lot--${i} tone-${categoryTone[item.category]}`}>
              <div className="hero__lot-glow" />
              <img src={item.images[0]} alt={item.name} />
              <div className="hero__lot-info">
                <span className="hero__lot-name">{item.name}</span>
                <span className="hero__lot-row"><span className="num">{kes(item.price)}</span><CountdownPill expiresAt={item.expiresAt} /></span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {featured.data && <LiveTicker seed={featured.data.items} />}

      <section id="browse" className="browse">
        <div className="browse__head">
          <h2 className="section-title">On the floor <span className="section-count num">{total}</span></h2>
          <label className="search">
            <Search size={18} />
            <span className="visually-hidden">Search</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search sofas, desks, Madaraka…" maxLength={60} />
          </label>
        </div>

        <div className="filters">
          <div className="chips" role="radiogroup" aria-label="Category">
            <button role="radio" aria-checked={!category} className={`chip ${!category ? 'is-on' : ''}`} onClick={() => setCategory('')}>Everything</button>
            {CATEGORIES.map(c => (
              <button key={c} role="radio" aria-checked={category === c} className={`chip tone-${categoryTone[c]} ${category === c ? 'is-on' : ''}`} onClick={() => setCategory(category === c ? '' : c)}>
                <span className="chip__dot" />{c}
              </button>
            ))}
          </div>
          <label className="select">
            <span className="visually-hidden">Sort by</span>
            <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}>
              {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
        </div>

        {list.isLoading ? (
          <div className="grid">{Array.from({ length: 6 }).map((_, i) => <CardSkeleton key={i} />)}</div>
        ) : items.length === 0 ? (
          <Empty title={q ? `Nothing matches “${q}”` : 'The floor is quiet'} action={<Link className="btn btn--glass" to="/sell">List the first one</Link>}>
            {q ? 'Try a different word or clear the category.' : 'No live auctions in this category right now.'}
          </Empty>
        ) : (
          <div className="grid">{items.map((item, i) => <ItemCard key={item._id} item={item} index={i} />)}</div>
        )}

        {list.hasNextPage && (
          <div className="more">
            <button className="btn btn--glass" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
              {list.isFetchingNextPage ? 'Loading…' : 'Show more lots'}
            </button>
          </div>
        )}
      </section>
    </>
  )
}
