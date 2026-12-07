import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Repeat2 } from 'lucide-react'
import { api, ApiError, errorMessage } from '../lib/api'
import { CATEGORIES, CONDITIONS, type Category, type Condition, type Item } from '../lib/types'
import { categoryTone, kes } from '../lib/format'
import { useMe } from '../lib/auth'
import { PhotoUploader } from '../components/PhotoUploader'
import { TONE_COLOURS, useAtmosphere } from '../components/Atmosphere'

export function Sell() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: me } = useMe()
  const [images, setImages] = useState<string[]>([])
  const [name, setName] = useState('')
  const [category, setCategory] = useState<Category>('Seating')
  const [condition, setCondition] = useState<Condition>('Used - Good')
  const [location, setLocation] = useState(me?.location ?? '')
  const [price, setPrice] = useState('')
  const [description, setDescription] = useState('')
  const [tradeIn, setTradeIn] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const tone = categoryTone[category]
  useAtmosphere(TONE_COLOURS[tone])

  const create = useMutation({
    mutationFn: () => api<Item>('/items', {
      method: 'POST',
      body: { name, category, condition, location, startingPrice: Number(price || 0), description, tradeIn, images },
    }),
    onSuccess: item => { qc.invalidateQueries({ queryKey: ['items'] }); navigate(`/items/${item._id}`) },
    onError: err => {
      if (err instanceof ApiError && Array.isArray(err.data.fields)) {
        setErrors(Object.fromEntries((err.data.fields as { field: string; message: string }[]).map(f => [f.field, f.message])))
      } else setErrors({ form: errorMessage(err) })
    },
  })

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!images.length) errs.images = 'Add at least one photo. Listings with photos get far more bids.'
    if (name.trim().length < 3) errs.name = 'Give it a name buyers would search for'
    if (location.trim().length < 2) errs.location = 'Where can buyers collect it?'
    if (price === '') errs.startingPrice = 'Set a starting price (it can be 0)'
    setErrors(errs)
    if (!Object.keys(errs).length) create.mutate()
  }

  return (
    <div className="page sell">
      <header className="page-head">
        <p className="eyebrow">New listing</p>
        <h1>Turn your old stuff into <span className="serif">someone's new place.</span></h1>
      </header>

      <div className="sell-layout">
        <form className="sell-form" onSubmit={submit} noValidate>
          <fieldset>
            <legend>Photos</legend>
            <PhotoUploader value={images} onChange={setImages} />
            {errors.images && <p className="field__error">{errors.images}</p>}
          </fieldset>

          <label className="field">
            <span className="field__label">What are you selling?</span>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="e.g. Three-seater sofa, grey" />
            {errors.name && <span className="field__error">{errors.name}</span>}
          </label>

          <fieldset>
            <legend>Category</legend>
            <div className="chips">
              {CATEGORIES.map(c => (
                <button type="button" key={c} className={`chip tone-${categoryTone[c]} ${category === c ? 'is-on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)}>
                  <span className="chip__dot" />{c}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Condition</legend>
            <div className="segmented">
              {CONDITIONS.map(c => (
                <button type="button" key={c} className={condition === c ? 'is-on' : ''} aria-pressed={condition === c} onClick={() => setCondition(c)}>{c.replace('Used - ', '')}</button>
              ))}
            </div>
          </fieldset>

          <div className="field-row">
            <label className="field">
              <span className="field__label">Pickup area</span>
              <input value={location} onChange={e => setLocation(e.target.value)} maxLength={80} placeholder="e.g. Madaraka" />
              {errors.location && <span className="field__error">{errors.location}</span>}
            </label>
            <label className="field">
              <span className="field__label">Starting price</span>
              <span className="field__money"><span>KES</span>
                <input className="num" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="5,000" />
              </span>
              {errors.startingPrice && <span className="field__error">{errors.startingPrice}</span>}
            </label>
          </div>

          <label className="field">
            <span className="field__label">Description <small>optional</small></span>
            <textarea rows={4} value={description} onChange={e => setDescription(e.target.value)} maxLength={2000}
              placeholder="Size, age, any marks, why you're selling, when it can be collected…" />
          </label>

          <label className="toggle">
            <input type="checkbox" checked={tradeIn} onChange={e => setTradeIn(e.target.checked)} />
            <span className="toggle__track"><span /></span>
            <span><Repeat2 size={15} /> Open to trade-ins</span>
          </label>

          {errors.form && <p className="field__error">{errors.form}</p>}
          <button className="btn btn--molten btn--lg sell-submit" disabled={create.isPending}>
            {create.isPending ? 'Publishing…' : <>Start the 48-hour auction <ArrowRight size={18} /></>}
          </button>
          <p className="fine">Once someone bids, you can only change the description, pickup area and trade-in option.</p>
        </form>

        <aside className="sell-preview" aria-label="Preview">
          <p className="eyebrow">Preview</p>
          <article className={`card card--preview tone-${tone}`}>
            <div className="card__media">
              <div className="card__aura" />
              {images[0] ? <img src={images[0]} alt="" /> : <div className="card__placeholder">Your cover photo</div>}
              <span className="card__lot num">LOT ···</span>
              <span className="card__timer"><span className="cd-pill cd-pill--calm num"><span className="cd-pill__dot" />48h 0m</span></span>
            </div>
            <div className="card__body">
              <h3 className="card__title">{name || 'Your item'}</h3>
              <p className="card__meta">{location || 'Pickup area'} · {condition.replace('Used - ', '')}</p>
              <div className="card__price-row"><span className="card__price num">{kes(Number(price || 0))}</span><span className="card__bids">No bids yet</span></div>
            </div>
          </article>
        </aside>
      </div>
    </div>
  )
}
