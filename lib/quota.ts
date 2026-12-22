import type { PlanTier, Prisma, UsageAction } from '@prisma/client'
import { APP_CONFIG, PLAN_POLICIES, type PlanPolicy } from '@/lib/config'
import { prisma } from '@/lib/prisma'

export type QuotaSummary = {
  plan: PlanTier
  policy: PlanPolicy
  setUsed: number
  setLimit: number
  setRemaining: number
  pdfUsed: number
  pdfLimit: number
  pdfRemaining: number
  windowStart: Date
  resetAt: Date | null
  unlimited?: boolean
}

export class QuotaError extends Error {
  code: 'QUOTA_EXCEEDED' | 'DEVICE_CAP_REACHED' | 'UNAUTHORIZED' | 'PLAN_REQUIRED'
  status: number

  constructor(
    code: 'QUOTA_EXCEEDED' | 'DEVICE_CAP_REACHED' | 'UNAUTHORIZED' | 'PLAN_REQUIRED',
    message: string,
    status = 429,
  ) {
    super(message)
    this.code = code
    this.status = status
  }
}

export function isLocalTestUser(email: string | null | undefined): boolean {
  return Boolean(APP_CONFIG.localTest && email && email.toLowerCase() === APP_CONFIG.localTestEmail)
}

function localTestQuotaSummary(now: Date): QuotaSummary {
  const policy = PLAN_POLICIES.RM10
  const limit = APP_CONFIG.localTestLimit
  return {
    plan: 'RM10',
    policy,
    setUsed: 0,
    setLimit: limit,
    setRemaining: limit,
    pdfUsed: 0,
    pdfLimit: limit,
    pdfRemaining: limit,
    windowStart: getWindowStart(policy.windowHours, now),
    resetAt: null,
    unlimited: true,
  }
}

export function getEffectivePlan(
  plan: PlanTier,
  planExpiresAt: Date | null | undefined,
  now: Date = new Date(),
): PlanTier {
  if (plan === 'PERCUMA') return 'PERCUMA'
  if (planExpiresAt && planExpiresAt.getTime() <= now.getTime()) {
    return 'PERCUMA'
  }
  return plan
}

export function getWindowStart(windowHours: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - windowHours * 3600 * 1000)
}

export function computeQuotaSummary(params: {
  plan: PlanTier
  planExpiresAt?: Date | null
  events: Array<{ action: UsageAction; createdAt: Date }>
  now?: Date
}): QuotaSummary {
  const now = params.now ?? new Date()
  const effectivePlan = getEffectivePlan(params.plan, params.planExpiresAt, now)
  const policy = PLAN_POLICIES[effectivePlan]
  const windowStart = getWindowStart(policy.windowHours, now)

  const activeEvents = params.events.filter(
    (e) => e.createdAt.getTime() >= windowStart.getTime() && e.createdAt.getTime() <= now.getTime(),
  )

  const setEvents = activeEvents.filter((e) => e.action === 'SET_GENERATED')
  const pdfEvents = activeEvents.filter((e) => e.action === 'PDF_GENERATED')

  const oldestEvent = activeEvents.reduce<Date | null>(
    (min, e) => (!min || e.createdAt < min ? e.createdAt : min),
    null,
  )

  return {
    plan: effectivePlan,
    policy,
    setUsed: setEvents.length,
    setLimit: policy.setLimit,
    setRemaining: Math.max(0, policy.setLimit - setEvents.length),
    pdfUsed: pdfEvents.length,
    pdfLimit: policy.pdfLimit,
    pdfRemaining: Math.max(0, policy.pdfLimit - pdfEvents.length),
    windowStart,
    resetAt: oldestEvent ? new Date(oldestEvent.getTime() + policy.windowHours * 3600 * 1000) : null,
  }
}

export function getClientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = headers.get('x-real-ip')?.trim()
  return realIp ? realIp.slice(0, 64) : null
}

export async function getUserQuotaStatus(userId: string, now: Date = new Date()): Promise<QuotaSummary> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, plan: true, planExpiresAt: true },
  })
  if (!user) {
    throw new QuotaError('UNAUTHORIZED', 'Akaun pengguna tidak dijumpai.', 401)
  }
  if (isLocalTestUser(user.email)) return localTestQuotaSummary(now)

  const effectivePlan = getEffectivePlan(user.plan, user.planExpiresAt, now)
  const policy = PLAN_POLICIES[effectivePlan]
  const windowStart = getWindowStart(policy.windowHours, now)

  const events = await prisma.usageEvent.findMany({
    where: {
      userId,
      createdAt: { gte: windowStart, lte: now },
    },
    select: { action: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })

  return computeQuotaSummary({
    plan: user.plan,
    planExpiresAt: user.planExpiresAt,
    events,
    now,
  })
}

async function ensureDeviceAllowed(
  tx: Prisma.TransactionClient,
  params: {
    userId: string
    deviceToken: string | null
    userAgent?: string | null
    ipAddress?: string | null
    now: Date
  },
) {
  if (!params.deviceToken) return

  const existing = await tx.userDevice.findUnique({
    where: {
      userId_deviceToken: {
        userId: params.userId,
        deviceToken: params.deviceToken,
      },
    },
  })

  if (existing) {
    await tx.userDevice.update({
      where: { id: existing.id },
      data: {
        lastSeenAt: params.now,
        lastIp: params.ipAddress ?? existing.lastIp,
        userAgent: params.userAgent?.slice(0, 200) ?? existing.userAgent,
      },
    })
    return
  }

  const activeCount = await tx.userDevice.count({
    where: { userId: params.userId },
  })

  if (activeCount >= APP_CONFIG.maxDevicesPerUser) {
    throw new QuotaError(
      'DEVICE_CAP_REACHED',
      `Had ${APP_CONFIG.maxDevicesPerUser} peranti aktif telah dicapai. Urus atau buang peranti lama di halaman Akaun.`,
      403,
    )
  }

  await tx.userDevice.create({
    data: {
      userId: params.userId,
      deviceToken: params.deviceToken,
      userAgent: params.userAgent?.slice(0, 200) ?? null,
      lastIp: params.ipAddress ?? null,
      lastSeenAt: params.now,
    },
  })
}

export async function consumeQuotaAndRun<T>(
  params: {
    userId: string
    action: UsageAction
    deviceToken?: string | null
    userAgent?: string | null
    ipAddress?: string | null
    now?: Date
  },
  fn: (tx: Prisma.TransactionClient, plan: PlanTier) => Promise<{ result: T; refId?: string }>,
): Promise<{ result: T; quota: QuotaSummary }> {
  const now = params.now ?? new Date()

  return prisma.$transaction(async (tx) => {
    const lockedUsers = await tx.$queryRawUnsafe<
      Array<{ id: string; email: string | null; plan: PlanTier; planExpiresAt: Date | null }>
    >(
      `SELECT id, email, plan, "planExpiresAt" FROM app.users WHERE id = $1 FOR UPDATE`,
      params.userId,
    )

    const user = lockedUsers[0]
    if (!user) {
      throw new QuotaError('UNAUTHORIZED', 'Sila log masuk terlebih dahulu.', 401)
    }

    const effectivePlan = getEffectivePlan(user.plan, user.planExpiresAt, now)
    const localUnlimited = isLocalTestUser(user.email)

    if (localUnlimited) {
      const { result } = await fn(tx, effectivePlan)
      return { result, quota: localTestQuotaSummary(now) }
    }

    await ensureDeviceAllowed(tx, {
      userId: params.userId,
      deviceToken: params.deviceToken ?? null,
      userAgent: params.userAgent,
      ipAddress: params.ipAddress,
      now,
    })

    const policy = PLAN_POLICIES[effectivePlan]
    const windowStart = getWindowStart(policy.windowHours, now)

    const events = await tx.usageEvent.findMany({
      where: {
        userId: params.userId,
        createdAt: { gte: windowStart, lte: now },
      },
      select: { action: true, createdAt: true },
    })

    const summaryBefore = computeQuotaSummary({
      plan: user.plan,
      planExpiresAt: user.planExpiresAt,
      events,
      now,
    })

    if (params.action === 'SET_GENERATED' && summaryBefore.setRemaining <= 0) {
      throw new QuotaError(
        'QUOTA_EXCEEDED',
        `Had jana set (${summaryBefore.setLimit} set / ${policy.windowLabel}) telah habis. Naik taraf pelan di halaman Akaun.`,
        429,
      )
    }

    if (params.action === 'PDF_GENERATED' && summaryBefore.pdfRemaining <= 0) {
      throw new QuotaError(
        'QUOTA_EXCEEDED',
        `Had jana PDF (${summaryBefore.pdfLimit} PDF / ${policy.windowLabel}) telah habis. Naik taraf pelan di halaman Akaun.`,
        429,
      )
    }

    const { result, refId } = await fn(tx, effectivePlan)

    const createdEvent = await tx.usageEvent.create({
      data: {
        userId: params.userId,
        action: params.action,
        refId: refId ?? null,
        planAtTime: effectivePlan,
        ipAddress: params.ipAddress ?? null,
        deviceId: params.deviceToken ?? null,
        createdAt: now,
      },
      select: { action: true, createdAt: true },
    })

    const summaryAfter = computeQuotaSummary({
      plan: user.plan,
      planExpiresAt: user.planExpiresAt,
      events: [...events, createdEvent],
      now,
    })

    return { result, quota: summaryAfter }
  }, { maxWait: 10_000, timeout: 20_000 })
}
