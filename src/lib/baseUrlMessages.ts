/** Safe to import from browser code (no Node-only imports). */

export type BaseUrlProblem = '' | 'missing' | 'local' | 'insecure'

export function sendBlockMessage(problem: BaseUrlProblem): string {
  switch (problem) {
    case 'missing':
      return 'PUBLIC_BASE_URL is not set. Every email carries open, click and unsubscribe links, which need the public web address of this app. Add it to .env.local and restart.'
    case 'local':
      return 'PUBLIC_BASE_URL points at this computer (localhost or a private address), so recipients could not reach the open, click or unsubscribe links, and tracking would show nothing. Set it to the public https address of this app in .env.local and restart. Test emails can still be sent.'
    case 'insecure':
      return 'PUBLIC_BASE_URL starts with http://, not https://. Many mail apps block plain-http images and links, and the one-click Unsubscribe button may not appear. Set it to the https address in .env.local and restart. Test emails can still be sent.'
    default:
      return ''
  }
}
