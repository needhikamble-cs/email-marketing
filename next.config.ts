import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // exceljs and nodemailer are CommonJS/Node-native. Keep them external to the
  // server bundle so Next does not try to trace or re-bundle their internals.
  serverExternalPackages: ['exceljs', 'nodemailer'],
}

export default nextConfig
