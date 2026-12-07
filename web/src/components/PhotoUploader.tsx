import { useRef, useState } from 'react'
import { ImagePlus, Loader2, X } from 'lucide-react'
import { api, errorMessage } from '../lib/api'

// Photos upload as soon as they're picked, so the form submits instantly later.
// The server checks, cleans and compresses each one.
export function PhotoUploader({ value, onChange, max = 6 }: { value: string[]; onChange: (urls: string[]) => void; max?: number }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)

  async function add(files: FileList | File[]) {
    const list = Array.from(files).filter(f => f.type.startsWith('image/')).slice(0, max - value.length)
    if (!list.length) return
    setError('')
    setBusy(list.length)
    const form = new FormData()
    list.forEach(f => form.append('photos', f))
    try {
      const { urls } = await api<{ urls: string[] }>('/uploads', { method: 'POST', form })
      onChange([...value, ...urls].slice(0, max))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(0)
    }
  }

  return (
    <div className="uploader">
      <div
        className={`uploader__drop ${drag ? 'is-drag' : ''}`}
        onDragOver={e => { e.preventDefault(); setDrag(true) }}
        onDragLeave={() => setDrag(false)}
        onDrop={e => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files) }}
      >
        {value.map((url, i) => (
          <figure key={url} className="uploader__thumb">
            <img src={url} alt={`Photo ${i + 1}`} />
            {i === 0 && <span className="uploader__cover">Cover</span>}
            <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(value.filter(u => u !== url))}><X size={14} /></button>
          </figure>
        ))}
        {Array.from({ length: busy }).map((_, i) => (
          <div key={`b${i}`} className="uploader__thumb uploader__thumb--busy"><Loader2 className="spin" size={20} /></div>
        ))}
        {value.length + busy < max && (
          <button type="button" className="uploader__add" onClick={() => input.current?.click()}>
            <ImagePlus size={22} />
            <span>{value.length ? 'Add more' : 'Add photos'}</span>
            <small>{value.length}/{max} · drag & drop works</small>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple hidden
        onChange={e => { if (e.target.files) add(e.target.files); e.target.value = '' }} />
      {error && <p className="field__error">{error}</p>}
    </div>
  )
}
