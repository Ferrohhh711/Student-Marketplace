import { useEffect } from 'react'

// The drifting colour fields behind every page. Pages can re-tint them,
// e.g. an item page takes on its category's colours.
export function Atmosphere() {
  return (
    <>
      <div className="atmosphere" aria-hidden="true"><span /><span /><span /><span /></div>
      <div className="grain" aria-hidden="true" />
    </>
  )
}

const DEFAULT = ['var(--coral)', 'var(--jacaranda)', 'var(--marigold)', 'var(--indigo)']

export function useAtmosphere(colours: (string | undefined)[] = DEFAULT) {
  const key = colours.join('|')
  useEffect(() => {
    const root = document.documentElement
    colours.forEach((c, i) => root.style.setProperty(`--atmos-${i + 1}`, c ?? DEFAULT[i]))
    return () => { DEFAULT.forEach((c, i) => root.style.setProperty(`--atmos-${i + 1}`, c)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
}

export const TONE_COLOURS: Record<string, string[]> = {
  sunset: ['#ff5e3a', '#ffb627', '#ff3d6e', '#7a2cff'],
  canopy: ['#12b886', '#c8ff4d', '#0e7c7b', '#ffb627'],
  jacaranda: ['#8c5cff', '#ff4fa3', '#3d4bff', '#ff8a3d'],
  dusk: ['#3d5afe', '#a66bff', '#ff4fa3', '#19c6ff'],
  current: ['#00b7ff', '#19e6b4', '#3d4bff', '#c8ff4d'],
  ember: ['#ff3d71', '#ff8a3d', '#9a6bff', '#ffb627'],
}
