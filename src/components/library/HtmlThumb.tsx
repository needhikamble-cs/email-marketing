'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * A scaled-down live look at an email. Give it the HTML (`html`) or the address of a preview
 * (`src`). The email is drawn at `width` px and shrunk to fit the box, so what you see is the
 * real layout. Scripts and forms are switched off inside the frame.
 */
export function HtmlThumb({ html, src, name, width = 640 }: { html?: string; src?: string; name: string; width?: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(el.clientWidth / width)
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [width])
  return (
    <div ref={box} className="relative h-full w-full overflow-hidden bg-white" aria-hidden="true">
      <iframe
        title={`Preview of ${name}`}
        {...(html !== undefined ? { srcDoc: html } : { src })}
        sandbox=""
        loading="lazy"
        tabIndex={-1}
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-white"
        style={{ width, height: 1100, transform: `scale(${scale})` }}
      />
    </div>
  )
}
