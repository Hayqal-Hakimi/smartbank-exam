import type { Metadata } from 'next'
import Link from 'next/link'
import { auth } from '@/auth'
import { APP_CONFIG } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { PageTitle } from '@/components/shared'
import { AdminPaymentsClient } from '@/components/admin/admin-payments-client'

export const metadata: Metadata = { title: 'Panel Admin — SmartBank Study' }

export default async function AdminPage() {
  const session = await auth()

  if (!session?.user?.id || session.user.role !== 'ADMIN') {
    return (
      <div className="flex flex-col gap-3">
        <PageTitle title="Akses Terhad" description="Halaman ini hanya untuk pentadbir." />
        <Link href="/akaun" className="text-sm font-semibold text-primary underline">
          Kembali ke Akaun
        </Link>
      </div>
    )
  }

  const since = new Date(Date.now() - 30 * 86400 * 1000)
  const [submissions, devices, events] = await Promise.all([
    prisma.paymentSubmission.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 50,
      include: {
        user: { select: { id: true, name: true, email: true, plan: true } },
      },
    }),
    prisma.userDevice.findMany({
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

  type AkaunRingkas = { id: string; name: string | null; email: string | null; plan: string }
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
  const perantiBerbilang = Array.from(deviceFlags.entries())
    .filter(([, v]) => v.akaun.size > 1)
    .sort((a, b) => b[1].akaun.size - a[1].akaun.size)
    .slice(0, 20)

  const ipFlags = new Map<string, { akaun: Map<string, AkaunRingkas>; terakhir: Date }>()
  for (const e of events) {
    if (!e.ipAddress) continue
    const entri = ipFlags.get(e.ipAddress) ?? { akaun: new Map(), terakhir: e.createdAt }
    entri.akaun.set(e.user.id, e.user)
    ipFlags.set(e.ipAddress, entri)
  }
  const ipBerbilang = Array.from(ipFlags.entries())
    .filter(([, v]) => v.akaun.size > 1)
    .sort((a, b) => b[1].akaun.size - a[1].akaun.size)
    .slice(0, 20)

  const maxAkaun = APP_CONFIG.maxAccountsPerDevice

  return (
    <div className="flex flex-1 flex-col gap-4 md:mx-auto md:w-full md:max-w-3xl">
      <PageTitle
        title="Semakan Bayaran Manual"
        description="Sahkan ID transaksi DuitNow / TNG pelajar untuk mengaktifkan pelan PRO atau MAX."
      />
      <AdminPaymentsClient
        initialItems={submissions.map((s) => ({
          id: s.id,
          plan: s.plan,
          amountSen: s.amountSen,
          transactionRef: s.transactionRef,
          nota: s.nota,
          status: s.status,
          createdAt: s.createdAt.toISOString(),
          user: s.user,
        }))}
      />

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">Flag peranti (akaun berbeza)</h2>
        <p className="text-xs text-muted">
          Had akaun berbeza per peranti: {maxAkaun}. Flag ini untuk semakan manusia — tiada blok automatik ikut IP.
        </p>
        {perantiBerbilang.length === 0 ? (
          <p className="text-xs text-muted">Tiada peranti dengan lebih 1 akaun.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {perantiBerbilang.map(([kunci, v]) => (
              <li key={kunci} className="rounded-md border px-2 py-2 text-xs">
                <p className={v.akaun.size > maxAkaun ? 'font-semibold text-danger' : 'font-semibold'}>
                  {`${v.akaun.size} akaun · ${v.token.size} token · ${kunci}`}
                </p>
                <p className="text-muted">
                  {Array.from(v.akaun.values())
                    .map((a) => `${a.email ?? a.name ?? a.id} (${a.plan})`)
                    .join(', ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <h2 className="text-sm font-semibold">Flag IP (30 hari, akaun berbeza)</h2>
        <p className="text-xs text-muted">IP sekolah/kongsi lazimnya dikongsi ramai — semak secara manual sahaja.</p>
        {ipBerbilang.length === 0 ? (
          <p className="text-xs text-muted">Tiada IP dengan lebih 1 akaun.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {ipBerbilang.map(([ip, v]) => (
              <li key={ip} className="rounded-md border px-2 py-2 text-xs">
                <p className="font-semibold">{`${v.akaun.size} akaun · ${ip}`}</p>
                <p className="text-muted">
                  {Array.from(v.akaun.values())
                    .map((a) => `${a.email ?? a.name ?? a.id} (${a.plan})`)
                    .join(', ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
