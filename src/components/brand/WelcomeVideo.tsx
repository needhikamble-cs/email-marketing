'use client'

import { useEffect, useState } from 'react'

import { ZIcon, ZP } from '@/components/zc/icons'

import { BrandLogo } from './Logo'

/**
 * A 10-second environmental welcome animation for the Dashboard.
 *
 *   0-3 s   sunrise, trees grow, birds fly, factory smoke clears   ("Cleaner air")
 *   3-6 s   clear water, fish and bubbles                          ("Clearer water")
 *   6-7.5 s                                                         ("Science you can trust")
 *   7.5-10 s the scene fades to white and the official logo, with its "Test with Trust" tagline, appears
 *
 * It is drawn in SVG and CSS (see the .wv-* rules in globals.css), so it is sharp at any size, adds no
 * video file, and works offline. It plays once, can be paused or replayed, and people who prefer
 * reduced motion see the final frame (the logo) instead.
 */

const WAVE = `M0 0 q20 -9 40 0${' t40 0'.repeat(34)}`

const anim = (name: string, dur: string, delay: string, ease = 'ease-out') => ({ animation: `${name} ${dur} ${ease} ${delay} both` })
const fromBottom = { transformBox: 'fill-box', transformOrigin: '50% 100%' } as const

function Tree({ x, s = 1, delay }: { x: number; s?: number; delay: string }) {
  return (
    <g transform={`translate(${x} 236) scale(${s})`}>
      <g style={{ ...fromBottom, ...anim('wv-grow', '1.1s', delay, 'cubic-bezier(.2,.8,.2,1)') }}>
        <rect x="-4" y="-34" width="8" height="34" rx="2" fill="#1c7a4a" />
        <circle cx="0" cy="-50" r="19" fill="#74c043" />
        <circle cx="-13" cy="-40" r="13" fill="#9ccf3a" />
        <circle cx="13" cy="-42" r="12" fill="#5fb455" />
      </g>
    </g>
  )
}

export function WelcomeVideo({ className = '' }: { className?: string }) {
  const [run, setRun] = useState(0)
  const [paused, setPaused] = useState(false)
  const [ended, setEnded] = useState(false)
  const [still, setStill] = useState(false)

  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setStill(q.matches)
    on()
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])

  const replay = () => {
    setEnded(false)
    setPaused(false)
    setRun((r) => r + 1)
  }

  return (
    <figure
      className={`wv relative aspect-video overflow-hidden rounded-2xl border border-hairline bg-white shadow-[var(--shadow-card)] ${paused ? 'wv-paused' : ''} ${still ? 'wv-still' : ''} ${className}`}
      aria-label="Envirocare Labs welcome animation"
    >
      <figcaption className="sr-only">A ten second animation about clean air, clean water and trusted science. It ends with the Envirocare Labs logo and the line Test with Trust.</figcaption>

      <div key={run} className="absolute inset-0" aria-hidden="true">
        <svg viewBox="0 0 640 360" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" focusable="false">
          <defs>
            <linearGradient id="wv-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#d9eefa" />
              <stop offset="0.55" stopColor="#e6f7ee" />
              <stop offset="1" stopColor="#efeafc" />
            </linearGradient>
            <linearGradient id="wv-sea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#b4e1f6" />
              <stop offset="1" stopColor="#7cc4ea" />
            </linearGradient>
            <clipPath id="wv-water-clip">
              <rect x="0" y="258" width="640" height="102" />
            </clipPath>
          </defs>

          <rect width="640" height="360" fill="url(#wv-sky)" />

          {/* sun */}
          <g style={anim('wv-sun', '3s', '0s', 'cubic-bezier(.2,.7,.2,1)')}>
            <circle cx="478" cy="112" r="60" fill="#fff4c9" opacity="0.5" />
            <circle cx="478" cy="112" r="34" fill="#ffe08a" />
          </g>

          {/* birds */}
          {[
            { y: 78, d: '0.4s', t: '7s', s: 1 },
            { y: 104, d: '1.2s', t: '7s', s: 0.75 },
          ].map((b, i) => (
            <g key={i} transform={`translate(0 ${b.y}) scale(${b.s})`}>
              <g style={{ animation: `wv-fly ${b.t} linear ${b.d} both` }}>
                <path d="M0 0 q9 -9 18 0 q9 -9 18 0" fill="none" stroke="#4b3f8f" strokeWidth="2.2" strokeLinecap="round" style={{ animation: 'wv-flap 0.7s ease-in-out infinite alternate', transformBox: 'fill-box', transformOrigin: '50% 100%' }} />
              </g>
            </g>
          ))}

          {/* land */}
          <path d="M0 208 C90 172 180 178 262 202 C344 226 440 172 640 198 V262 H0 Z" fill="#c4e8d3" />
          <path d="M0 234 C120 206 250 216 350 234 C450 252 540 224 640 228 V268 H0 Z" fill="#6fc79a" />
          <path d="M0 250 C150 238 300 258 420 250 C520 244 580 250 640 248 V270 H0 Z" fill="#1d8a55" />

          {/* factory */}
          <g>
            <rect x="44" y="178" width="96" height="58" fill="#bfe0f3" stroke="#7fb4d6" strokeWidth="1.5" />
            <path d="M44 178 L64 156 V178 L84 156 V178 L104 156 V178 L140 178" fill="#bfe0f3" stroke="#7fb4d6" strokeWidth="1.5" strokeLinejoin="round" />
            <rect x="118" y="130" width="13" height="48" fill="#a9d0e8" stroke="#7fb4d6" strokeWidth="1.5" />
            <path d="M44 196 H140 M44 210 H140" stroke="#7fb4d6" strokeWidth="1" />
            {[0, 1, 2].map((i) => (
              <circle key={i} cx={124 + i * 4} cy="126" r="8" fill="#c9d3da" style={{ ...fromBottom, animation: `wv-smoke 2.6s ease-out ${0.2 + i * 0.7}s both` }} />
            ))}
          </g>

          {/* trees */}
          <Tree x={392} s={0.9} delay="0.7s" />
          <Tree x={448} s={1.15} delay="1.05s" />
          <Tree x={520} s={0.8} delay="1.4s" />

          {/* river and sea */}
          <g style={anim('wv-fade', '1.4s', '2.4s')}>
            <rect x="0" y="258" width="640" height="102" fill="url(#wv-sea)" />
            <g clipPath="url(#wv-water-clip)">
              {[284, 312, 340].map((y, i) => (
                <g key={y} transform={`translate(0 ${y})`}>
                  <path d={WAVE} fill="none" stroke="#ffffff" strokeOpacity={0.85 - i * 0.15} strokeWidth="3" strokeLinecap="round" style={{ animation: `wv-wave ${3.2 + i * 0.8}s linear infinite` }} />
                </g>
              ))}
              {/* fish */}
              {[
                { y: 306, d: '3.2s', t: '5.2s', s: 1 },
                { y: 334, d: '4.1s', t: '5.6s', s: 0.8 },
              ].map((f, i) => (
                <g key={i} transform={`translate(0 ${f.y}) scale(${f.s})`}>
                  <g style={{ animation: `wv-fish ${f.t} linear ${f.d} both` }}>
                    <ellipse cx="0" cy="0" rx="15" ry="6" fill="#ffffff" stroke="#2c4a9a" strokeWidth="1.3" />
                    <path d="M-14 0 L-24 -7 V7 Z" fill="#ffffff" stroke="#2c4a9a" strokeWidth="1.3" strokeLinejoin="round" />
                    <circle cx="7" cy="-1.5" r="1.3" fill="#2c4a9a" />
                  </g>
                </g>
              ))}
              {[
                { x: 150, d: '3.4s' },
                { x: 300, d: '4.4s' },
                { x: 430, d: '3.9s' },
                { x: 560, d: '5s' },
              ].map((b, i) => (
                <circle key={i} cx={b.x} cy="346" r="4" fill="none" stroke="#ffffff" strokeWidth="1.8" style={{ animation: `wv-bubble 2.4s ease-out ${b.d} both` }} />
              ))}
            </g>
          </g>
        </svg>

        {/* captions */}
        {[
          ['Cleaner air', '0.8s'],
          ['Clearer water', '3.2s'],
          ['Science you can trust', '5.4s'],
        ].map(([t, d]) => (
          <span
            key={t}
            className="wv-cap absolute bottom-4 left-4 rounded-full bg-white/85 px-3.5 py-1.5 text-[12px] font-bold tracking-wide text-brand-700 shadow-sm backdrop-blur sm:text-[13px]"
            style={{ animation: `wv-cap 2.2s ease-in-out ${d} both` }}
          >
            {t}
          </span>
        ))}

        {/* the end: scene fades to white, then the official logo and tagline */}
        <div className="wv-end absolute inset-0 bg-white" style={anim('wv-fade', '0.9s', '7.4s', 'ease-in-out')} />
        <div className="wv-logo absolute inset-0 flex items-center justify-center px-[8%]" style={anim('wv-logo', '1.1s', '8s', 'cubic-bezier(.2,.8,.2,1)')}>
          <BrandLogo className="w-full max-w-[420px]" priority />
        </div>

        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-brand-600/10">
          <div
            className="wv-progress h-full origin-left bg-brand-600"
            style={{ animation: 'wv-progress 10s linear 0s both' }}
            onAnimationEnd={() => setEnded(true)}
          />
        </div>
      </div>

      <div className="absolute top-2.5 right-2.5 z-10 flex gap-1.5">
        {!ended && !still && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Play the welcome animation' : 'Pause the welcome animation'}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/85 text-ink-700 shadow-sm backdrop-blur transition hover:bg-white hover:text-brand-700"
          >
            {paused ? <ZIcon d="M8 5l11 7-11 7z" size={15} /> : <ZIcon d="M8 5v14 M16 5v14" size={15} strokeWidth={2.4} />}
          </button>
        )}
        {(ended || still) && (
          <button
            type="button"
            onClick={replay}
            aria-label="Replay the welcome animation"
            className="flex h-8 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-brand-700 shadow-sm backdrop-blur transition hover:bg-white"
          >
            <ZIcon d={ZP.replay} size={13} /> Replay
          </button>
        )}
      </div>
    </figure>
  )
}
