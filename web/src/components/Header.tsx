import { NavLink, Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Compass, MessageCircle, Plus, UserRound } from 'lucide-react'
import { useMe } from '../lib/auth'
import { useSocketStatus } from '../lib/socket'
import { api } from '../lib/api'
import type { ConversationSummary } from '../lib/types'
import { Wordmark } from './Wordmark'
import { NotificationBell } from './NotificationBell'
import { ThemeToggle } from './ThemeToggle'

function useUnreadMessages(enabled: boolean) {
  const { data } = useQuery({ queryKey: ['conversations'], queryFn: () => api<ConversationSummary[]>('/conversations'), enabled })
  return data?.reduce((n, c) => n + c.unread, 0) ?? 0
}

export function Header() {
  const { data: me } = useMe()
  const live = useSocketStatus()
  const unread = useUnreadMessages(Boolean(me))
  const { pathname } = useLocation()
  const initials = me?.name.split(' ').map(p => p[0]).slice(0, 2).join('')

  return (
    <>
      <header className="header">
        <div className="header__inner">
          <Wordmark />
          <span className={`live-dot ${live ? 'is-live' : ''}`} title={live ? 'Live: prices update instantly' : 'Reconnecting…'}>
            <span />{live ? 'Live' : 'Offline'}
          </span>
          <nav className="header__nav" aria-label="Main">
            <NavLink to="/" end>Browse</NavLink>
            {me && <NavLink to="/messages">Messages{unread > 0 && <span className="badge badge--inline num">{unread}</span>}</NavLink>}
            {me && <NavLink to="/me">My auctions</NavLink>}
          </nav>
          <div className="header__actions">
            <ThemeToggle />
            {me && <NotificationBell />}
            <Link to="/sell" className="btn btn--molten btn--sm header__sell"><Plus size={16} strokeWidth={2.6} /> Sell</Link>
            {me ? (
              <Link to="/me" className="avatar" aria-label="My account">{initials}</Link>
            ) : (
              <Link to={`/signin?next=${encodeURIComponent(pathname)}`} className="btn btn--glass btn--sm">Sign in</Link>
            )}
          </div>
        </div>
      </header>

      {/* Phone navigation: thumb-reachable tabs at the bottom */}
      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end><Compass size={22} /><span>Browse</span></NavLink>
        <NavLink to="/sell" className="tabbar__sell"><span className="tabbar__plus"><Plus size={24} strokeWidth={2.6} /></span><span>Sell</span></NavLink>
        <NavLink to={me ? '/messages' : '/signin'}><MessageCircle size={22} />{unread > 0 && <span className="badge num">{unread}</span>}<span>Messages</span></NavLink>
        <NavLink to={me ? '/me' : '/signin'}><UserRound size={22} /><span>{me ? 'Me' : 'Sign in'}</span></NavLink>
      </nav>
    </>
  )
}
