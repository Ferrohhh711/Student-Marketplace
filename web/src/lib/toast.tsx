import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

type Toast = { id: number; text: string; tone: 'info' | 'good' | 'bad' | 'hot'; link?: string }
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {})

let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = nextId++
    setToasts(list => [...list.slice(-3), { ...t, id }])
    setTimeout(() => setToasts(list => list.filter(x => x.id !== id)), 5200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast--${t.tone}`}>
            {t.link ? <Link to={t.link}>{t.text}</Link> : t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)
