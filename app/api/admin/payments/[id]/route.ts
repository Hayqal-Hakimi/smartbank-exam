import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { APP_CONFIG } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { handleApiError, verifySameOrigin, withNoStore } from '@/lib/api-helpers'

const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().max(200).optional(),
})

const PLAN_RANK: Record<string, number> = { PERCUMA: 0, PRO: 1, MAX: 2 }

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, ctx: RouteContext) {
  try {
    const badOrigin = verifySameOrigin(request)
    if (badOrigin) return badOrigin
    const session = await auth()
    const email = session?.user?.email?.toLowerCase()
    const isAdmin =
      Boolean(session?.user) &&
      (session!.user.role === 'ADMIN' || (Boolean(email) && APP_CONFIG.adminEmails.includes(email!)))

    if (!isAdmin) {
      return withNoStore(
        NextResponse.json({ error: 'Akses pentadbir sahaja.' }, { status: 403 }),
      )
    }

    const { id } = await ctx.params
    const body = await request.json().catch(() => null)
    const parsed = decisionSchema.parse(body)
    const reviewer = session!.user.email ?? session!.user.id
    const now = new Date()

    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.paymentSubmission.findUnique({ where: { id } })
      if (!payment) {
        return { status: 404 as const, body: { error: 'Permohonan bayaran tidak ditemui.' } }
      }
      if (payment.status !== 'PENDING') {
        return {
          status: 409 as const,
          body: { error: 'Permohonan telah diproses sebelum ini.' },
        }
      }

      if (parsed.decision === 'APPROVE') {
        await tx.$queryRawUnsafe(`SELECT id FROM app.users WHERE id = $1 FOR UPDATE`, payment.userId)
        const user = await tx.user.findUnique({
          where: { id: payment.userId },
          select: { plan: true, planStartedAt: true, planExpiresAt: true },
        })
        if (!user) {
          return { status: 404 as const, body: { error: 'Pengguna tidak ditemui.' } }
        }

        if (
          user.planExpiresAt !== null &&
          user.planExpiresAt.getTime() > now.getTime() &&
          PLAN_RANK[user.plan] > PLAN_RANK[payment.plan]
        ) {
          return {
            status: 409 as const,
            body: { error: 'Pengguna masih mempunyai pelan lebih tinggi yang aktif.' },
          }
        }

        const samePlanActive =
          user.plan === payment.plan &&
          user.planExpiresAt !== null &&
          user.planExpiresAt.getTime() > now.getTime()
        const baseTime = samePlanActive ? user.planExpiresAt!.getTime() : now.getTime()
        const planExpiresAt = new Date(
          baseTime + APP_CONFIG.paidPlanDurationDays * 86400 * 1000,
        )
        const planStartedAt = samePlanActive
          ? (user.planStartedAt ??
            new Date(user.planExpiresAt!.getTime() - APP_CONFIG.paidPlanDurationDays * 86400 * 1000))
          : now

        const updatedResult = await tx.paymentSubmission.updateMany({
          where: { id, status: 'PENDING' },
          data: {
            status: 'APPROVED',
            reviewedBy: reviewer,
            reviewedAt: now,
            reviewNote: null,
          },
        })
        if (updatedResult.count === 0) {
          return {
            status: 409 as const,
            body: { error: 'Permohonan telah diproses sebelum ini.' },
          }
        }
        await tx.user.update({
          where: { id: payment.userId },
          data: { plan: payment.plan, planStartedAt, planExpiresAt },
        })
        const updated = await tx.paymentSubmission.findUniqueOrThrow({ where: { id } })

        return { status: 200 as const, body: { ok: true, payment: updated } }
      }

      const updatedResult = await tx.paymentSubmission.updateMany({
        where: { id, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          reviewedBy: reviewer,
          reviewedAt: now,
          reviewNote: parsed.reason || null,
        },
      })
      if (updatedResult.count === 0) {
        return {
          status: 409 as const,
          body: { error: 'Permohonan telah diproses sebelum ini.' },
        }
      }
      const updated = await tx.paymentSubmission.findUniqueOrThrow({ where: { id } })

      return { status: 200 as const, body: { ok: true, payment: updated } }
    })

    return withNoStore(NextResponse.json(result.body, { status: result.status }))
  } catch (err) {
    return handleApiError(err)
  }
}
