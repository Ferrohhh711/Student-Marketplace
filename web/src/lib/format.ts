import type { Category } from './types'

export const kes = (n: number) => `KES ${Math.round(n).toLocaleString('en-KE')}`

export function timeLeft(expiresAt: string, now = Date.now()) {
  const ms = Math.max(0, new Date(expiresAt).getTime() - now)
  const s = Math.floor(ms / 1000)
  return { ms, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }
}

export function shortTimeLeft(expiresAt: string, now = Date.now()) {
  const t = timeLeft(expiresAt, now)
  if (t.ms === 0) return 'Ended'
  if (t.days > 0) return `${t.days}d ${t.hours}h`
  if (t.hours > 0) return `${t.hours}h ${t.minutes}m`
  if (t.minutes > 0) return `${t.minutes}m ${String(t.seconds).padStart(2, '0')}s`
  return `${t.seconds}s`
}

export function ago(date: string, now = Date.now()) {
  const s = Math.max(1, Math.floor((now - new Date(date).getTime()) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export const memberSince = (date: string) =>
  new Date(date).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })

// A stable "lot number" for each item, like a real auction catalogue.
export const lotNumber = (id: string) => String(parseInt(id.slice(-5), 16) % 1000).padStart(3, '0')

// Each category has its own colour "aura" used across the UI.
export const categoryTone: Record<Category, string> = {
  Seating: 'sunset',
  Tables: 'canopy',
  Storage: 'jacaranda',
  Sleeping: 'dusk',
  Electronics: 'current',
  Other: 'ember',
}

// 0712 345 678 style for display.
export const prettyPhone = (p: string) => `0${p.slice(3, 6)} ${p.slice(6, 9)} ${p.slice(9)}`
