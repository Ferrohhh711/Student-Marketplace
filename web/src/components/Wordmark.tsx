import { Link } from 'react-router-dom'

export function Wordmark() {
  return (
    <Link to="/" className="wordmark" aria-label="Nairobi Auction home">
      <span className="wordmark__mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="30" height="30">
          <defs>
            <linearGradient id="wm" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffb627" /><stop offset=".5" stopColor="#ff3d6e" /><stop offset="1" stopColor="#9a6bff" />
            </linearGradient>
          </defs>
          {/* a jacaranda bloom: five petals around a live centre */}
          {[0, 72, 144, 216, 288].map(r => (
            <ellipse key={r} cx="16" cy="8.5" rx="5" ry="7.5" fill="url(#wm)" transform={`rotate(${r} 16 16)`} opacity=".92" />
          ))}
          <circle cx="16" cy="16" r="3.4" fill="#c8ff4d" />
        </svg>
      </span>
      <span className="wordmark__text">nairobi<span className="serif">auction</span></span>
    </Link>
  )
}
