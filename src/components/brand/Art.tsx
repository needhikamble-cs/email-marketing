/**
 * Envirocare brand artwork. Pure inline SVG, so there are no image files to host.
 * Everything is decorative: aria-hidden and ignoring the pointer, so it never gets in the way.
 */

const LEAF = 'M0 0 C10 -12 32 -12 48 0 C32 12 10 12 0 0 Z'

function Leaf({ x, y, r, s = 1, fill, opacity = 1 }: { x: number; y: number; r: number; s?: number; fill: string; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} opacity={opacity}>
      <path d={LEAF} fill={fill} />
      <path d="M3 0 L44 0" stroke="#fff" strokeOpacity="0.35" strokeWidth="1" fill="none" />
    </g>
  )
}

/** The Envirocare mark: two leaves, emerald and teal, on a soft round tile. */
export function BrandMark({ size = 40, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="bm-a" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#0e9aa7" />
          <stop offset="1" stopColor="#4fd08f" />
        </linearGradient>
        <linearGradient id="bm-b" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#0c8a58" />
          <stop offset="1" stopColor="#7be0a8" />
        </linearGradient>
      </defs>
      {tile && <rect width="48" height="48" rx="14" fill="#ffffff" fillOpacity="0.12" />}
      <path d="M24 40 C10 36 8 20 14 11 C26 12 33 22 24 40 Z" fill="url(#bm-a)" />
      <path d="M25 38 C27 24 34 14 42 10 C44 22 40 34 25 38 Z" fill="url(#bm-b)" />
      <path d="M24 40 C24 30 27 22 33 16" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  )
}

/** A globe with leaves, for the top right of the dashboard. */
export function GlobeArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 460 190" className={className} aria-hidden="true" focusable="false" preserveAspectRatio="xMaxYMin meet">
      <defs>
        <radialGradient id="gl-sea" cx="0.38" cy="0.3" r="0.9">
          <stop offset="0" stopColor="#8fd3f0" />
          <stop offset="0.55" stopColor="#2f9bd0" />
          <stop offset="1" stopColor="#0d5f93" />
        </radialGradient>
        <radialGradient id="gl-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.7" stopColor="#7fd3c0" stopOpacity="0.5" />
          <stop offset="1" stopColor="#7fd3c0" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="gl-land" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5cc47f" />
          <stop offset="1" stopColor="#1f9a60" />
        </linearGradient>
        <clipPath id="gl-clip">
          <circle cx="330" cy="84" r="70" />
        </clipPath>
      </defs>
      <circle cx="330" cy="84" r="96" fill="url(#gl-glow)" />
      <circle cx="330" cy="84" r="70" fill="url(#gl-sea)" />
      <g clipPath="url(#gl-clip)">
        <path d="M285 52c10-14 26-18 40-12 6 8 2 16-6 20-8 4-6 14-16 16-10 2-20-8-18-24z" fill="url(#gl-land)" />
        <path d="M338 44c14-8 32-4 38 8 2 12-8 18-12 28-6 10-4 24-14 30-8 4-12-6-12-16 0-10 8-14 6-24-2-10-10-14-6-26z" fill="url(#gl-land)" />
        <path d="M300 112c8-6 18-4 22 4 4 10-2 22-10 24-8 0-16-14-12-28z" fill="url(#gl-land)" />
        <path d="M376 100c8-2 14 4 12 12-2 8-12 10-16 4-2-6 0-14 4-16z" fill="url(#gl-land)" />
        <ellipse cx="310" cy="44" rx="34" ry="9" fill="#fff" fillOpacity="0.22" transform="rotate(-18 310 44)" />
      </g>
      <circle cx="330" cy="84" r="70" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.5" />
      {/* leaves reaching in from the left */}
      <g>
        <path d="M200 190 C214 150 232 120 262 92" stroke="#2c8a4d" strokeWidth="3" fill="none" strokeLinecap="round" />
        <Leaf x={205} y={176} r={-50} s={1.6} fill="#3aa561" />
        <Leaf x={214} y={150} r={-148} s={1.4} fill="#58bf7c" />
        <Leaf x={226} y={128} r={-42} s={1.35} fill="#2f9a58" />
        <Leaf x={240} y={110} r={-140} s={1.1} fill="#6fcb8d" />
        <Leaf x={252} y={98} r={-52} s={1} fill="#46b46d" />
        <Leaf x={150} y={188} r={-30} s={1.4} fill="#58bf7c" opacity={0.9} />
        <Leaf x={170} y={186} r={-80} s={1.2} fill="#2f9a58" opacity={0.9} />
      </g>
    </svg>
  )
}

/** A seedling growing from soil, for the Total Contacts card. */
export function SeedlingArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 180" className={className} aria-hidden="true" focusable="false" preserveAspectRatio="xMaxYMax meet">
      <defs>
        <radialGradient id="sd-bg" cx="0.55" cy="0.35" r="0.8">
          <stop offset="0" stopColor="#c9efd8" stopOpacity="0.9" />
          <stop offset="1" stopColor="#c9efd8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sd-soil" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6b4a30" />
          <stop offset="1" stopColor="#3b2a1b" />
        </linearGradient>
      </defs>
      <circle cx="120" cy="70" r="90" fill="url(#sd-bg)" />
      <path d="M20 180 C40 138 78 128 118 130 C158 128 196 140 220 180 Z" fill="url(#sd-soil)" />
      <path d="M118 132 C116 108 118 88 124 62" stroke="#3aa561" strokeWidth="4" fill="none" strokeLinecap="round" />
      <Leaf x={120} y={104} r={-160} s={1.7} fill="#4cc27a" />
      <Leaf x={121} y={86} r={-20} s={1.9} fill="#2fa862" />
      <Leaf x={124} y={64} r={-100} s={1.2} fill="#7be0a8" />
    </svg>
  )
}

/** A green hill with a tree, for the "Together for a greener planet" card. */
export function HillTreeArt({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 150" className={className} aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="ht-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e4f6f4" />
          <stop offset="1" stopColor="#f6fcf8" />
        </linearGradient>
        <linearGradient id="ht-h1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7fd49a" />
          <stop offset="1" stopColor="#3aa561" />
        </linearGradient>
        <linearGradient id="ht-h2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4db878" />
          <stop offset="1" stopColor="#1f8a52" />
        </linearGradient>
      </defs>
      <rect width="240" height="150" fill="url(#ht-sky)" />
      <path d="M0 110 C40 84 90 88 130 100 C170 112 210 96 240 82 L240 150 L0 150 Z" fill="url(#ht-h1)" />
      <path d="M0 128 C50 106 110 112 160 124 C195 132 220 126 240 118 L240 150 L0 150 Z" fill="url(#ht-h2)" />
      <rect x="117" y="84" width="6" height="34" rx="3" fill="#7a5a3a" />
      <circle cx="120" cy="70" r="24" fill="#2f9a58" />
      <circle cx="104" cy="82" r="16" fill="#46b46d" />
      <circle cx="137" cy="80" r="16" fill="#3aa561" />
      <circle cx="119" cy="56" r="14" fill="#58bf7c" />
    </svg>
  )
}

/** Faint leaves for the bottom of the sidebar. */
export function SidebarLeaves({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 160" className={className} aria-hidden="true" focusable="false">
      <path d="M30 170 C34 120 60 80 100 50" stroke="#7be0a8" strokeOpacity="0.35" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <Leaf x={36} y={150} r={-60} s={1.5} fill="#2fb574" opacity={0.45} />
      <Leaf x={44} y={124} r={-150} s={1.3} fill="#0e9aa7" opacity={0.4} />
      <Leaf x={58} y={100} r={-55} s={1.25} fill="#2fb574" opacity={0.4} />
      <Leaf x={74} y={78} r={-145} s={1.05} fill="#7be0a8" opacity={0.35} />
      <Leaf x={92} y={58} r={-60} s={0.95} fill="#2fb574" opacity={0.4} />
      <Leaf x={130} y={170} r={-100} s={1.3} fill="#0e9aa7" opacity={0.3} />
      <Leaf x={160} y={165} r={-130} s={1.1} fill="#2fb574" opacity={0.3} />
    </svg>
  )
}

/** A leaf sprig used beside greetings and empty states. */
export function LeafBadge({ size = 44 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/15 to-teal-500/20 ring-1 ring-emerald-500/20"
      style={{ width: size, height: size }}
    >
      <BrandMark size={size * 0.72} tile={false} />
    </span>
  )
}
