import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Smartphone } from 'lucide-react'
import { api, ApiError, errorMessage } from '../lib/api'
import { kes, shortTimeLeft } from '../lib/format'
import { useNow } from '../lib/hooks'
import { useSocketEvent } from '../lib/socket'
import { useMe } from '../lib/auth'
import type { Item, Payment } from '../lib/types'

// Shown to the winner: pay the deposit with an M-Pesa prompt on their phone.
export function DepositPanel({ item }: { item: Item }) {
  const qc = useQueryClient()
  const now = useNow()
  const { data: me } = useMe()
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const start = useMutation({
    mutationFn: () => api<Payment>('/payments/deposit', { method: 'POST', body: { itemId: item._id } }),
    onSuccess: p => { setError(''); setPaymentId(p._id) },
    onError: e => {
      if (e instanceof ApiError && typeof e.data.details === 'object' && e.data.details && 'paymentId' in e.data.details) {
        setPaymentId(String((e.data.details as { paymentId: string }).paymentId))
      }
      setError(errorMessage(e))
    },
  })

  // Poll as a backup; the live socket usually answers first.
  const payment = useQuery({
    queryKey: ['payment', paymentId],
    queryFn: () => api<Payment>(`/payments/${paymentId}`),
    enabled: Boolean(paymentId),
    refetchInterval: q => (q.state.data?.status === 'pending' ? 3000 : false),
  })
  useSocketEvent<Payment>('payment', p => { if (p._id === paymentId) qc.setQueryData(['payment', paymentId], p) })

  const status = payment.data?.status
  useEffect(() => {
    if (status === 'paid') {
      qc.invalidateQueries({ queryKey: ['item', item._id] })
      qc.invalidateQueries({ queryKey: ['won'] })
    }
  }, [status, item._id, qc])

  if (item.depositPaid || status === 'paid') {
    return (
      <div className="deposit deposit--paid">
        <CheckCircle2 size={22} />
        <div>
          <strong>Deposit paid. It's yours.</strong>
          <p>{payment.data?.mpesaReceipt && <>M-Pesa receipt <span className="num">{payment.data.mpesaReceipt}</span>. </>}Message the seller to arrange pickup and pay the balance of <span className="num">{kes(item.price - item.depositAmount)}</span> on collection.</p>
        </div>
      </div>
    )
  }

  const pending = status === 'pending' || start.isPending
  const late = item.depositDueAt && new Date(item.depositDueAt).getTime() < now
  return (
    <div className="deposit">
      <p className="eyebrow">You won this lot</p>
      <h3>Secure it with a <span className="num">{kes(item.depositAmount)}</span> deposit</h3>
      <p className="deposit__copy">
        That's 10% of your winning bid. The remaining <span className="num">{kes(item.price - item.depositAmount)}</span> is paid to the seller when you collect.
        {item.depositDueAt && !late && <> Pay within <strong className="num">{shortTimeLeft(item.depositDueAt, now)}</strong>.</>}
      </p>
      {late ? <p className="field__error">The deposit window has closed.</p> : pending ? (
        <div className="deposit__waiting">
          <Loader2 className="spin" size={20} />
          <div><strong>Check your phone</strong><p>Enter your M-Pesa PIN on the prompt sent to <span className="num">0{me?.phone.slice(3)}</span>.</p></div>
        </div>
      ) : (
        <button className="btn btn--mpesa btn--lg" onClick={() => start.mutate()}>
          <Smartphone size={18} /> Pay {kes(item.depositAmount)} with M-Pesa
        </button>
      )}
      {status === 'failed' && <p className="field__error">Payment didn't go through{payment.data?.resultDesc ? `: ${payment.data.resultDesc}` : ''}. You can try again.</p>}
      {error && status !== 'pending' && <p className="field__error">{error}</p>}
    </div>
  )
}
