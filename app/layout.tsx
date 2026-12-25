import type { Metadata, Viewport } from 'next'
import { Geist } from 'next/font/google'
import { AppShell } from '@/components/app-shell'
import './globals.css'

const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
})

export const metadata: Metadata = {
  title: 'SmartBank Study — Bank Soalan Sebenar',
  description: 'Praktik soalan ikut subjek.',
  generator: 'v0.app',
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
