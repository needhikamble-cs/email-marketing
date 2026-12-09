/**
 * The report percentages, in one place, so the Reports list, the campaign
 * report and the tests cannot disagree.
 *
 * Every rate is "people out of messages ACCEPTED by the mail server" (Sent).
 * Failed and skipped rows are not in the denominator: they never left the app.
 * Numerators count each recipient once (unique), however many times they opened
 * or clicked. Total events are shown separately.
 */

export interface RateInputs {
  sent: number
  delivered: number
  opened: number
  clicked: number
  bounced: number
  unsubscribed: number
}

export interface Rates {
  delivery: number | null
  open: number | null
  click: number | null
  bounce: number | null
  unsubscribe: number | null
}

const rate = (n: number, d: number) => (d > 0 ? n / d : null)

export function rates(s: RateInputs): Rates {
  return {
    delivery: rate(s.delivered, s.sent),
    open: rate(s.opened, s.sent),
    click: rate(s.clicked, s.sent),
    bounce: rate(s.bounced, s.sent),
    unsubscribe: rate(s.unsubscribed, s.sent),
  }
}

/** 0.25 -> "25.0%"; null (nothing sent) -> "—". */
export const formatRate = (r: number | null) => (r === null ? '—' : `${(r * 100).toFixed(1)}%`)
