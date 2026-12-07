import { useRef } from 'react'

// Six boxes for the SMS code. Typing moves forward, backspace moves back,
// and pasting the whole code fills every box.
export function OtpInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = value.padEnd(6, ' ').slice(0, 6).split('')

  const setAt = (i: number, ch: string) => {
    const next = digits.map((d, j) => (j === i ? ch : d)).join('').replace(/\s+$/, '')
    onChange(next.replace(/ /g, ''))
  }

  return (
    <div className="otp" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={el => { refs.current[i] = el }}
          className="otp__box num"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1}`}
          maxLength={1}
          autoFocus={autoFocus && i === 0}
          value={d.trim()}
          onChange={e => {
            const ch = e.target.value.replace(/\D/g, '').slice(-1)
            setAt(i, ch || ' ')
            if (ch && i < 5) refs.current[i + 1]?.focus()
          }}
          onKeyDown={e => {
            if (e.key === 'Backspace' && !d.trim() && i > 0) refs.current[i - 1]?.focus()
          }}
          onPaste={e => {
            const code = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
            if (code) { e.preventDefault(); onChange(code); refs.current[Math.min(code.length, 5)]?.focus() }
          }}
        />
      ))}
    </div>
  )
}
