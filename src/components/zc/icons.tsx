'use client'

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
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

/** Three vertical dots. */
export function KebabIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="12" cy="19" r="1.9" />
    </svg>
  )
}

/** A small solid triangle pointing down, used after dropdown labels. */
export function Caret({ size = 10, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 10 6" width={size} height={(size * 6) / 10} fill="currentColor" className={className} aria-hidden="true">
      <path d="M0 0h10L5 6z" />
    </svg>
  )
}

/** Person with a small gear, for the "display settings" button. */
export function PersonGearIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7z M2.5 20c0-3.6 3-6 7-6 .9 0 1.7.1 2.4.4" />
      <circle cx="17.5" cy="16.5" r="1.8" />
      <path d="M17.5 12.8v1.2 M17.5 19v1.2 M13.8 16.5H15 M20 16.5h1.2 M14.9 13.9l.9.9 M19.2 18.2l.9.9 M20.1 13.9l-.9.9 M15.8 18.2l-.9.9" />
    </svg>
  )
}
