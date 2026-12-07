import { useEffect, useState } from 'react'

// Re-renders every `ms` so countdowns tick. One shared timer for the whole page.
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const fn = () => setNow(Date.now())
    listeners.add(fn)
    if (!timer) timer = setInterval(() => listeners.forEach(l => l()), ms)
    return () => {
      listeners.delete(fn)
      if (listeners.size === 0 && timer) { clearInterval(timer); timer = null }
    }
  }, [ms])
  return now
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
