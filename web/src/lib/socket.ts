// One live connection for the whole app. Components subscribe to events with
// `useSocketEvent`, and to a single item's bids with `useWatchItem`.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'

export const socket = io({ withCredentials: true, transports: ['websocket'], autoConnect: true })

// After signing in or out, reconnect so the server re-reads the session cookie.
export function reconnectSocket() {
  socket.disconnect()
  socket.connect()
}

export function useSocketEvent<T>(event: string, handler: (data: T) => void) {
  const ref = useRef(handler)
  useLayoutEffect(() => { ref.current = handler })
  useEffect(() => {
    const fn = (data: T) => ref.current(data)
    socket.on(event, fn)
    return () => { socket.off(event, fn) }
  }, [event])
}

export function useWatchItem(itemId: string | undefined) {
  useEffect(() => {
    if (!itemId) return
    const watch = () => socket.emit('watch', itemId)
    watch()
    socket.on('connect', watch) // re-join after a dropped connection
    return () => {
      socket.off('connect', watch)
      socket.emit('unwatch', itemId)
    }
  }, [itemId])
}

export function useSocketStatus() {
  const [connected, setConnected] = useState(socket.connected)
  useEffect(() => {
    const on = () => setConnected(true)
    const off = () => setConnected(false)
    socket.on('connect', on)
    socket.on('disconnect', off)
    return () => { socket.off('connect', on); socket.off('disconnect', off) }
  }, [])
  return connected
}
