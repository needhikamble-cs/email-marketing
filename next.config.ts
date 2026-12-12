import type { NextConfig } from 'next'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants'

// `next dev` and `next start` must never share an output folder. When a dev
// server was started while the production app was running, it rewrote `.next`
// and deleted the CSS file the production pages pointed to, so the live app
// showed as unstyled HTML. Dev now writes to `.next-dev`; production keeps `.next`.
export default function config(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    // exceljs and nodemailer are CommonJS/Node-native. Keep them external to the
    // server bundle so Next does not try to trace or re-bundle their internals.
    serverExternalPackages: ['exceljs', 'nodemailer'],
  }
}
