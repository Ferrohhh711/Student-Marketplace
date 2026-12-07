import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Bell, CheckCircle2, Gavel, Handshake, MessageCircle, PartyPopper, RotateCcw, Timer, TrendingUp } from 'lucide-react'
import { api } from '../lib/api'
import { ago } from '../lib/format'
import type { Notification } from '../lib/types'

const ICONS: Record<Notification['type'], typeof Bell> = {
  outbid: TrendingUp, won: PartyPopper, sold: Gavel, expired: Timer, message: MessageCircle, 'new-bid': Gavel,
  committed: Handshake, collected: CheckCircle2, 'second-chance': RotateCcw, strike: AlertTriangle,
}

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: Notification[]; unread: number }>('/notifications') })
  const readAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const unread = data?.unread ?? 0
  return (
    <div className="bell" ref={box}>
      <button className="icon-btn" aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        onClick={() => { setOpen(o => !o); if (!open && unread) readAll.mutate() }}>
        <Bell size={18} />
        {unread > 0 && <span className="badge num">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell__panel" role="dialog" aria-label="Notifications">
          <p className="eyebrow">Activity</p>
          {!data?.items.length && <p className="bell__empty">Nothing yet. Bid on something and the action shows up here.</p>}
          <ul>
            {data?.items.slice(0, 12).map(n => {
              const Icon = ICONS[n.type] ?? Bell
              return (
                <li key={n._id}>
                  <button className={`bell__item bell__item--${n.type} ${n.read ? '' : 'is-unread'}`} onClick={() => { setOpen(false); if (n.link) navigate(n.link) }}>
                    <span className="bell__icon"><Icon size={16} /></span>
                    <span><span className="bell__text">{n.text}</span><span className="bell__time">{ago(n.createdAt)}</span></span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
