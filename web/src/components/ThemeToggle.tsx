import { useEffect, useState } from 'react'
import { Moon, Sun, SunMoon } from 'lucide-react'

type Mode = 'system' | 'dark' | 'light'
const KEY = 'na-theme'

function read(): Mode {
  try { return (localStorage.getItem(KEY) as Mode) || 'system' } catch { return 'system' }
}

export function ThemeToggle() {
  const [mode, setMode] = useState<Mode>(read)
  useEffect(() => {
    const root = document.documentElement
    if (mode === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', mode)
    try { localStorage.setItem(KEY, mode) } catch { /* private mode: fine */ }
  }, [mode])
  const next: Record<Mode, Mode> = { system: 'dark', dark: 'light', light: 'system' }
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : SunMoon
  return (
    <button className="icon-btn" onClick={() => setMode(next[mode])} aria-label={`Theme: ${mode}. Switch to ${next[mode]}`} title={`Theme: ${mode}`}>
      <Icon size={18} />
    </button>
  )
}
