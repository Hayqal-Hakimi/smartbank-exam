import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { APP_CONFIG } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().max(200).optional(),
})

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(request: NextRequest, ctx: RouteContext) {
  try {
    const session = await auth()
    const email = session?.user?.email?.toLowerCase()
    const isAdmin =
      Boolean(session?.user) &&
      (session!.user.role === 'ADMIN' || (Boolean(email) && APP_CONFIG.adminEmails.includes(email!)))

    if (!isAdmin) {
      return NextResponse.json({ error: 'Akses pentadbir sahaja.' }, { status: 403 })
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
        const user = await tx.user.findUnique({
          where: { id: payment.userId },
          select: { plan: true, planStartedAt: true, planExpiresAt: true },
        })
        if (!user) {
          return { status: 404 as const, body: { error: 'Pengguna tidak ditemui.' } }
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

        const updated = await tx.paymentSubmission.update({
          where: { id },
          data: {
            status: 'APPROVED',
            reviewedBy: reviewer,
            reviewedAt: now,
            reviewNote: null,
          },
        })
        await tx.user.update({
          where: { id: payment.userId },
          data: { plan: payment.plan, planStartedAt, planExpiresAt },
        })

        return { status: 200 as const, body: { ok: true, payment: updated } }
      }

      const updated = await tx.paymentSubmission.update({
        where: { id },
        data: {
          status: 'REJECTED',
          reviewedBy: reviewer,
          reviewedAt: now,
          reviewNote: parsed.reason || null,
        },
      })

      return { status: 200 as const, body: { ok: true, payment: updated } }
    })

    return NextResponse.json(result.body, { status: result.status })
  } catch (err) {
    return handleApiError(err)
  }
}
