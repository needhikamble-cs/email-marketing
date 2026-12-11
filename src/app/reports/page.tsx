import { redirect } from 'next/navigation'

/** Reports now has four pages. The old single page lives on as Sent Campaigns. */
export default function ReportsIndex() {
  redirect('/reports/sent')
}
