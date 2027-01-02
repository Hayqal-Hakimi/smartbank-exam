import type { Metadata } from 'next'
import Link from 'next/link'
import { auth } from '@/auth'
import { APP_CONFIG } from '@/lib/config'
import { formatAdminPaymentDm } from '@/lib/telegram'
import { prisma } from '@/lib/prisma'
import { PageTitle } from '@/components/shared'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { signOutAction } from '@/app/akaun/actions'
import {
  AdminPaymentsClient,
  type DeviceFlag,
  type IpFlag,
} from '@/components/admin/admin-payments-client'

export const metadata: Metadata = { title: 'Panel Admin — SmartBank Study' }

type AkaunRingkas = { id: string; name: string | null; email: string | null; plan: string }

function ringkasAkaun(a: AkaunRingkas) {
  return { id: a.id, label: a.email ?? a.name ?? a.id, plan: a.plan }
}

export default async function AdminPage() {
  const session = await auth()

  if (!session?.user?.id || session.user.role !== 'ADMIN') {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[1120px] flex-col justify-center gap-4 px-4 py-8">
        <div className="flex max-w-md flex-col gap-4 rounded-lg border bg-surface p-5">
          <PageTitle title="Akses Terhad" description="Halaman ini hanya untuk pentadbir." />
          <Link href="/akaun" className={cn(buttonVariants({ variant: 'outline' }), 'w-fit')}>
            Kembali ke Akaun
          </Link>
        </div>
      </main>
    )
  }

  const email = session.user.email ?? ''
  const windowDays = APP_CONFIG.adminStatsWindowDays
  const since = new Date(Date.now() - windowDays * 86400 * 1000)
  const [submissions, pendingCount, approved30, rejected30, devices, events] = await Promise.all([
    prisma.paymentSubmission.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        user: { select: { id: true, name: true, email: true, plan: true } },
      },
    }),
    prisma.paymentSubmission.count({ where: { status: 'PENDING' } }),
    prisma.paymentSubmission.count({
      where: { status: 'APPROVED', reviewedAt: { gte: since } },
    }),
    prisma.paymentSubmission.count({
      where: { status: 'REJECTED', reviewedAt: { gte: since } },
    }),
    prisma.userDevice.findMany({
      where: { revokedAt: null },
      orderBy: { lastSeenAt: 'desc' },
      take: 500,
      select: {
        deviceToken: true,
        fingerprint: true,
        lastIp: true,
        lastSeenAt: true,
        user: { select: { id: true, name: true, email: true, plan: true } },
      },
    }),
    prisma.usageEvent.findMany({
      where: { ipAddress: { not: null }, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      select: {
        ipAddress: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true, plan: true } },
      },
    }),
  ])

  const deviceFlags = new Map<
    string,
    { akaun: Map<string, AkaunRingkas>; token: Set<string>; ip: Set<string>; terakhir: Date }
  >()
  for (const d of devices) {
    const kunci = d.fingerprint ? `fp:${d.fingerprint}` : `tok:${d.deviceToken}`
    const entri = deviceFlags.get(kunci) ?? {
      akaun: new Map<string, AkaunRingkas>(),
      token: new Set<string>(),
      ip: new Set<string>(),
      terakhir: d.lastSeenAt,
    }
    entri.akaun.set(d.user.id, d.user)
    entri.token.add(d.deviceToken)
    if (d.lastIp) entri.ip.add(d.lastIp)
    if (d.lastSeenAt > entri.terakhir) entri.terakhir = d.lastSeenAt
    deviceFlags.set(kunci, entri)
  }
  const maxAkaun = APP_CONFIG.maxAccountsPerDevice
  const perantiBerbilang: DeviceFlag[] = Array.from(deviceFlags.entries())
    .filter(([, v]) => v.akaun.size > 1)
    .sort((a, b) => b[1].akaun.size - a[1].akaun.size)
    .slice(0, 20)
    .map(([key, v]) => ({
      key,
      jumlahAkaun: v.akaun.size,
      jumlahToken: v.token.size,
      terakhir: v.terakhir.toISOString(),
      overLimit: v.akaun.size > maxAkaun,
      accounts: Array.from(v.akaun.values()).map(ringkasAkaun),
    }))

  const ipFlags = new Map<string, { akaun: Map<string, AkaunRingkas>; terakhir: Date }>()
  for (const e of events) {
    if (!e.ipAddress) continue
    const entri = ipFlags.get(e.ipAddress) ?? { akaun: new Map(), terakhir: e.createdAt }
    entri.akaun.set(e.user.id, e.user)
    if (e.createdAt > entri.terakhir) entri.terakhir = e.createdAt
    ipFlags.set(e.ipAddress, entri)
  }
  const ipBerbilang: IpFlag[] = Array.from(ipFlags.entries())
    .filter(([, v]) => v.akaun.size > 1)
    .sort((a, b) => b[1].akaun.size - a[1].akaun.size)
    .slice(0, 20)
    .map(([ip, v]) => ({
      ip,
      jumlahAkaun: v.akaun.size,
      terakhir: v.terakhir.toISOString(),
      accounts: Array.from(v.akaun.values()).map(ringkasAkaun),
    }))

  const latest = submissions[0]
  const telegramPreview = latest
    ? formatAdminPaymentDm({
        plan: latest.plan === 'MAX' ? 'MAX' : 'PRO',
        amountSen: latest.amountSen,
        transactionRef: latest.transactionRef,
        tempat: latest.tempat ?? '-',
        createdAt: latest.createdAt,
        userName: latest.user.name,
        userEmail: latest.user.email,
      })
    : null

  const items = [...submissions]
    .sort((a, b) => {
      const pa = a.status === 'PENDING' ? 0 : 1
      const pb = b.status === 'PENDING' ? 0 : 1
      if (pa !== pb) return pa - pb
      return b.createdAt.getTime() - a.createdAt.getTime()
    })
    .map((s) => ({
      id: s.id,
      plan: s.plan,
      amountSen: s.amountSen,
      transactionRef: s.transactionRef,
      tempat: s.tempat,
      reviewNote: s.reviewNote,
      status: s.status,
      createdAt: s.createdAt.toISOString(),
      user: s.user,
    }))

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-surface">
        <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex size-9 items-center justify-center rounded-lg bg-primary text-xs font-bold text-white"
            >
              SB
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold">SmartBank Study</span>
              <span className="text-[11px] text-muted">Panel Admin</span>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded bg-accent px-2 py-0.5 font-semibold text-primary">ADMIN</span>
            <span className="hidden max-w-40 truncate text-muted sm:inline">{email}</span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="min-h-11 rounded-md border bg-surface px-3 text-xs font-semibold hover:border-primary"
              >
                Log keluar
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-4 py-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-bold">Semakan Bayaran Manual</h1>
          <p className="text-xs text-muted">{`Log masuk sebagai ${email}`}</p>
        </div>
        <AdminPaymentsClient
          initialItems={items}
          stats={{ pending: pendingCount, approved30, rejected30 }}
          deviceFlags={perantiBerbilang}
          ipFlags={ipBerbilang}
          maxAkaun={maxAkaun}
          statsWindowDays={windowDays}
          paidPlanDurationDays={APP_CONFIG.paidPlanDurationDays}
          telegramPreview={telegramPreview}
        />
      </main>
    </div>
  )
}
