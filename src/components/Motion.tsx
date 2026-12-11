'use client'

import { useEffect, useRef, useState } from 'react'

import { fmtNum } from '@/lib/format'

const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A number that counts up to its value. Runs on first show and whenever the value changes (not on
 * every refresh that brings the same number). People who prefer reduced motion see the final number
 * straight away. Screen readers get the final number only, not the counting.
 */
export function CountUp({ value, format = fmtNum, duration = 900 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)

  useEffect(() => {
    if (reduced() || !Number.isFinite(value)) {
      setShown(value)
      from.current = value
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const raw = a + (value - a) * eased
      const v = Number.isInteger(value) ? Math.round(raw) : raw
      setShown(v)
      from.current = v
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])

  return (
    <>
      <span className="sr-only">{format(value)}</span>
      <span aria-hidden="true">{format(shown)}</span>
    </>
  )
}
