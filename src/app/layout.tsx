import type { Metadata } from 'next'

import { AppShell } from '@/components/AppShell'

import './globals.css'

export const metadata: Metadata = {
  title: 'Envirocare — Email Campaigns',
  description: 'Personalised bulk email sending for Envirocare Labs client updates',
  icons: { icon: '/brand/envirocare-emblem.png' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-shell">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  )
}
