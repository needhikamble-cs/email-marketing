'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { Spinner } from '@/components/ui'
import { ZIcon, ZP } from '@/components/zc/icons'
import type { Answer, Insight, InsightsReport } from '@/lib/insights'

const TONE: Record<Insight['tone'], { label: string; chip: string; dot: string }> = {
  good: { label: 'Doing well', chip: 'bg-emerald-50 text-emerald-800', dot: 'bg-emerald-500' },
  watch: { label: 'Needs a look', chip: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
  tip: { label: 'Try this', chip: 'bg-lav-100 text-lav-700', dot: 'bg-lav-500' },
}

/** The most important findings first; the rest sit behind "Show all" so the card stays compact. */
const SHOW_FIRST = 3

interface Turn {
  id: number
  question: string
  answer?: Answer
  error?: string
}

/**
 * The Insights Assistant card. It shows findings worked out from the real database numbers for the
 * chosen date range, and answers typed or suggested questions. Everything is calculated on the server.
 */
export function InsightsAssistant({ query }: { query: string }) {
  const [report, setReport] = useState<InsightsReport | null>(null)
  const [error, setError] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [all, setAll] = useState(false)
  const seq = useRef(0)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let live = true
    setError('')
    void fetch(`/api/insights?${query}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error ?? 'Could not analyse your campaigns.')
        return d as InsightsReport
      })
      .then((d) => live && setReport(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : 'Could not analyse your campaigns.'))
    return () => {
      live = false
    }
  }, [query])

  async function ask(question: string) {
    const q = question.trim()
    if (!q || busy) return
    const id = ++seq.current
    setTurns((t) => [...t.slice(-3), { id, question: q }])
    setText('')
    setBusy(true)
    try {
      const params = new URLSearchParams(query)
      const body: Record<string, string> = { question: q }
      for (const k of ['range', 'from', 'to']) if (params.get(k)) body[k] = params.get(k)!
      const res = await fetch('/api/insights', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Could not answer that.')
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, answer: d as Answer } : x)))
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: e instanceof Error ? e.message : 'Could not answer that.' } : x)))
    } finally {
      setBusy(false)
      window.setTimeout(() => endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50)
    }
  }

  return (
    <section className="card flex min-w-0 flex-col overflow-hidden" aria-label="Insights Assistant">
      <div className="flex flex-wrap items-center gap-3 border-b border-lav-100 bg-gradient-to-r from-lav-50 via-white to-ice-50 px-5 py-4 sm:px-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lav-100 text-lav-700">
          <ZIcon d={ZP.sparkle} size={20} strokeWidth={1.7} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold tracking-tight text-ink-900">Insights Assistant</h2>
          <p className="text-[12.5px] text-ink-500">
            {report ? `Based on ${report.basis.messages.toLocaleString('en-IN')} messages in ${report.basis.campaigns} campaign${report.basis.campaigns === 1 ? '' : 's'}` : 'Reading your campaign numbers…'}
          </p>
        </div>
      </div>

      <div className="space-y-4 px-5 py-4 sm:px-6 sm:py-5">
        {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        {!report && !error && (
          <p className="flex items-center gap-2 py-4 text-sm text-ink-500">
            <Spinner /> Analysing…
          </p>
        )}

        {report && (
          <>
            <p className="text-[14px] leading-relaxed font-medium text-ink-900">{report.headline}</p>
            {report.insights.length > 0 && (
              <ul className="space-y-2.5">
                {report.insights.slice(0, all ? undefined : SHOW_FIRST).map((i, idx) => (
                  <li key={i.id} className="rise-in rounded-xl border border-hairline bg-white p-3.5 transition-colors hover:border-lav-200 hover:bg-lav-50/40" style={{ animationDelay: `${idx * 60}ms` }}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[i.tone].chip}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${TONE[i.tone].dot}`} />
                        {TONE[i.tone].label}
                      </span>
                      <h3 className="min-w-0 text-[14px] font-bold text-ink-900">{i.title}</h3>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-500">{i.detail}</p>
                    {i.href && (
                      <Link href={i.href} className="mt-1.5 inline-block text-[13px] font-semibold text-teal-600 hover:underline">
                        {i.hrefLabel ?? 'Open'} →
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {report.insights.length > SHOW_FIRST && (
              <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="-mt-1 text-[13px] font-semibold text-lav-700 hover:underline">
                {all ? 'Show fewer findings' : `Show all ${report.insights.length} findings`}
              </button>
            )}

            <div className="rounded-2xl bg-lav-50/70 p-3.5 sm:p-4">
              <p className="mb-2 text-[12px] font-semibold tracking-wide text-lav-700 uppercase">Ask about your campaigns</p>
              <div className="flex flex-wrap gap-1.5">
                {report.suggestedQuestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy}
                    onClick={() => void ask(s)}
                    className="rounded-full border border-lav-200 bg-white px-3 py-1.5 text-[12.5px] font-medium text-lav-700 transition hover:-translate-y-px hover:border-lav-500 disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>

              {turns.length > 0 && (
                <div className="mt-3 max-h-80 space-y-3 overflow-y-auto pr-1" aria-live="polite">
                  {turns.map((t) => (
                    <div key={t.id} className="space-y-2">
                      <p className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-lav-700 px-3.5 py-2 text-[13px] text-white">{t.question}</p>
                      <div className="max-w-[96%] rounded-2xl rounded-bl-md border border-lav-100 bg-white px-3.5 py-3 text-[13px] text-ink-700">
                        {t.error ? (
                          <p className="text-red-700">{t.error}</p>
                        ) : !t.answer ? (
                          <p className="flex items-center gap-2 text-ink-500">
                            <Spinner /> Checking your numbers…
                          </p>
                        ) : (
                          <>
                            <p className="font-semibold text-ink-900">{t.answer.text}</p>
                            {t.answer.bullets.length > 0 && (
                              <ul className="mt-1.5 list-disc space-y-1 pl-5 marker:text-lav-500">
                                {t.answer.bullets.map((b, i) => (
                                  <li key={i}>{b}</li>
                                ))}
                              </ul>
                            )}
                            {t.answer.links.length > 0 && (
                              <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                                {t.answer.links.map((l) => (
                                  <Link key={l.href + l.label} href={l.href} className="font-semibold text-teal-600 hover:underline">
                                    {l.label} →
                                  </Link>
                                ))}
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={endRef} />
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void ask(text)
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={300}
                  aria-label="Ask a question about your campaigns"
                  placeholder="For example: which campaign did best?"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-lav-200 bg-white px-3.5 text-[13.5px] text-ink-900 placeholder:text-ink-400 focus:border-lav-500"
                />
                <button
                  type="submit"
                  disabled={busy || !text.trim()}
                  aria-label="Ask"
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-lav-700 px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-45"
                >
                  <ZIcon d={ZP.send} size={15} /> <span className="hidden min-[400px]:inline">Ask</span>
                </button>
              </form>
            </div>

            <p className="text-[12px] leading-relaxed text-ink-400">
              Worked out on this server from your own campaign data. Nothing is sent to an outside service. Compared with your own earlier results, not industry figures. These are suggestions for you to review.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
