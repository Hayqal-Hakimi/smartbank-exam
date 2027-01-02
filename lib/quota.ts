import type { PlanTier, Prisma, UsageAction, UserRole } from '@prisma/client'
import { APP_CONFIG, PLAN_POLICIES, type PlanPolicy } from '@/lib/config'
import { prisma } from '@/lib/prisma'

export type QuotaSummary = {
  plan: PlanTier
  policy: PlanPolicy
  pantasUsed: number
  pantasLimit: number
  pantasRemaining: number
  setUsed: number
  setLimit: number
  setRemaining: number
  pdfUsed: number
  pdfLimit: number | null
  pdfRemaining: number | null
  windowStart: Date
  resetAt: Date | null
  unlimited?: boolean
}

export type QuotaErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'DEVICE_CAP_REACHED'
  | 'UNAUTHORIZED'
  | 'STOCK_INSUFFICIENT'

export class QuotaError extends Error {
  code: QuotaErrorCode
  status: number

  constructor(code: QuotaErrorCode, message: string, status = 429) {
    super(message)
    this.code = code
    this.status = status
  }
}

export function isLocalTestUser(email: string | null | undefined): boolean {
  return Boolean(APP_CONFIG.localTest && email && email.toLowerCase() === APP_CONFIG.localTestEmail)
}

export function isAdminEmail(
  email: string | null | undefined,
  adminEmails: readonly string[] = APP_CONFIG.adminEmails,
): boolean {
  return Boolean(email && adminEmails.includes(email.toLowerCase()))
}

export function isAdminUser(
  user: { email?: string | null; role?: UserRole | null },
  adminEmails: readonly string[] = APP_CONFIG.adminEmails,
): boolean {
  return user.role === 'ADMIN' || isAdminEmail(user.email, adminEmails)
}

function unlimitedQuotaSummary(
  now: Date,
  limits: { pantas: number; set: number; pdf: number | null },
): QuotaSummary {
  return {
    plan: 'MAX',
    policy: PLAN_POLICIES.MAX,
    pantasUsed: 0,
    pantasLimit: limits.pantas,
    pantasRemaining: limits.pantas,
    setUsed: 0,
    setLimit: limits.set,
    setRemaining: limits.set,
    pdfUsed: 0,
    pdfLimit: limits.pdf,
    pdfRemaining: limits.pdf,
    windowStart: now,
    resetAt: null,
    unlimited: true,
  }
}

function localTestQuotaSummary(now: Date): QuotaSummary {
  const limit = APP_CONFIG.localTestLimit
  return unlimitedQuotaSummary(now, { pantas: limit, set: limit, pdf: limit })
}

function adminQuotaSummary(now: Date): QuotaSummary {
  const policy = PLAN_POLICIES.MAX
  return unlimitedQuotaSummary(now, {
    pantas: policy.pantasLimit,
    set: policy.setLimit,
    pdf: policy.pdfLimit,
  })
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

/**
 * Tetingkap reset tetap bermula pada tarikh pelan dibeli (pelan berbayar)
 * atau tarikh akaun dicipta (PERCUMA), bukan tetingkap bergerak.
 */
export function getQuotaAnchor(params: {
  effectivePlan: PlanTier
  planStartedAt?: Date | null
  planExpiresAt?: Date | null
  accountCreatedAt?: Date | null
  now?: Date
}): Date {
  if (params.effectivePlan !== 'PERCUMA') {
    if (params.planStartedAt) return params.planStartedAt
    if (params.planExpiresAt) {
      return new Date(
        params.planExpiresAt.getTime() - APP_CONFIG.paidPlanDurationDays * 86400 * 1000,
      )
    }
    return params.now ?? new Date()
  }
  return params.accountCreatedAt ?? params.now ?? new Date()
}

export function getQuotaWindow(
  policy: PlanPolicy,
  anchorAt: Date,
  now: Date = new Date(),
): { windowStart: Date; resetAt: Date } {
  const periodMs = policy.resetHours * 3600 * 1000
  const elapsed = Math.max(0, now.getTime() - anchorAt.getTime())
  const index = Math.floor(elapsed / periodMs)
  const windowStart = new Date(anchorAt.getTime() + index * periodMs)
  return {
    windowStart,
    resetAt: new Date(windowStart.getTime() + periodMs),
  }
}

export function computeQuotaSummary(params: {
  plan: PlanTier
  planExpiresAt?: Date | null
  planStartedAt?: Date | null
  accountCreatedAt?: Date | null
  anchorAt?: Date | null
  events: Array<{ action: UsageAction; createdAt: Date }>
  now: Date
}): QuotaSummary {
  const now = params.now
  const effectivePlan = getEffectivePlan(params.plan, params.planExpiresAt, now)
  const policy = PLAN_POLICIES[effectivePlan]
  const anchorAt =
    params.anchorAt ??
    getQuotaAnchor({
      effectivePlan,
      planStartedAt: params.planStartedAt,
      planExpiresAt: params.planExpiresAt,
      accountCreatedAt: params.accountCreatedAt,
      now,
    })
  const { windowStart, resetAt } = getQuotaWindow(policy, anchorAt, now)

  const activeEvents = params.events.filter(
    (e) => e.createdAt.getTime() >= windowStart.getTime() && e.createdAt.getTime() <= now.getTime(),
  )

  const pantasEvents = activeEvents.filter((e) => e.action === 'PANTAS_GENERATED')
  const setEvents = activeEvents.filter((e) => e.action === 'SET_GENERATED')
  const pdfEvents = activeEvents.filter((e) => e.action === 'PDF_GENERATED')

  return {
    plan: effectivePlan,
    policy,
    pantasUsed: pantasEvents.length,
    pantasLimit: policy.pantasLimit,
    pantasRemaining: Math.max(0, policy.pantasLimit - pantasEvents.length),
    setUsed: setEvents.length,
    setLimit: policy.setLimit,
    setRemaining: Math.max(0, policy.setLimit - setEvents.length),
    pdfUsed: pdfEvents.length,
    pdfLimit: policy.pdfLimit,
    pdfRemaining:
      policy.pdfLimit === null ? null : Math.max(0, policy.pdfLimit - pdfEvents.length),
    windowStart,
    resetAt,
  }
}

export function getClientIp(headers: Headers): string | null {
  const cfIp = headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp.slice(0, 64)
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const ip = forwarded.split(',')[0]?.trim()
    if (ip) return ip.slice(0, 64)
  }
  const realIp = headers.get('x-real-ip')?.trim()
  return realIp ? realIp.slice(0, 64) : null
}

type QuotaDb = Pick<Prisma.TransactionClient, 'usageEvent' | 'userDevice'>

async function resolveSharedDeviceScope(
  db: QuotaDb,
  params: { deviceToken?: string | null; fingerprint?: string | null },
): Promise<{ deviceTokens: string[]; fingerprints: string[]; anchorAt: Date | null }> {
  const or: Prisma.UserDeviceWhereInput[] = []
  if (params.deviceToken) or.push({ deviceToken: params.deviceToken })
  if (params.fingerprint) or.push({ fingerprint: params.fingerprint })
  const fingerprints = new Set<string>()
  if (params.fingerprint) fingerprints.add(params.fingerprint)
  if (or.length === 0) {
    return { deviceTokens: [], fingerprints: Array.from(fingerprints), anchorAt: null }
  }

  const rows = await db.userDevice.findMany({
    where: { OR: or, revokedAt: null },
    select: { deviceToken: true, fingerprint: true, createdAt: true },
  })
  const deviceTokens = Array.from(new Set(rows.map((r) => r.deviceToken)))
  for (const row of rows) {
    if (row.fingerprint) fingerprints.add(row.fingerprint)
  }
  const anchorAt = rows.reduce<Date | null>(
    (min, r) => (!min || r.createdAt < min ? r.createdAt : min),
    null,
  )
  return { deviceTokens, fingerprints: Array.from(fingerprints), anchorAt }
}

/** Kuota PERCUMA PANTAS/SET dikongsi pada aras peranti (event akaun lain pada token/fingerprint sama). */
async function findSharedFreeEvents(
  db: QuotaDb,
  params: {
    userId: string
    deviceTokens: string[]
    fingerprints: string[]
    windowStart: Date
    now: Date
  },
): Promise<Array<{ action: UsageAction; createdAt: Date }>> {
  const or: Prisma.UsageEventWhereInput[] = []
  if (params.deviceTokens.length > 0) or.push({ deviceId: { in: params.deviceTokens } })
  if (params.fingerprints.length > 0) or.push({ fingerprint: { in: params.fingerprints } })
  if (or.length === 0) return []
  return db.usageEvent.findMany({
    where: {
      userId: { not: params.userId },
      action: { in: ['PANTAS_GENERATED', 'SET_GENERATED'] },
      planAtTime: 'PERCUMA',
      OR: or,
      createdAt: { gte: params.windowStart, lte: params.now },
    },
    select: { action: true, createdAt: true },
  })
}

export async function getUserQuotaStatus(
  userId: string,
  now: Date = new Date(),
  opts?: { deviceToken?: string | null; fingerprint?: string | null },
): Promise<QuotaSummary> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      role: true,
      plan: true,
      planStartedAt: true,
      planExpiresAt: true,
      createdAt: true,
    },
  })
  if (!user) {
    throw new QuotaError('UNAUTHORIZED', 'Akaun pengguna tidak dijumpai.', 401)
  }
  if (isLocalTestUser(user.email)) return localTestQuotaSummary(now)
  if (isAdminUser(user)) return adminQuotaSummary(now)

  const effectivePlan = getEffectivePlan(user.plan, user.planExpiresAt, now)
  const policy = PLAN_POLICIES[effectivePlan]
  let anchorAt = getQuotaAnchor({
    effectivePlan,
    planStartedAt: user.planStartedAt,
    planExpiresAt: user.planExpiresAt,
    accountCreatedAt: user.createdAt,
    now,
  })

  let deviceTokens: string[] = []
  let fingerprints: string[] = []
  if (effectivePlan === 'PERCUMA') {
    const scope = await resolveSharedDeviceScope(prisma, {
      deviceToken: opts?.deviceToken,
      fingerprint: opts?.fingerprint,
    })
    deviceTokens = scope.deviceTokens
    fingerprints = scope.fingerprints
    if (scope.anchorAt && scope.anchorAt < anchorAt) anchorAt = scope.anchorAt
  }

  const { windowStart } = getQuotaWindow(policy, anchorAt, now)

  const [ownEvents, sharedEvents] = await Promise.all([
    prisma.usageEvent.findMany({
      where: {
        userId,
        createdAt: { gte: windowStart, lte: now },
      },
      select: { action: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
    findSharedFreeEvents(prisma, { userId, deviceTokens, fingerprints, windowStart, now }),
  ])

  return computeQuotaSummary({
    plan: user.plan,
    planStartedAt: user.planStartedAt,
    planExpiresAt: user.planExpiresAt,
    accountCreatedAt: user.createdAt,
    anchorAt,
    events: [...ownEvents, ...sharedEvents],
    now,
  })
}

async function ensureDeviceAllowed(
  tx: Prisma.TransactionClient,
  params: {
    userId: string
    deviceToken: string | null
    fingerprint?: string | null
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

  const cooldownMs = APP_CONFIG.deviceUnlinkCooldownHours * 3600 * 1000
  if (existing) {
    if (existing.revokedAt) {
      const cooldownEndsAt = existing.revokedAt.getTime() + cooldownMs
      if (params.now.getTime() < cooldownEndsAt) {
        const hoursLeft = Math.ceil((cooldownEndsAt - params.now.getTime()) / 3600000)
        throw new QuotaError(
          'DEVICE_CAP_REACHED',
          `Peranti ini baru dinyahpaut. Pautan semula dibenarkan selepas cooldown tamat (${hoursLeft} jam lagi).`,
          403,
        )
      }
    }
    await tx.userDevice.update({
      where: { id: existing.id },
      data: {
        revokedAt: null,
        lastSeenAt: params.now,
        lastIp: params.ipAddress ?? existing.lastIp,
        userAgent: params.userAgent?.slice(0, 200) ?? existing.userAgent,
        fingerprint: params.fingerprint ?? existing.fingerprint,
      },
    })
    return
  }

  const cooldownCutoff = new Date(params.now.getTime() - cooldownMs)

  // Had akaun berbeza per peranti (termasuk rekod nyahpaut dalam tempoh cooldown): akaun ke-(max+1) tidak boleh jana.
  const linked = await tx.userDevice.findMany({
    where: {
      AND: [
        { OR: [{ revokedAt: null }, { revokedAt: { gt: cooldownCutoff } }] },
        {
          OR: [
            { deviceToken: params.deviceToken },
            ...(params.fingerprint ? [{ fingerprint: params.fingerprint }] : []),
          ],
        },
      ],
    },
    select: { userId: true },
  })
  const linkedUsers = new Set(linked.map((row) => row.userId))
  if (
    !linkedUsers.has(params.userId) &&
    linkedUsers.size >= APP_CONFIG.maxAccountsPerDevice
  ) {
    throw new QuotaError(
      'DEVICE_CAP_REACHED',
      `Had ${APP_CONFIG.maxAccountsPerDevice} akaun berbeza bagi satu peranti telah dicapai. Akaun ini masih boleh log masuk, tetapi penjanaan disekat.`,
      403,
    )
  }

  const activeCount = await tx.userDevice.count({
    where: {
      userId: params.userId,
      OR: [{ revokedAt: null }, { revokedAt: { gt: cooldownCutoff } }],
    },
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
      fingerprint: params.fingerprint ?? null,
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
    fingerprint?: string | null
    userAgent?: string | null
    ipAddress?: string | null
    now?: Date
  },
  fn: (tx: Prisma.TransactionClient, plan: PlanTier) => Promise<{ result: T; refId?: string }>,
): Promise<{ result: T; quota: QuotaSummary }> {
  const now = params.now ?? new Date()

  return prisma.$transaction(async (tx) => {
    const lockedUsers = await tx.$queryRawUnsafe<
      Array<{
        id: string
        email: string | null
        role: UserRole
        plan: PlanTier
        planStartedAt: Date | null
        planExpiresAt: Date | null
        createdAt: Date
      }>
    >(
      `SELECT id, email, role, plan, "planStartedAt", "planExpiresAt", "createdAt" FROM app.users WHERE id = $1 FOR UPDATE`,
      params.userId,
    )

    const user = lockedUsers[0]
    if (!user) {
      throw new QuotaError('UNAUTHORIZED', 'Sila log masuk terlebih dahulu.', 401)
    }

    const effectivePlan = getEffectivePlan(user.plan, user.planExpiresAt, now)
    const localUnlimited = isLocalTestUser(user.email)
    const admin = isAdminUser(user)

    if (localUnlimited || admin) {
      const { result } = await fn(tx, admin ? 'MAX' : effectivePlan)
      return {
        result,
        quota: localUnlimited ? localTestQuotaSummary(now) : adminQuotaSummary(now),
      }
    }

    const lockKeys = Array.from(
      new Set(
        [
          params.deviceToken ? `tok:${params.deviceToken.trim().toLowerCase()}` : null,
          params.fingerprint ? `fp:${params.fingerprint.trim().toLowerCase()}` : null,
        ].filter((k): k is string => Boolean(k)),
      ),
    ).sort()
    for (const key of lockKeys) {
      await tx.$queryRawUnsafe(
        `SELECT pg_advisory_xact_lock(hashtext('sb_device:' || $1))::text AS lock`,
        key,
      )
    }

    await ensureDeviceAllowed(tx, {
      userId: params.userId,
      deviceToken: params.deviceToken ?? null,
      fingerprint: params.fingerprint ?? null,
      userAgent: params.userAgent,
      ipAddress: params.ipAddress,
      now,
    })

    const policy = PLAN_POLICIES[effectivePlan]
    let anchorAt = getQuotaAnchor({
      effectivePlan,
      planStartedAt: user.planStartedAt,
      planExpiresAt: user.planExpiresAt,
      accountCreatedAt: user.createdAt,
      now,
    })

    let deviceTokens: string[] = []
    let fingerprints: string[] = []
    if (effectivePlan === 'PERCUMA') {
      const scope = await resolveSharedDeviceScope(tx, {
        deviceToken: params.deviceToken,
        fingerprint: params.fingerprint,
      })
      deviceTokens = scope.deviceTokens
      fingerprints = scope.fingerprints
      if (scope.anchorAt && scope.anchorAt < anchorAt) anchorAt = scope.anchorAt
    }

    const { windowStart } = getQuotaWindow(policy, anchorAt, now)

    const [ownEvents, sharedEvents] = await Promise.all([
      tx.usageEvent.findMany({
        where: {
          userId: params.userId,
          createdAt: { gte: windowStart, lte: now },
        },
        select: { action: true, createdAt: true },
      }),
      findSharedFreeEvents(tx, {
        userId: params.userId,
        deviceTokens,
        fingerprints,
        windowStart,
        now,
      }),
    ])
    const events = [...ownEvents, ...sharedEvents]

    const summaryBefore = computeQuotaSummary({
      plan: user.plan,
      planStartedAt: user.planStartedAt,
      planExpiresAt: user.planExpiresAt,
      accountCreatedAt: user.createdAt,
      anchorAt,
      events,
      now,
    })

    if (params.action === 'PANTAS_GENERATED' && summaryBefore.pantasRemaining <= 0) {
      throw new QuotaError(
        'QUOTA_EXCEEDED',
        `Had Soalan Pantas (${summaryBefore.pantasLimit} / ${policy.windowLabel}) telah habis. Naik taraf pelan di halaman Akaun.`,
        429,
      )
    }

    if (params.action === 'SET_GENERATED' && summaryBefore.setRemaining <= 0) {
      throw new QuotaError(
        'QUOTA_EXCEEDED',
        `Had jana set (${summaryBefore.setLimit} set / ${policy.windowLabel}) telah habis. Naik taraf pelan di halaman Akaun.`,
        429,
      )
    }

    if (
      params.action === 'PDF_GENERATED' &&
      summaryBefore.pdfRemaining !== null &&
      summaryBefore.pdfRemaining <= 0
    ) {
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
        fingerprint: params.fingerprint ?? null,
        createdAt: now,
      },
      select: { action: true, createdAt: true },
    })

    const summaryAfter = computeQuotaSummary({
      plan: user.plan,
      planStartedAt: user.planStartedAt,
      planExpiresAt: user.planExpiresAt,
      accountCreatedAt: user.createdAt,
      anchorAt,
      events: [...events, createdEvent],
      now,
    })

    return { result, quota: summaryAfter }
  }, { maxWait: 10_000, timeout: 20_000 })
}
