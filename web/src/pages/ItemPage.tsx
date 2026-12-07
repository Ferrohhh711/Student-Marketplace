import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, BadgeCheck, Eye, Heart, MapPin, MessageCircle, Phone, Repeat2, ShieldAlert, Trash2, Trophy } from 'lucide-react'
import { api, ApiError, errorMessage } from '../lib/api'
import { useFavorites, useMe } from '../lib/auth'
import { useSocketEvent, useWatchItem } from '../lib/socket'
import { ago, categoryTone, kes, lotNumber, memberSince, prettyPhone } from '../lib/format'
import { useNow } from '../lib/hooks'
import { useToast } from '../lib/toast'
import type { BidEntry, Item, LiveBid } from '../lib/types'
import { CountdownBig, urgency } from '../components/Countdown'
import { PriceRoll } from '../components/PriceRoll'
import { TONE_COLOURS, useAtmosphere } from '../components/Atmosphere'
import { HandoverPanel } from '../components/HandoverPanel'
import { Empty } from '../components/Empty'

export function ItemPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const toast = useToast()
  const { data: me } = useMe()
  const item = useQuery({ queryKey: ['item', id], queryFn: () => api<Item>(`/items/${id}`), retry: false })
  const bids = useQuery({ queryKey: ['bids', id], queryFn: () => api<BidEntry[]>(`/items/${id}/bids`) })

  const tone = item.data ? categoryTone[item.data.category] : 'sunset'
  useAtmosphere(TONE_COLOURS[tone])
  useWatchItem(id)

  // A bid arrived over the live connection: patch the page in place.
  const [flash, setFlash] = useState<BidEntry | null>(null)
  useSocketEvent<LiveBid>('bid', ({ item: upd, bid }) => {
    if (upd._id !== id) return
    qc.setQueryData<Item>(['item', id], old => old && {
      ...old, price: upd.price, bidCount: upd.bidCount, minNextBid: upd.minNextBid, expiresAt: upd.expiresAt,
    })
    qc.invalidateQueries({ queryKey: ['item', id] }) // re-check "am I leading?" with the server
    qc.setQueryData<BidEntry[]>(['bids', id], old => [bid, ...(old ?? []).filter(b => b._id !== bid._id)])
    setFlash(bid)
    if (upd.extended) toast({ tone: 'hot', text: 'Late bid! The clock just reset to 2 minutes.' })
  })
  useSocketEvent<{ _id: string }>('closed', c => { if (c._id === id) qc.invalidateQueries({ queryKey: ['item', id] }) })
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 2400); return () => clearTimeout(t) }, [flash])

  const [photo, setPhoto] = useState(0)

  if (item.isLoading) return <div className="page"><div className="item-skeleton shimmer" /></div>
  if (item.error || !item.data) {
    return <div className="page"><Empty title="This lot doesn't exist" action={<Link className="btn btn--glass" to="/">Back to the floor</Link>}>It may have been removed by the seller.</Empty></div>
  }
  const it = item.data
  const isSeller = me?._id === it.seller._id
  const isWinner = Boolean(me && it.winner === me._id)

  return (
    <div className={`page item-page tone-${tone}`}>
      <Link to="/" className="back"><ArrowLeft size={16} /> All lots</Link>

      <div className="item-layout">
        <section className="gallery">
          <div className="gallery__main">
            <div className="gallery__aura" aria-hidden="true" />
            <img src={it.images[photo]} alt={it.name} />
            <span className="gallery__lot num">LOT {lotNumber(it._id)}</span>
          </div>
          {it.images.length > 1 && (
            <div className="gallery__thumbs">
              {it.images.map((src, i) => (
                <button key={src} className={i === photo ? 'is-on' : ''} onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1}`}><img src={src} alt="" /></button>
              ))}
            </div>
          )}

          <div className="item-details">
            <p className="eyebrow">{it.category} · {it.condition}</p>
            <h1 className="item-title">{it.name}</h1>
            <p className="item-facts">
              <span><MapPin size={15} /> {it.location}</span>
              <span><Eye size={15} /> {it.views} views</span>
              {it.tradeIn && <span className="tag"><Repeat2 size={14} /> Open to trade-ins</span>}
            </p>
            {it.description && <p className="item-desc">{it.description}</p>}
          </div>

          <SellerCard item={it} signedIn={Boolean(me)} isSeller={isSeller} />
        </section>

        <aside className="console-wrap">
          <div className="console">
            <BidConsole item={it} flash={flash} isSeller={isSeller} signedIn={Boolean(me)} canBid={me?.canBid ?? true} />
            {it.status === 'sold' && (isWinner || isSeller) && <HandoverPanel item={it} role={isWinner ? 'winner' : 'seller'} />}
            <BidHistory bids={bids.data ?? []} highlight={flash?._id} />
          </div>
        </aside>
      </div>
    </div>
  )
}

function BidConsole({ item, flash, isSeller, signedIn, canBid }: { item: Item; flash: BidEntry | null; isSeller: boolean; signedIn: boolean; canBid: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const now = useNow()
  const state = item.status !== 'active' ? 'ended' : urgency(item.expiresAt, now)
  const [amount, setAmount] = useState('')
  const [confirming, setConfirming] = useState<number | null>(null)
  const [error, setError] = useState('')

  const quick = useMemo(() => {
    const m = item.minNextBid
    const step = m >= 10000 ? 500 : 200
    return [m, m + step, m + step * 3]
  }, [item.minNextBid])

  const place = useMutation({
    mutationFn: (value: number) => api<{ item: Item }>(`/items/${item._id}/bids`, { method: 'POST', body: { amount: value } }),
    onSuccess: (_, value) => {
      setConfirming(null)
      setAmount('')
      setError('')
      qc.setQueryData<Item>(['item', item._id], old => old && { ...old, youAreHighestBidder: true })
      qc.invalidateQueries({ queryKey: ['item', item._id] })
      qc.invalidateQueries({ queryKey: ['my-bids'] })
      toast({ tone: 'good', text: `You're leading at ${kes(value)}` })
    },
    onError: err => {
      setConfirming(null)
      setError(errorMessage(err))
      if (err instanceof ApiError && err.status === 409) qc.invalidateQueries({ queryKey: ['item', item._id] })
    },
  })

  const ask = (value: number) => {
    setError('')
    if (!signedIn) return navigate(`/signin?next=/items/${item._id}`)
    if (!Number.isInteger(value) || value < item.minNextBid) return setError(`Bid at least ${kes(item.minNextBid)}`)
    setConfirming(value)
  }

  const statusLabel = { calm: 'Live', urgent: 'Ending soon', snipe: 'Final moments', ended: item.status === 'sold' ? 'Sold' : 'Ended' }[state]

  return (
    <div className={`bid-console bid-console--${state}`}>
      <div className="bid-console__top">
        <span className={`status status--${state}`}><span className="status__dot" />{statusLabel}</span>
        <span className="bid-console__count">{item.bidCount} bid{item.bidCount === 1 ? '' : 's'}</span>
      </div>

      <p className="bid-console__label">{item.status === 'sold' ? 'Winning bid' : item.bidCount ? 'Current bid' : 'Starting price'}</p>
      <div className="bid-console__price-wrap">
        <PriceRoll value={item.price} className="bid-console__price" />
        {flash && <span className="bid-console__flash num">+ {flash.bidder} just bid</span>}
      </div>

      {item.youAreHighestBidder && item.status === 'active' && (
        <p className="leading"><BadgeCheck size={16} /> You're the highest bidder</p>
      )}

      {item.status === 'active' ? (
        <>
          <CountdownBig expiresAt={item.expiresAt} />
          {state === 'snipe' && <p className="snipe-note">Any bid now adds 2 minutes, so everyone gets a fair last word.</p>}

          {isSeller ? (
            <p className="console-note">This is your listing. You'll be notified of every bid.</p>
          ) : !canBid ? (
            <p className="console-note">Bidding is paused on your account after two missed collections. It reopens 6 months after your first strike.</p>
          ) : item.youAreHighestBidder ? (
            <p className="console-note">Sit tight. We'll alert you instantly if someone outbids you.</p>
          ) : confirming ? (
            <div className="confirm">
              <p>Place a bid of <strong className="num">{kes(confirming)}</strong>?<br /><small>If you win, you'll have 24 hours to confirm you'll collect it.</small></p>
              <div className="confirm__actions">
                <button className="btn btn--glass" onClick={() => setConfirming(null)}>Cancel</button>
                <button className="btn btn--molten" disabled={place.isPending} onClick={() => place.mutate(confirming)}>
                  {place.isPending ? 'Placing…' : 'Confirm bid'}
                </button>
              </div>
            </div>
          ) : (
            <div className="bid-form">
              <div className="quick-bids">
                {quick.map(v => <button key={v} className="quick-bid num" onClick={() => ask(v)}>{kes(v)}</button>)}
              </div>
              <form className="custom-bid" onSubmit={e => { e.preventDefault(); ask(Number(amount)) }}>
                <label className="visually-hidden" htmlFor="bid-amt">Your bid in shillings</label>
                <span className="custom-bid__cur">KES</span>
                <input id="bid-amt" className="num" inputMode="numeric" placeholder={item.minNextBid.toLocaleString('en-KE')}
                  value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, '').slice(0, 8))} />
                <button className="btn btn--molten" type="submit">{signedIn ? 'Bid' : 'Sign in to bid'}</button>
              </form>
              <p className="console-hint num">Next bid: at least {kes(item.minNextBid)}</p>
            </div>
          )}
          {error && <p className="field__error" role="alert">{error}</p>}
        </>
      ) : (
        <p className="console-note">
          {item.status === 'sold' ? <><Trophy size={16} /> This auction has closed.</> : 'This auction ended with no bids.'}
        </p>
      )}
    </div>
  )
}

function BidHistory({ bids, highlight }: { bids: BidEntry[]; highlight?: string }) {
  const now = useNow(15000)
  return (
    <div className="history">
      <p className="eyebrow">Bid history</p>
      {bids.length === 0 ? <p className="history__empty">No bids yet. The first bid sets the pace.</p> : (
        <ol>
          {bids.map((b, i) => (
            <li key={b._id} className={`${i === 0 ? 'is-top' : ''} ${b._id === highlight ? 'is-new' : ''}`}>
              <span className="history__who">{b.bidder}</span>
              <span className="history__amt num">{kes(b.amount)}</span>
              <span className="history__when">{ago(b.createdAt, now)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function SellerCard({ item, signedIn, isSeller }: { item: Item; signedIn: boolean; isSeller: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const qc = useQueryClient()
  const { isSaved, toggle } = useFavorites()
  const [showPhone, setShowPhone] = useState(false)
  const [composing, setComposing] = useState(false)
  const [text, setText] = useState('')
  const send = useMutation({
    mutationFn: () => api<{ conversationId: string }>('/conversations', { method: 'POST', body: { itemId: item._id, body: text } }),
    onSuccess: r => { qc.invalidateQueries({ queryKey: ['conversations'] }); navigate(`/messages/${r.conversationId}`) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })
  const remove = useMutation({
    mutationFn: () => api(`/items/${item._id}`, { method: 'DELETE' }),
    onSuccess: () => { toast({ tone: 'info', text: 'Listing deleted' }); qc.invalidateQueries({ queryKey: ['items'] }); navigate('/me') },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })
  const phone = item.sellerContact?.phone

  return (
    <div className="seller">
      <Link to={`/sellers/${item.seller._id}`} className="seller__who">
        <span className="avatar avatar--lg">{item.seller.name.split(' ').map(p => p[0]).slice(0, 2).join('')}</span>
        <span>
          <strong>{item.seller.name}</strong>
          <small>{item.seller.location || 'Nairobi'} · on Mnada since {memberSince(item.seller.createdAt)}</small>
        </span>
      </Link>

      {isSeller ? (
        <div className="seller__actions">
          {item.bidCount === 0 && item.status === 'active' && (
            <button className="btn btn--ghost-danger btn--sm" disabled={remove.isPending}
              onClick={() => { if (confirm('Delete this listing? This cannot be undone.')) remove.mutate() }}>
              <Trash2 size={15} /> Delete listing
            </button>
          )}
        </div>
      ) : !signedIn ? (
        <p className="seller__note"><Link to={`/signin?next=/items/${item._id}`}>Sign in</Link> to message the seller or see their number.</p>
      ) : (
        <>
          <div className="seller__actions">
            <button className="btn btn--glass btn--sm" onClick={() => setComposing(c => !c)}><MessageCircle size={15} /> Message</button>
            {phone && (showPhone ? (
              <a className="btn btn--glass btn--sm num" href={`tel:+${phone}`}><Phone size={15} /> {prettyPhone(phone)}</a>
            ) : (
              <button className="btn btn--glass btn--sm" onClick={() => setShowPhone(true)}><Phone size={15} /> Show number</button>
            ))}
            <button className={`btn btn--glass btn--sm ${isSaved(item._id) ? 'is-saved' : ''}`} onClick={() => toggle(item._id)} aria-pressed={isSaved(item._id)}>
              <Heart size={15} fill={isSaved(item._id) ? 'currentColor' : 'none'} /> {isSaved(item._id) ? 'Saved' : 'Save'}
            </button>
          </div>
          {composing && (
            <form className="composer" onSubmit={e => { e.preventDefault(); if (text.trim()) send.mutate() }}>
              <textarea autoFocus rows={3} maxLength={1000} value={text} onChange={e => setText(e.target.value)} placeholder={`Hi ${item.seller.name.split(' ')[0]}, is it still available?`} />
              <button className="btn btn--molten btn--sm" disabled={!text.trim() || send.isPending}>Send</button>
            </form>
          )}
          <p className="seller__safety"><ShieldAlert size={14} /> Meet in a public place and inspect the item before paying the balance.</p>
        </>
      )}
    </div>
  )
}
