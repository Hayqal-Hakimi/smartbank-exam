import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'
import { AppShell } from '@/components/app-shell'
import { SITE_URL } from '@/lib/config'
import './globals.css'

const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'SmartBank Study — Bank Soalan Sebenar',
  description: 'Bank soalan Peperiksaan sebenar untuk praktik ikut subjek dan bab.',
  generator: 'v0.app',
  openGraph: {
    title: 'SmartBank Study — Bank Soalan Sebenar',
    description: 'Bank soalan Peperiksaan sebenar untuk praktik ikut subjek dan bab.',
    siteName: 'SmartBank Study',
    locale: 'ms_MY',
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light',
  themeColor: '#ffffff',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ms" className={`${geist.variable} bg-bg`}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  )
}
