'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Layers, ListChecks, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'

const TABS = [
  { href: '/', label: 'Soalan Pantas', icon: ListChecks, match: (p: string) => p === '/' || p.startsWith('/soalan') },
  { href: '/set', label: 'Set Soalan', icon: Layers, match: (p: string) => p.startsWith('/set') },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const onAkaun = pathname.startsWith('/akaun')

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg">
      <header className="sticky top-0 z-20 border-b bg-surface">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <Link
            href="/"
            className="flex min-h-11 items-center gap-2 rounded-lg"
            aria-label="SmartBank Study — laman utama"
          >
            <span
              aria-hidden="true"
              className="flex size-8 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-fg"
            >
              SB
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-bold">SmartBank Study</span>
              <span className="text-xs text-muted">SPM Matematik</span>
            </span>
          </Link>
          <Link
            href="/akaun"
            aria-current={onAkaun ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold transition-colors duration-150 hover:border-primary hover:bg-accent',
              onAkaun ? 'border-primary bg-accent text-primary' : 'border-border bg-surface text-text',
            )}
          >
            <UserRound className="size-4" aria-hidden="true" />
            Akaun
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col px-4 pt-4 pb-24">{children}</main>

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md border-t bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="flex gap-2 p-2">
          {TABS.map((tab) => {
            const active = tab.match(pathname)
            const Icon = tab.icon
            return (
              <li key={tab.href} className="flex flex-1">
                <Link
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors duration-150',
                    active ? 'bg-accent text-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                  {tab.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
