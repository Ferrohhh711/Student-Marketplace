import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { useSessionChanged } from '../lib/auth'
import { OtpInput } from '../components/OtpInput'
import { useAtmosphere } from '../components/Atmosphere'

function AuthShell({ title, kicker, children }: { title: ReactNode; kicker: string; children: ReactNode }) {
  useAtmosphere(['#ff3d6e', '#9a6bff', '#ffb627', '#3d4bff'])
  return (
    <div className="auth">
      <div className="auth__art" aria-hidden="true">
        <div className="auth__orb" />
        <p className="auth__quote serif">“Got my desk for half the shop price, two days before exams.”</p>
        <p className="auth__quote-by">Achieng, Strathmore</p>
      </div>
      <div className="auth__panel">
        <p className="eyebrow">{kicker}</p>
        <h1 className="auth__title">{title}</h1>
        {children}
      </div>
    </div>
  )
}

function PhoneField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="field">
      <span className="field__label">Phone number</span>
      <span className="field__phone"><span>+254</span>
        <input type="tel" inputMode="tel" autoComplete="tel-national" autoFocus={autoFocus} value={value}
          onChange={e => onChange(e.target.value.replace(/[^\d\s]/g, '').slice(0, 13))} placeholder="0712 345 678" />
      </span>
    </label>
  )
}

function PasswordField({ value, onChange, label = 'Password', autoComplete = 'current-password' }: { value: string; onChange: (v: string) => void; label?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false)
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <span className="field__pw">
        <input type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={e => onChange(e.target.value)} maxLength={72} />
        <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
      </span>
    </label>
  )
}

const useNext = () => {
  const [params] = useSearchParams()
  const next = params.get('next') || '/'
  return next.startsWith('/') && !next.startsWith('//') ? next : '/' // only same-site redirects
}

export function SignIn() {
  const navigate = useNavigate()
  const next = useNext()
  const changed = useSessionChanged()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api('/auth/login', { method: 'POST', body: { phone, password } })
      await changed()
      navigate(next, { replace: true })
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <AuthShell kicker="Welcome back" title={<>Back to the <span className="serif">floor.</span></>}>
      <form className="auth__form" onSubmit={submit}>
        <PhoneField value={phone} onChange={setPhone} autoFocus />
        <PasswordField value={password} onChange={setPassword} />
        {error && <p className="field__error" role="alert">{error}</p>}
        <button className="btn btn--molten btn--lg" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <div className="auth__links">
          <Link to="/forgot">Forgot password?</Link>
          <Link to={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`}>New here? <strong>Create an account</strong></Link>
        </div>
      </form>
    </AuthShell>
  )
}

export function SignUp() {
  const navigate = useNavigate()
  const next = useNext()
  const changed = useSessionChanged()
  const [step, setStep] = useState<1 | 2>(1)
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setBusy(true); setError('')
    try {
      await api('/auth/send-code', { method: 'POST', body: { phone, purpose: 'register' } })
      setStep(2)
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  const register = async (e: React.FormEvent) => {
    e.preventDefault()
    if (code.length !== 6) return setError('Enter the 6-digit code from the SMS')
    setBusy(true); setError('')
    try {
      await api('/auth/register', { method: 'POST', body: { phone, code, name, location, password } })
      await changed()
      navigate(next, { replace: true })
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <AuthShell kicker={`Step ${step} of 2`} title={step === 1 ? <>Join the <span className="serif">auction.</span></> : <>Check your <span className="serif">texts.</span></>}>
      {step === 1 ? (
        <form className="auth__form" onSubmit={sendCode}>
          <p className="auth__lede">We text you a code to prove the number is yours. Every account on Nairobi Auction is a verified phone.</p>
          <PhoneField value={phone} onChange={setPhone} autoFocus />
          {error && <p className="field__error" role="alert">{error}</p>}
          <button className="btn btn--molten btn--lg" disabled={busy}>{busy ? 'Sending…' : 'Text me a code'}</button>
          <div className="auth__links"><span /><Link to="/signin">Already have an account? <strong>Sign in</strong></Link></div>
        </form>
      ) : (
        <form className="auth__form" onSubmit={register}>
          <p className="auth__lede">We sent a 6-digit code to <strong className="num">{phone}</strong>. <button type="button" className="link" onClick={() => { setStep(1); setCode('') }}>Change number</button></p>
          <OtpInput value={code} onChange={setCode} autoFocus />
          <label className="field">
            <span className="field__label">Your name</span>
            <input value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder="As buyers will see it" />
          </label>
          <label className="field">
            <span className="field__label">Area <small>optional</small></span>
            <input value={location} onChange={e => setLocation(e.target.value)} maxLength={80} placeholder="e.g. Juja" />
          </label>
          <PasswordField value={password} onChange={setPassword} label="Choose a password (8+ characters)" autoComplete="new-password" />
          {error && <p className="field__error" role="alert">{error}</p>}
          <button className="btn btn--molten btn--lg" disabled={busy}>{busy ? 'Creating…' : 'Create my account'}</button>
          <button type="button" className="link auth__resend" disabled={busy} onClick={() => sendCode()}>Didn't get it? Send again</button>
        </form>
      )}
    </AuthShell>
  )
}

export function Forgot() {
  const navigate = useNavigate()
  const changed = useSessionChanged()
  const [step, setStep] = useState<1 | 2>(1)
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await api('/auth/send-code', { method: 'POST', body: { phone, purpose: 'reset' } }); setStep(2) }
    catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const reset = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await api('/auth/reset-password', { method: 'POST', body: { phone, code, newPassword: password } })
      await changed()
      navigate('/', { replace: true })
    } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }

  return (
    <AuthShell kicker="Reset password" title={<>It happens to <span className="serif">everyone.</span></>}>
      <Link to="/signin" className="back"><ArrowLeft size={15} /> Back to sign in</Link>
      {step === 1 ? (
        <form className="auth__form" onSubmit={send}>
          <p className="auth__lede">Enter your number. If it has an account, we'll text a code.</p>
          <PhoneField value={phone} onChange={setPhone} autoFocus />
          {error && <p className="field__error" role="alert">{error}</p>}
          <button className="btn btn--molten btn--lg" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
        </form>
      ) : (
        <form className="auth__form" onSubmit={reset}>
          <OtpInput value={code} onChange={setCode} autoFocus />
          <PasswordField value={password} onChange={setPassword} label="New password (8+ characters)" autoComplete="new-password" />
          <p className="fine">Resetting signs you out on every other device.</p>
          {error && <p className="field__error" role="alert">{error}</p>}
          <button className="btn btn--molten btn--lg" disabled={busy}>{busy ? 'Saving…' : 'Set new password'}</button>
        </form>
      )}
    </AuthShell>
  )
}
