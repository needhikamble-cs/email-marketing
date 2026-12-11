import { useId, type CSSProperties } from 'react'

/**
 * Idle motion for every icon: a slow, gentle float (see .icon-float in globals.css).
 * Each icon gets its own duration, start point and tilt, worked out from a seed, so a row of icons
 * drifts out of step instead of bobbing together. The same seed always gives the same values, so
 * the server and the browser agree and nothing flickers when the page loads.
 */
export function iconMotion(seed: string, size: number): { className: string; style: CSSProperties } {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  h >>>= 0
  const duration = 4.6 + ((h % 1000) / 1000) * 2.4 // 4.6 s to 7.0 s
  const delay = -(((h >>> 10) % 1000) / 1000) * duration // start part-way through the cycle
  const small = size <= 16
  const lift = small ? 1.5 : size >= 32 ? 4 : 3 // px; small icons move less
  const tilt = (h & 1 ? 1 : -1) * (small ? 0.6 : 1.2) // degrees
  return {
    className: 'icon-float',
    style: {
      '--fd': `${duration.toFixed(2)}s`,
      '--fl': `${delay.toFixed(2)}s`,
      '--fy': `-${lift}px`,
      '--fr': `${tilt}deg`,
    } as CSSProperties,
  }
}

/** Outline icons (24x24) for the Zoho-style shell and pages. Stroke only, so they take the text colour. */
export const ZP = {
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
  heart: 'M12 20.5s-7.5-4.6-9.3-9.3C1.5 8 3.4 5 6.5 5c2 0 3.6 1.1 5.5 3.1C13.9 6.1 15.5 5 17.5 5c3.1 0 5 3 3.8 6.2-1.8 4.7-9.3 9.3-9.3 9.3z',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z',
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8z M4.5 21c0-4.1 3.4-7 7.5-7s7.5 2.9 7.5 7',
  filterLines: 'M4 7h16 M7 12h10 M10 17h4',
  sliders: 'M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6',
  bulb: 'M9 18h6 M10 21h4 M12 3a6 6 0 00-3.8 10.6c.8.7 1.3 1.6 1.3 2.4h5c0-.8.5-1.7 1.3-2.4A6 6 0 0012 3z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  sortAsc: 'M12 19V5 M6 11l6-6 6 6',
  sortDesc: 'M12 5v14 M6 13l6 6 6-6',
  // Left rail
  campaigns: 'M3 10.5v3a1 1 0 001 1h2.5l8 4.5V5L6.5 9.5H4a1 1 0 00-1 1z M18 9a4 4 0 010 6 M6.5 14.5l1.2 5h2.3l-1-4.6',
  contacts: 'M3 5h18v14H3z M12 9.5h6 M12 13.5h4 M8 13a2.2 2.2 0 100-4.4 2.2 2.2 0 000 4.4z M4.8 17c.4-1.8 1.7-2.8 3.2-2.8s2.8 1 3.2 2.8',
  library: 'M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 5 M8.5 9.5a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4z',
  reports: 'M11 3v9h9a9 9 0 11-9-9z M15 3.5A8.5 8.5 0 0120.5 9H15V3.5z',
  // Envirocare navigation and dashboard
  dashboard: 'M4 4h7v9H4z M13 4h7v5h-7z M13 11h7v9h-7z M4 15h7v5H4z',
  automation: 'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
  bell: 'M6 9a6 6 0 0112 0c0 6 2 7.5 2 7.5H4S6 15 6 9z M10 20a2 2 0 004 0',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18z M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2 M12 17h.01',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z',
  send: 'M4 12l16-8-6 16-3-7-7-1z',
  replay: 'M4 11a8 8 0 112.3 5.7 M4 4v7h7',
  feedback: 'M4 5h16v11H9.5L5 20v-4H4V5z M8 9.5h8 M8 12.5h5',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  download: 'M12 4v12 M7 11l5 5 5-5 M5 20h14',
  copy: 'M9 9h11v11H9z M5 15V5h10',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 15a3 3 0 100-6 3 3 0 000 6z',
  mail: 'M3 6h18v12H3z M3 7l9 6 9-6',
  users: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7z M2.5 20c0-3.5 2.9-6 6.5-6s6.5 2.5 6.5 6 M16 4.5a3.5 3.5 0 010 6.5 M18 14.5c2 .6 3.5 2.4 3.5 5.5',
  cursor: 'M5 3l14 7-6 2-2 6L5 3z',
  alert: 'M12 8v5 M12 17h.01 M12 3l10 18H2L12 3z',
  tag: 'M3 12V4h8l10 10-8 8L3 12z M7.5 8h.01',
  arrowUp: 'M12 19V5 M6 11l6-6 6 6',
  arrowDown: 'M12 5v14 M6 13l6 6 6-6',
  upload: 'M12 16V4 M7 9l5-5 5 5 M5 20h14',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  list: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.01 M4 12h.01 M4 18h.01',
  code: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z',
  file: 'M6 3h8l5 5v13H6z M14 3v5h5 M9 13h6 M9 17h6',
  paperclip: 'M20.5 11.5l-8.2 8.2a5 5 0 01-7.1-7.1L13.4 4.4a3.3 3.3 0 014.7 4.7l-8.2 8.2a1.7 1.7 0 01-2.4-2.4l7.5-7.5',
  workflow: 'M4 4h6v5H4z M14 15h6v5h-6z M7 9v3.5a2.5 2.5 0 002.5 2.5H14 M17 15v-2',
  form: 'M7 3h10a1 1 0 011 1v17H6V4a1 1 0 011-1z M9 8h6 M9 12h6 M9 16h3',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  move: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z M12 11v5 M9.5 13.5L12 11l2.5 2.5',
  layers: 'M12 3l9 5-9 5-9-5 9-5z M3 13l9 5 9-5 M3 17.5l9 5 9-5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z M9 12l2.2 2.2L15.5 10',
} as const

export function ZIcon({
  d,
  size = 20,
  className = '',
  strokeWidth = 1.6,
}: {
  d: string
  size?: number
  className?: string
  strokeWidth?: number
}) {
  const motion = iconMotion(useId() + d, size)
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={`${motion.className} ${className}`.trim()} style={motion.style} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

/** Three vertical dots. */
export function KebabIcon({ size = 20 }: { size?: number }) {
  const motion = iconMotion(useId() + 'kebab', size)
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className={motion.className} style={motion.style} aria-hidden="true">
      <circle cx="12" cy="5" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="12" cy="19" r="1.9" />
    </svg>
  )
}

/** A small solid triangle pointing down, used after dropdown labels. */
export function Caret({ size = 10, className = '' }: { size?: number; className?: string }) {
  const motion = iconMotion(useId() + 'caret', 12)
  return (
    <svg viewBox="0 0 10 6" width={size} height={(size * 6) / 10} fill="currentColor" className={`${motion.className} ${className}`.trim()} style={motion.style} aria-hidden="true">
      <path d="M0 0h10L5 6z" />
    </svg>
  )
}

/** Person with a small gear, for the "display settings" button. */
export function PersonGearIcon({ size = 20 }: { size?: number }) {
  const motion = iconMotion(useId() + 'persongear', size)
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={motion.className} style={motion.style} aria-hidden="true">
      <path d="M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7z M2.5 20c0-3.6 3-6 7-6 .9 0 1.7.1 2.4.4" />
      <circle cx="17.5" cy="16.5" r="1.8" />
      <path d="M17.5 12.8v1.2 M17.5 19v1.2 M13.8 16.5H15 M20 16.5h1.2 M14.9 13.9l.9.9 M19.2 18.2l.9.9 M20.1 13.9l-.9.9 M15.8 18.2l-.9.9" />
    </svg>
  )
}
