import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { APP_CONFIG, PLAN_POLICIES } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { getUserQuotaStatus } from '@/lib/quota'
import {
  attachDeviceCookie,
  handleApiError,
  getRequestMeta,
  withNoStore,
} from '@/lib/api-helpers'

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user) {
      return withNoStore(
        NextResponse.json({
          authenticated: false,
          freePolicy: PLAN_POLICIES.PERCUMA,
        }),
      )
    }

    const userId = session.user.id
    const meta = await getRequestMeta()
    let deviceToken = meta.deviceToken
    if (meta.isNewDeviceCookie && meta.fingerprint) {
      const shared = await prisma.userDevice.findFirst({
        where: { fingerprint: meta.fingerprint, revokedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { deviceToken: true },
      })
      if (shared) deviceToken = shared.deviceToken
    }
    const [quota, devices, payments, savedSets] = await Promise.all([
      getUserQuotaStatus(userId, new Date(), { deviceToken, fingerprint: meta.fingerprint }),
      prisma.userDevice.findMany({
        where: { userId, revokedAt: null },
        orderBy: { lastSeenAt: 'desc' },
      }),
      prisma.paymentSubmission.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.savedSet.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
    ])

    const res = NextResponse.json({
      authenticated: true,
      user: {
        id: session.user.id,
        name: session.user.name ?? null,
        email: session.user.email ?? null,
        image: session.user.image ?? null,
        role: session.user.role,
      },
      quota,
      devices,
      payments,
      savedSets,
      maxDevices: APP_CONFIG.maxDevicesPerUser,
    })
    return withNoStore(attachDeviceCookie(res, deviceToken, meta.isNewDeviceCookie))
  } catch (err) {
    return handleApiError(err)
  }
}
