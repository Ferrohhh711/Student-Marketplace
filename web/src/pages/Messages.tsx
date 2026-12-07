import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, SendHorizontal } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { ago, kes } from '../lib/format'
import { useNow } from '../lib/hooks'
import { useSocketEvent } from '../lib/socket'
import type { ChatMessage, ConversationSummary } from '../lib/types'
import { Empty } from '../components/Empty'

export function Messages() {
  const { id } = useParams()
  const { data: convos, isLoading } = useQuery({ queryKey: ['conversations'], queryFn: () => api<ConversationSummary[]>('/conversations') })
  const now = useNow(30000)

  return (
    <div className={`page messages ${id ? 'has-thread' : ''}`}>
      <aside className="inbox">
        <h1 className="inbox__title">Messages</h1>
        {isLoading ? <div className="shimmer line" /> : !convos?.length ? (
          <Empty title="No conversations yet">Message a seller from any lot to ask questions or arrange pickup.</Empty>
        ) : (
          <ul>
            {convos.map(c => (
              <li key={c._id}>
                <Link to={`/messages/${c._id}`} className={`inbox__row ${c._id === id ? 'is-on' : ''} ${c.unread ? 'is-unread' : ''}`}>
                  <img src={c.item.images[0]} alt="" />
                  <span className="inbox__text">
                    <span className="inbox__top"><strong>{c.with.name}</strong>{c.lastMessage && <small>{ago(c.lastMessage.at, now)}</small>}</span>
                    <span className="inbox__item">{c.item.name} · {c.role === 'buyer' ? 'you are buying' : 'you are selling'}</span>
                    <span className="inbox__last">{c.lastMessage ? `${c.lastMessage.mine ? 'You: ' : ''}${c.lastMessage.body}` : ''}</span>
                  </span>
                  {c.unread > 0 && <span className="badge num">{c.unread}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <section className="thread-pane">
        {id ? <Thread id={id} /> : <div className="thread-pane__empty"><p className="serif">Pick a conversation.</p></div>}
      </section>
    </div>
  )
}

function Thread({ id }: { id: string }) {
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['thread', id],
    queryFn: () => api<{ conversation: ConversationSummary; messages: ChatMessage[] }>(`/conversations/${id}/messages`),
  })

  const markRead = () => api(`/conversations/${id}/read`, { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['conversations'] }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (data) markRead() }, [data?.messages.length])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [data?.messages.length])

  useSocketEvent<{ conversation: string }>('message', m => {
    if (m.conversation === id) qc.invalidateQueries({ queryKey: ['thread', id] })
    qc.invalidateQueries({ queryKey: ['conversations'] })
  })

  const send = useMutation({
    mutationFn: (body: string) => api<ChatMessage>(`/conversations/${id}/messages`, { method: 'POST', body: { body } }),
    onMutate: () => setText(''),
    onSuccess: msg => {
      qc.setQueryData<{ conversation: ConversationSummary; messages: ChatMessage[] }>(['thread', id], old => old && { ...old, messages: [...old.messages.filter(m => m._id !== msg._id), msg] })
    },
    onError: (e, body) => { setText(body); setError(errorMessage(e)) },
  })

  if (isLoading) return <div className="thread"><div className="shimmer line" /></div>
  if (loadError || !data) return <Empty title="Conversation not found" />
  const { conversation: c, messages } = data

  return (
    <div className="thread">
      <header className="thread__head">
        <Link to="/messages" className="icon-btn thread__back" aria-label="Back to inbox"><ArrowLeft size={18} /></Link>
        <Link to={`/items/${c.item._id}`} className="thread__item">
          <img src={c.item.images[0]} alt="" />
          <span><strong>{c.with.name}</strong><small>{c.item.name} · {kes(c.item.price)}</small></span>
        </Link>
      </header>
      <div className="thread__body">
        {messages.map((m, i) => {
          const showTime = i === 0 || new Date(m.createdAt).getTime() - new Date(messages[i - 1].createdAt).getTime() > 15 * 60 * 1000
          return (
            <div key={m._id}>
              {showTime && <p className="thread__time">{new Date(m.createdAt).toLocaleString('en-KE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</p>}
              {/* Rendered as plain text: React escapes it, so a message can never inject code. */}
              <p className={`bubble ${m.mine ? 'bubble--mine' : ''}`}>{m.body}</p>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      <form className="thread__compose" onSubmit={e => { e.preventDefault(); if (text.trim()) { setError(''); send.mutate(text.trim()) } }}>
        <textarea rows={1} value={text} maxLength={1000} placeholder="Write a message…" onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} />
        <button className="btn btn--molten btn--icon" aria-label="Send" disabled={!text.trim()}><SendHorizontal size={18} /></button>
      </form>
      {error && <p className="field__error">{error}</p>}
    </div>
  )
}
