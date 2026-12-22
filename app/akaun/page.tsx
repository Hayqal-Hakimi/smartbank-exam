import type { Metadata } from 'next'
import { auth, isGoogleAuthConfigured } from '@/auth'
import { APP_CONFIG, PAYMENT_INFO, PLAN_POLICIES } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { getUserQuotaStatus } from '@/lib/quota'
import { AkaunClient } from '@/components/akaun/akaun-client'

export const metadata: Metadata = { title: 'Akaun — SmartBank Study' }

const PLANS = [
  { id: 'PERCUMA' as const, nama: 'Percuma', harga: 'RM0', ciri: PLAN_POLICIES.PERCUMA.features },
  { id: 'RM5' as const, nama: 'RM5', harga: 'RM5', ciri: PLAN_POLICIES.RM5.features },
  { id: 'RM10' as const, nama: 'RM10', harga: 'RM10', ciri: PLAN_POLICIES.RM10.features },
]

export default async function AkaunPage() {
  const session = await auth()

  if (!session?.user?.id) {
    return (
      <AkaunClient
        authenticated={false}
        googleConfigured={isGoogleAuthConfigured}
        localTest={APP_CONFIG.localTest}
        paymentQrPath={PAYMENT_INFO.qrImagePath}
        paymentRecipient={PAYMENT_INFO.recipientName}
        paymentHint={PAYMENT_INFO.accountHint}
        user={null}
        quota={{
          plan: 'PERCUMA',
          policy: {
            nama: PLAN_POLICIES.PERCUMA.nama,
            hargaLabel: PLAN_POLICIES.PERCUMA.hargaLabel,
            windowLabel: PLAN_POLICIES.PERCUMA.windowLabel,
            allowSaveSet: false,
          },
          setUsed: 0,
          setLimit: PLAN_POLICIES.PERCUMA.setLimit,
          pdfUsed: 0,
          pdfLimit: PLAN_POLICIES.PERCUMA.pdfLimit,
        }}
        devices={[]}
        maxDevices={APP_CONFIG.maxDevicesPerUser}
        savedSets={[]}
        payments={[]}
        plans={PLANS}
      />
    )
  }

  const [quota, devices, savedSets, payments] = await Promise.all([
    getUserQuotaStatus(session.user.id),
    prisma.userDevice.findMany({
      where: { userId: session.user.id },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, userAgent: true, lastIp: true, lastSeenAt: true },
    }),
    prisma.savedSet.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
      select: { id: true, generatedSetId: true, nama: true, jumlahMarkah: true, createdAt: true },
    }),
    prisma.paymentSubmission.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, plan: true, transactionRef: true, status: true, createdAt: true },
    }),
  ])

  return (
    <AkaunClient
      authenticated
      googleConfigured={isGoogleAuthConfigured}
      localTest={APP_CONFIG.localTest}
      paymentQrPath={PAYMENT_INFO.qrImagePath}
      paymentRecipient={PAYMENT_INFO.recipientName}
      paymentHint={PAYMENT_INFO.accountHint}
      user={{
        id: session.user.id,
        name: session.user.name ?? null,
        email: session.user.email ?? null,
        role: session.user.role,
      }}
      quota={{
        plan: quota.plan,
        policy: {
          nama: quota.policy.nama,
          hargaLabel: quota.policy.hargaLabel,
          windowLabel: quota.policy.windowLabel,
          allowSaveSet: quota.policy.allowSaveSet,
        },
        setUsed: quota.setUsed,
        setLimit: quota.setLimit,
        pdfUsed: quota.pdfUsed,
        pdfLimit: quota.pdfLimit,
        unlimited: quota.unlimited,
      }}
      devices={devices.map((d) => ({
        ...d,
        lastSeenAt: d.lastSeenAt.toISOString(),
      }))}
      maxDevices={APP_CONFIG.maxDevicesPerUser}
      savedSets={savedSets.map((s) => ({
        ...s,
        createdAt: s.createdAt.toISOString(),
      }))}
      payments={payments.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
      }))}
      plans={PLANS}
    />
  )
}
