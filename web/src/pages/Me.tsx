import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut, Trophy } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { useLogout, useMe } from '../lib/auth'
import { kes, memberSince, prettyPhone } from '../lib/format'
import { useToast } from '../lib/toast'
import type { Item, Me as MeType, MyBidItem } from '../lib/types'
import { CardSkeleton, ItemCard } from '../components/ItemCard'
import { Empty } from '../components/Empty'

const TABS = [['bidding', 'Bidding'], ['won', 'Won'], ['selling', 'Selling'], ['saved', 'Saved'], ['account', 'Account']] as const
type Tab = (typeof TABS)[number][0]

export function Me() {
  const { data: me } = useMe()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'bidding'
  if (!me) return null

  return (
    <div className="page me">
      <header className="page-head me__head">
        <span className="avatar avatar--xl">{me.name.split(' ').map(p => p[0]).slice(0, 2).join('')}</span>
        <div>
          <p className="eyebrow">{me.location || 'Nairobi'} · since {memberSince(me.createdAt)}</p>
          <h1>Hey {me.name.split(' ')[0]}<span className="serif">.</span></h1>
        </div>
      </header>

      <div className="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'is-on' : ''} onClick={() => setParams({ tab: key }, { replace: true })}>{label}</button>
        ))}
      </div>

      {tab === 'bidding' && <Bidding />}
      {tab === 'won' && <Won />}
      {tab === 'selling' && <Selling />}
      {tab === 'saved' && <Saved />}
      {tab === 'account' && <Account me={me} />}
    </div>
  )
}

function Grid({ loading, items, empty }: { loading: boolean; items: React.ReactNode[]; empty: React.ReactNode }) {
  if (loading) return <div className="grid">{Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}</div>
  return items.length ? <div className="grid">{items}</div> : <>{empty}</>
}

function Bidding() {
  const { data, isLoading } = useQuery({ queryKey: ['my-bids'], queryFn: () => api<MyBidItem[]>('/bids/mine') })
  const live = (data ?? []).filter(i => i.status === 'active')
  return (
    <Grid loading={isLoading}
      items={live.map((i, n) => (
        <ItemCard key={i._id} item={i} index={n} badge={i.winning
          ? <span className="flag flag--lead">Leading · your bid {kes(i.myTopBid)}</span>
          : <span className="flag flag--out">Outbid · yours was {kes(i.myTopBid)}</span>} />
      ))}
      empty={<Empty title="No live bids" action={<Link to="/" className="btn btn--glass">Find something</Link>}>Bids you place show up here, with whether you're winning.</Empty>} />
  )
}

function Won() {
  const { data, isLoading } = useQuery({ queryKey: ['won'], queryFn: () => api<Item[]>('/items/won') })
  return (
    <Grid loading={isLoading}
      items={(data ?? []).map((i, n) => (
        <ItemCard key={i._id} item={i} index={n} badge={i.collectedAt
          ? <span className="flag flag--lead"><Trophy size={12} /> Collected</span>
          : i.committedAt ? <span className="flag flag--lead">Confirmed · arrange pickup</span>
          : <span className="flag flag--hot">{i.secondChance ? 'Second chance · confirm' : 'Confirm within 24h'}</span>} />
      ))}
      empty={<Empty title="Nothing won yet">When an auction you lead closes, it lands here. Confirm within 24 hours that you'll collect it.</Empty>} />
  )
}

function Selling() {
  const { data, isLoading } = useQuery({ queryKey: ['mine'], queryFn: () => api<Item[]>('/items/mine') })
  const label = (i: Item) => i.status === 'active' ? null
    : i.status === 'sold' ? <span className={`flag ${i.committedAt ? 'flag--lead' : 'flag--hot'}`}>{i.collectedAt ? 'Sold · collected' : i.committedAt ? 'Sold · buyer confirmed' : 'Sold · awaiting buyer'}</span>
    : <span className="flag">Ended · no bids</span>
  return (
    <Grid loading={isLoading}
      items={(data ?? []).map((i, n) => <ItemCard key={i._id} item={i} index={n} badge={label(i)} />)}
      empty={<Empty title="You haven't listed anything" action={<Link to="/sell" className="btn btn--molten">Sell something</Link>}>Moving out? Your old desk is someone's exam-season upgrade.</Empty>} />
  )
}

function Saved() {
  const { data, isLoading } = useQuery({ queryKey: ['favorites'], queryFn: () => api<Item[]>('/favorites') })
  return (
    <Grid loading={isLoading}
      items={(data ?? []).map((i, n) => <ItemCard key={i._id} item={i} index={n} />)}
      empty={<Empty title="No saved lots">Tap the heart on any lot to keep an eye on it.</Empty>} />
  )
}

function Account({ me }: { me: MeType }) {
  const qc = useQueryClient()
  const toast = useToast()
  const logout = useLogout()
  const [name, setName] = useState(me.name)
  const [location, setLocation] = useState(me.location)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')

  const save = useMutation({
    mutationFn: () => api('/auth/me', { method: 'PATCH', body: { name, location } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['me'] }); toast({ tone: 'good', text: 'Profile saved' }) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })
  const changePw = useMutation({
    mutationFn: () => api('/auth/change-password', { method: 'POST', body: { currentPassword: current, newPassword: next } }),
    onSuccess: () => { setCurrent(''); setNext(''); toast({ tone: 'good', text: 'Password changed. Other devices were signed out.' }) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })

  return (
    <div className="account">
      <form className="panel" onSubmit={e => { e.preventDefault(); save.mutate() }}>
        <h3>Profile</h3>
        <label className="field"><span className="field__label">Name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={80} /></label>
        <label className="field"><span className="field__label">Area</span><input value={location} onChange={e => setLocation(e.target.value)} maxLength={80} /></label>
        <p className="fine">Phone: <span className="num">{prettyPhone(me.phone)}</span> (verified). Only shown to signed-in buyers on your listings.</p>
        <p className={`standing ${me.canBid ? (me.strikes ? 'standing--warn' : '') : 'standing--blocked'}`}>
          {!me.canBid ? 'Bidding paused: 2 strikes in the last 6 months.'
            : me.strikes ? `1 strike in the last 6 months. One more pauses bidding.`
            : 'Good standing. No strikes.'}
        </p>
        <button className="btn btn--glass" disabled={save.isPending}>Save profile</button>
      </form>

      <form className="panel" onSubmit={e => { e.preventDefault(); changePw.mutate() }}>
        <h3>Password</h3>
        <label className="field"><span className="field__label">Current password</span><input type="password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.target.value)} /></label>
        <label className="field"><span className="field__label">New password</span><input type="password" autoComplete="new-password" value={next} onChange={e => setNext(e.target.value)} /></label>
        <button className="btn btn--glass" disabled={changePw.isPending || !current || next.length < 8}>Change password</button>
      </form>

      <div className="panel">
        <h3>Sessions</h3>
        <p className="fine">Lost a phone or used a friend's laptop? Sign out everywhere.</p>
        <div className="panel__row">
          <button className="btn btn--glass" onClick={() => logout.mutate(false)}><LogOut size={16} /> Sign out</button>
          <button className="btn btn--ghost-danger" onClick={() => logout.mutate(true)}>Sign out on all devices</button>
        </div>
      </div>
    </div>
  )
}
