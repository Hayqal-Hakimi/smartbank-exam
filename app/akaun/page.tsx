import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { auth, isGoogleAuthConfigured } from '@/auth'
import {
  APP_CONFIG,
  DONATION_WHATSAPP_NUMBER,
  PLAN_POLICIES,
  TRANSACTION_PLACES,
} from '@/lib/config'
import { formatRM } from '@/lib/format'
import { buildPaymentTelegramLinks } from '@/lib/telegram'
import { prisma } from '@/lib/prisma'
import { getUserQuotaStatus } from '@/lib/quota'
import { AkaunClient } from '@/components/akaun/akaun-client'

export const metadata: Metadata = { title: 'Akaun — SmartBank Study' }

const PLANS = [
  { id: 'PERCUMA' as const, nama: 'Percuma', harga: 'RM0', ciri: PLAN_POLICIES.PERCUMA.features },
  { id: 'PRO' as const, nama: 'PRO', harga: formatRM(PLAN_POLICIES.PRO.amountSen), ciri: PLAN_POLICIES.PRO.features },
  { id: 'MAX' as const, nama: 'MAX', harga: formatRM(PLAN_POLICIES.MAX.amountSen), ciri: PLAN_POLICIES.MAX.features },
]

const WHATSAPP_DONATION_URL = DONATION_WHATSAPP_NUMBER
  ? `https://wa.me/${DONATION_WHATSAPP_NUMBER}?text=${encodeURIComponent('Hai, saya berminat untuk menyumbang kepada SmartBank Study.')}`
  : null

const WHATSAPP_MAKLUM_BALAS_URL = DONATION_WHATSAPP_NUMBER
  ? `https://wa.me/${DONATION_WHATSAPP_NUMBER}?text=${encodeURIComponent('Saya ingin berkongsi maklum balas atau melaporkan pepijat di SmartBank Study.')}`
  : null

const PAYMENT_PROPS = {
  transactionPlaces: TRANSACTION_PLACES,
  paidPlanDurationDays: APP_CONFIG.paidPlanDurationDays,
  whatsappUrl: WHATSAPP_DONATION_URL,
  whatsappMaklumBalasUrl: WHATSAPP_MAKLUM_BALAS_URL,
} as const

type Props = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

export default async function AkaunPage({ searchParams }: Props) {
  const sp = searchParams ? await searchParams : {}
  const rawCb = typeof sp.callbackUrl === 'string' ? sp.callbackUrl : ''
  const callbackUrl =
    rawCb.startsWith('/') && !rawCb.startsWith('//') && !rawCb.includes('\\') ? rawCb : '/akaun'
  const session = await auth()

  if (!session?.user?.id) {
    return (
      <AkaunClient
        authenticated={false}
        callbackUrl={callbackUrl}
        googleConfigured={isGoogleAuthConfigured}
        localTest={APP_CONFIG.localTest}
        telegramLinks={{ PRO: null, MAX: null }}
        {...PAYMENT_PROPS}
        user={null}
        quota={{
          plan: 'PERCUMA',
          policy: {
            nama: PLAN_POLICIES.PERCUMA.nama,
            hargaLabel: PLAN_POLICIES.PERCUMA.hargaLabel,
            windowLabel: PLAN_POLICIES.PERCUMA.windowLabel,
            allowSaveSet: false,
          },
          pantasUsed: 0,
          pantasLimit: PLAN_POLICIES.PERCUMA.pantasLimit,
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

  const cookieStore = await cookies()
  const deviceToken = cookieStore.get(APP_CONFIG.deviceCookieName)?.value ?? null
  const [quota, devices, savedSets, payments] = await Promise.all([
    getUserQuotaStatus(session.user.id, new Date(), { deviceToken }),
    prisma.userDevice.findMany({
      where: { userId: session.user.id, revokedAt: null },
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
      select: { id: true, plan: true, transactionRef: true, tempat: true, status: true, reviewNote: true, createdAt: true },
    }),
  ])

  return (
    <AkaunClient
      authenticated
      callbackUrl={callbackUrl}
      googleConfigured={isGoogleAuthConfigured}
      localTest={APP_CONFIG.localTest}
      telegramLinks={buildPaymentTelegramLinks(session.user.id)}
      {...PAYMENT_PROPS}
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
        pantasUsed: quota.pantasUsed,
        pantasLimit: quota.pantasLimit,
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
