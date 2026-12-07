import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Handshake, Loader2, MessageCircle, Phone, Smartphone } from 'lucide-react'
import { api, ApiError, errorMessage } from '../lib/api'
import { kes, prettyPhone, shortTimeLeft } from '../lib/format'
import { useNow } from '../lib/hooks'
import { useSocketEvent } from '../lib/socket'
import { useMe } from '../lib/auth'
import { useToast } from '../lib/toast'
import type { AppConfig, Item, Payment } from '../lib/types'

export const useConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => api<AppConfig>('/config'), staleTime: Infinity })

// After the auction: what the winner or seller needs to do next.
export function HandoverPanel({ item, role }: { item: Item; role: 'winner' | 'seller' }) {
  if (item.collectedAt) {
    return (
      <div className="handover handover--done">
        <CheckCircle2 size={22} />
        <div><strong>Collected. Deal done.</strong><p>Thanks for keeping things moving on Mnada.</p></div>
      </div>
    )
  }
  return role === 'winner' ? <WinnerView item={item} /> : <SellerView item={item} />
}

function WinnerView({ item }: { item: Item }) {
  const qc = useQueryClient()
  const toast = useToast()
  const now = useNow()
  const { data: config } = useConfig()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['item', item._id] })
    qc.invalidateQueries({ queryKey: ['won'] })
  }
  const commit = useMutation({
    mutationFn: () => api<Item>(`/items/${item._id}/commit`, { method: 'POST' }),
    onSuccess: updated => { qc.setQueryData(['item', item._id], updated); refresh(); toast({ tone: 'good', text: "Confirmed! The seller's been told." }) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })
  const decline = useMutation({
    mutationFn: () => api(`/items/${item._id}/decline`, { method: 'POST' }),
    onSuccess: () => { refresh(); toast({ tone: 'info', text: 'Declined. It goes to the next bidder.' }) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })

  if (item.committedAt) {
    const phone = item.sellerContact?.phone
    return (
      <div className="handover handover--good">
        <p className="eyebrow">It's yours</p>
        <h3>Arrange pickup with {item.seller.name.split(' ')[0]}</h3>
        <p className="handover__copy">Pay the seller <strong className="num">{kes(item.price)}</strong> when you collect, after checking the item in person.</p>
        <div className="handover__actions">
          <Link className="btn btn--glass btn--sm" to="/messages"><MessageCircle size={15} /> Messages</Link>
          {phone && <a className="btn btn--glass btn--sm num" href={`tel:+${phone}`}><Phone size={15} /> {prettyPhone(phone)}</a>}
        </div>
      </div>
    )
  }

  const due = item.commitDueAt ?? ''
  const fee = config?.commitmentMode === 'fee'
  return (
    <div className="handover handover--hot">
      <p className="eyebrow">{item.secondChance ? 'Second chance' : 'You won this lot'}</p>
      <h3>{item.secondChance ? <>It's yours for <span className="num">{kes(item.price)}</span> if you want it</> : 'Will you collect it?'}</h3>
      <p className="handover__copy">
        Confirm within <strong className="num">{shortTimeLeft(due, now)}</strong> and we'll share the seller's number so you can arrange pickup.
        {item.secondChance
          ? ' The original winner fell through, so the offer is at your own highest bid. No penalty if you pass.'
          : " If you don't confirm in time, it goes to the next bidder and you get a strike."}
      </p>
      {fee ? <FeePayment item={item} /> : (
        <button className="btn btn--molten btn--lg" disabled={commit.isPending} onClick={() => commit.mutate()}>
          <Handshake size={18} /> {commit.isPending ? 'Confirming…' : "Yes, I'll collect it"}
        </button>
      )}
      <button className="link handover__decline" disabled={decline.isPending}
        onClick={() => { if (confirm(item.secondChance ? 'Pass on this item?' : "Back out? You'll get a strike (two strikes pause bidding).")) decline.mutate() }}>
        {item.secondChance ? 'No thanks, pass' : "I can't take it after all"}
      </button>
    </div>
  )
}

// Option B: confirming means paying Mnada's small commitment fee via M-Pesa.
function FeePayment({ item }: { item: Item }) {
  const qc = useQueryClient()
  const { data: me } = useMe()
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const start = useMutation({
    mutationFn: () => api<Payment>('/payments/commitment', { method: 'POST', body: { itemId: item._id } }),
    onSuccess: p => { setError(''); setPaymentId(p._id) },
    onError: e => {
      const details = e instanceof ApiError ? (e.data.details as { paymentId?: string } | undefined) : undefined
      if (details?.paymentId) setPaymentId(details.paymentId)
      setError(errorMessage(e))
    },
  })
  const payment = useQuery({
    queryKey: ['payment', paymentId],
    queryFn: () => api<Payment>(`/payments/${paymentId}`),
    enabled: Boolean(paymentId),
    refetchInterval: q => (q.state.data?.status === 'pending' ? 3000 : false),
  })
  useSocketEvent<Payment>('payment', p => { if (p._id === paymentId) qc.setQueryData(['payment', paymentId], p) })
  const status = payment.data?.status
  useEffect(() => { if (status === 'paid') qc.invalidateQueries({ queryKey: ['item', item._id] }) }, [status, item._id, qc])

  if (status === 'pending' || start.isPending) {
    return (
      <div className="handover__waiting">
        <Loader2 className="spin" size={20} />
        <div><strong>Check your phone</strong><p>Enter your M-Pesa PIN on the prompt sent to <span className="num">0{me?.phone.slice(3)}</span>.</p></div>
      </div>
    )
  }
  return (
    <>
      <button className="btn btn--mpesa btn--lg" onClick={() => start.mutate()}>
        <Smartphone size={18} /> Confirm with {kes(item.commitFee)} via M-Pesa
      </button>
      <p className="fine">A small non-refundable commitment fee to Mnada. You pay the seller the full {kes(item.price)} on collection.</p>
      {status === 'failed' && <p className="field__error">Payment didn't go through{payment.data?.resultDesc ? `: ${payment.data.resultDesc}` : ''}. Try again.</p>}
      {error && <p className="field__error">{error}</p>}
    </>
  )
}

function SellerView({ item }: { item: Item }) {
  const qc = useQueryClient()
  const toast = useToast()
  const now = useNow()
  const refresh = () => { qc.invalidateQueries({ queryKey: ['item', item._id] }); qc.invalidateQueries({ queryKey: ['mine'] }) }
  const collected = useMutation({
    mutationFn: () => api(`/items/${item._id}/collected`, { method: 'POST' }),
    onSuccess: () => { refresh(); toast({ tone: 'good', text: 'Marked as collected. Nice sale!' }) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })
  const noShow = useMutation({
    mutationFn: () => api(`/items/${item._id}/no-show`, { method: 'POST' }),
    onSuccess: () => { refresh(); toast({ tone: 'info', text: "Reported. We've offered it to the next bidder." }) },
    onError: e => toast({ tone: 'bad', text: errorMessage(e) }),
  })

  if (!item.committedAt) {
    return (
      <div className="handover">
        <p className="eyebrow">Sold for {kes(item.price)}</p>
        <h3>Waiting for the buyer to confirm</h3>
        <p className="handover__copy">
          They have <strong className="num">{shortTimeLeft(item.commitDueAt ?? '', now)}</strong> left.
          If they don't confirm, we offer it to the next highest bidder automatically.
        </p>
      </div>
    )
  }
  return (
    <div className="handover handover--good">
      <p className="eyebrow">Buyer confirmed</p>
      <h3>Arrange pickup in Messages</h3>
      <p className="handover__copy">Collect <strong className="num">{kes(item.price)}</strong> when they pick it up, then mark it collected.</p>
      <div className="handover__actions">
        <button className="btn btn--molten btn--sm" disabled={collected.isPending} onClick={() => collected.mutate()}><CheckCircle2 size={15} /> Mark collected</button>
        <Link className="btn btn--glass btn--sm" to="/messages"><MessageCircle size={15} /> Messages</Link>
      </div>
      <button className="link handover__decline" disabled={noShow.isPending}
        onClick={() => { if (confirm("Report that the buyer didn't show up? They'll get a strike and the item goes to the next bidder.")) noShow.mutate() }}>
        Buyer didn't show up?
      </button>
    </div>
  )
}
