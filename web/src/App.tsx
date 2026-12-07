import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useMe } from './lib/auth'
import { useSocketEvent } from './lib/socket'
import { useToast } from './lib/toast'
import type { Notification } from './lib/types'
import { Atmosphere } from './components/Atmosphere'
import { Header } from './components/Header'
import { Home } from './pages/Home'
import { ItemPage } from './pages/ItemPage'
import { Sell } from './pages/Sell'
import { Forgot, SignIn, SignUp } from './pages/Auth'
import { Me } from './pages/Me'
import { Messages } from './pages/Messages'
import { NotFound, Seller } from './pages/Seller'

// Pages that need an account send you to sign in, then bring you back.
function RequireAuth({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useMe()
  const { pathname } = useLocation()
  if (isLoading) return null
  if (!me) return <Navigate to={`/signin?next=${encodeURIComponent(pathname)}`} replace />
  return <>{children}</>
}

function SignedOutOnly({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useMe()
  if (isLoading) return null
  return me ? <Navigate to="/" replace /> : <>{children}</>
}

// App-wide live events: alerts and unread counts, wherever you are.
function LiveListeners() {
  const qc = useQueryClient()
  const toast = useToast()
  useSocketEvent<Notification>('notification', n => {
    qc.invalidateQueries({ queryKey: ['notifications'] })
    if (n.type === 'outbid' || n.type === 'won') qc.invalidateQueries({ queryKey: ['my-bids'] })
    if (n.type !== 'message') toast({ tone: n.type === 'outbid' ? 'hot' : n.type === 'won' ? 'good' : 'info', text: n.text, link: n.link })
  })
  useSocketEvent('message', () => qc.invalidateQueries({ queryKey: ['conversations'] }))
  return null
}

export default function App() {
  return (
    <>
      <Atmosphere />
      <Header />
      <LiveListeners />
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/items/:id" element={<ItemPage />} />
          <Route path="/sellers/:id" element={<Seller />} />
          <Route path="/sell" element={<RequireAuth><Sell /></RequireAuth>} />
          <Route path="/me" element={<RequireAuth><Me /></RequireAuth>} />
          <Route path="/messages" element={<RequireAuth><Messages /></RequireAuth>} />
          <Route path="/messages/:id" element={<RequireAuth><Messages /></RequireAuth>} />
          <Route path="/signin" element={<SignedOutOnly><SignIn /></SignedOutOnly>} />
          <Route path="/signup" element={<SignedOutOnly><SignUp /></SignedOutOnly>} />
          <Route path="/forgot" element={<SignedOutOnly><Forgot /></SignedOutOnly>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="footer">
        <p><span className="serif">Built in Nairobi,</span> for students moving in, moving out and moving on.</p>
        <p className="fine">Always inspect items in person. Never share your M-Pesa PIN or SMS codes with anyone.</p>
      </footer>
    </>
  )
}
