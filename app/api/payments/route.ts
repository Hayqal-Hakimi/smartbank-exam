import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { APP_CONFIG, PLAN_POLICIES, TRANSACTION_PLACES } from '@/lib/config'
import { notifyAdminNewPayment } from '@/lib/telegram'
import { prisma } from '@/lib/prisma'
import { handleApiError, verifySameOrigin, withNoStore } from '@/lib/api-helpers'

const paymentSchema = z.object({
  plan: z.enum(['PRO', 'MAX']),
  transactionRef: z
    .string()
    .transform((v) => v.trim().toUpperCase().replace(/\s+/g, ''))
    .pipe(z.string().min(4).max(80)),
  tempat: z.enum(TRANSACTION_PLACES),
})

export async function POST(request: NextRequest) {
  try {
    const badOrigin = verifySameOrigin(request)
    if (badOrigin) return badOrigin
    const session = await auth()
    if (!session?.user) {
      return withNoStore(
        NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 }),
      )
    }

    const body = await request.json().catch(() => null)
    const parsed = paymentSchema.parse(body)

    const result = await prisma.$transaction(async (tx) => {
      const users = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM app.users WHERE id = $1 FOR UPDATE`,
        session.user.id,
      )
      if (users.length === 0) {
        return {
          status: 401 as const,
          body: { error: 'Sila log masuk untuk meneruskan.' },
        }
      }

      const existing = await tx.paymentSubmission.findUnique({
        where: { transactionRef: parsed.transactionRef },
        select: { id: true },
      })
      if (existing) {
        return {
          status: 409 as const,
          body: { error: 'ID transaksi ini sudah dihantar sebelum ini.' },
        }
      }

      const pendingCount = await tx.paymentSubmission.count({
        where: { userId: session.user.id, status: 'PENDING' },
      })
      if (pendingCount >= APP_CONFIG.maxPendingPaymentsPerUser) {
        return {
          status: 429 as const,
          body: {
            error: `Had ${APP_CONFIG.maxPendingPaymentsPerUser} permohonan bayaran menunggu semakan telah dicapai. Tunggu pentadbir menyemak permohonan sedia ada sebelum menghantar yang baharu.`,
          },
        }
      }

      const payment = await tx.paymentSubmission.create({
        data: {
          userId: session.user.id,
          plan: parsed.plan,
          amountSen: PLAN_POLICIES[parsed.plan].amountSen,
          transactionRef: parsed.transactionRef,
          tempat: parsed.tempat,
          status: 'PENDING',
        },
      })

      return { status: 201 as const, body: { payment }, payment }
    })

    if (!('payment' in result) || !result.payment) {
      return withNoStore(NextResponse.json(result.body, { status: result.status }))
    }

    await notifyAdminNewPayment({
      plan: parsed.plan,
      amountSen: result.payment.amountSen,
      transactionRef: result.payment.transactionRef,
      tempat: parsed.tempat,
      createdAt: result.payment.createdAt,
      userName: session.user.name ?? null,
      userEmail: session.user.email ?? null,
    })

    return withNoStore(NextResponse.json(result.body, { status: 201 }))
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') {
      return withNoStore(
        NextResponse.json(
          { error: 'ID transaksi ini sudah dihantar sebelum ini.' },
          { status: 409 },
        ),
      )
    }
    return handleApiError(err)
  }
}
