'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Layers, ListChecks, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'

const TABS_SUBJEK = [
  { href: '/', label: 'Subjek', icon: Layers, match: (p: string) => p === '/' },
]

const TABS_MATEMATIK = [
  {
    href: '/matematik',
    label: 'Soalan Pantas',
    icon: ListChecks,
    match: (p: string) => p === '/matematik' || p.startsWith('/soalan') || p.startsWith('/pantas'),
  },
  { href: '/matematik/set', label: 'Set Soalan', icon: Layers, match: (p: string) => p.startsWith('/matematik/set') },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const onAkaun = pathname.startsWith('/akaun')
  const onAdmin = pathname.startsWith('/admin')
  const diMatematik = pathname.startsWith('/matematik')
  const tabs = diMatematik ? TABS_MATEMATIK : TABS_SUBJEK
  const modFokus =
    pathname.startsWith('/soalan') || pathname.startsWith('/pantas') || pathname.startsWith('/matematik/set/hasil')
  const adaBarBawah =
    pathname === '/matematik' || pathname === '/matematik/set' || pathname === '/matematik/set/hasil'

  if (onAdmin) return <>{children}</>

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg md:max-w-5xl">
      {!modFokus && (
      <header className="sticky top-0 z-20 border-b bg-surface">
        <div className="flex h-14 items-center justify-between gap-3 px-4 md:px-6">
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
              <span className="text-xs text-muted">Bank Soalan Sebenar</span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-1 md:flex">
            {tabs.map((tab) => {
              const active = tab.match(pathname)
              const Icon = tab.icon
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-[color,background-color,transform] duration-150 motion-safe:active:scale-[0.98] motion-reduce:transition-none',
                    active ? 'bg-accent text-primary' : 'text-muted hover:bg-surface-2 hover:text-text',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {tab.label}
                </Link>
              )
            })}
          </nav>

          <Link
            href="/akaun"
            aria-current={onAkaun ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold transition-[color,background-color,border-color,transform] duration-150 hover:border-primary hover:bg-accent motion-safe:active:scale-[0.98] motion-reduce:transition-none',
              onAkaun ? 'border-primary bg-accent text-primary' : 'border-border bg-surface text-text',
            )}
          >
            <UserRound className="size-4" aria-hidden="true" />
            Akaun
          </Link>
        </div>
      </header>
      )}

      <main
        className={cn(
          'flex flex-1 flex-col px-4 pt-4 md:px-6 md:pt-6',
          adaBarBawah
            ? !modFokus
              ? 'pb-[calc(73px+env(safe-area-inset-bottom))] md:pb-0'
              : 'pb-0'
            : 'pb-10',
        )}
      >
        {children}
      </main>

      {!modFokus && (
      <footer className="border-t px-4 py-4 md:px-6">
        <nav aria-label="Pautan sah" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <Link href="/privasi" className="inline-flex min-h-11 items-center hover:text-text hover:underline">
            Dasar Privasi
          </Link>
          <Link href="/terma" className="inline-flex min-h-11 items-center hover:text-text hover:underline">
            Terma Perkhidmatan
          </Link>
        </nav>
      </footer>
      )}

      {!modFokus && diMatematik && (
      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md border-t bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="flex gap-2 p-2">
          {tabs.map((tab) => {
            const active = tab.match(pathname)
            const Icon = tab.icon
            return (
              <li key={tab.href} className="flex flex-1">
                <Link
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-md text-xs font-semibold transition-[color,background-color,transform] duration-150 motion-safe:active:scale-[0.98] motion-reduce:transition-none',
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
      )}
    </div>
  )
}
