import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { APP_CONFIG, PLAN_POLICIES, TRANSACTION_PLACES } from '@/lib/config'
import { notifyAdminNewPayment } from '@/lib/telegram'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

const paymentSchema = z.object({
  plan: z.enum(['PRO', 'MAX']),
  transactionRef: z.string().trim().min(4).max(80),
  tempat: z.enum(TRANSACTION_PLACES),
})

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 })
    }

    const payments = await prisma.paymentSubmission.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ payments })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 })
    }

    const body = await request.json().catch(() => null)
    const parsed = paymentSchema.parse(body)

    const existing = await prisma.paymentSubmission.findUnique({
      where: { transactionRef: parsed.transactionRef },
      select: { id: true },
    })
    if (existing) {
      return NextResponse.json(
        { error: 'ID transaksi ini sudah dihantar sebelum ini.' },
        { status: 409 },
      )
    }

    const pendingCount = await prisma.paymentSubmission.count({
      where: { userId: session.user.id, status: 'PENDING' },
    })
    if (pendingCount >= APP_CONFIG.maxPendingPaymentsPerUser) {
      return NextResponse.json(
        {
          error: `Had ${APP_CONFIG.maxPendingPaymentsPerUser} permohonan bayaran menunggu semakan telah dicapai. Tunggu pentadbir menyemak permohonan sedia ada sebelum menghantar yang baharu.`,
        },
        { status: 429 },
      )
    }

    const payment = await prisma.paymentSubmission.create({
      data: {
        userId: session.user.id,
        plan: parsed.plan,
        amountSen: PLAN_POLICIES[parsed.plan].amountSen,
        transactionRef: parsed.transactionRef,
        tempat: parsed.tempat,
        status: 'PENDING',
      },
    })

    await notifyAdminNewPayment({
      plan: parsed.plan,
      amountSen: payment.amountSen,
      transactionRef: payment.transactionRef,
      tempat: parsed.tempat,
      createdAt: payment.createdAt,
      userName: session.user.name ?? null,
      userEmail: session.user.email ?? null,
    })

    return NextResponse.json({ payment }, { status: 201 })
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') {
      return NextResponse.json(
        { error: 'ID transaksi ini sudah dihantar sebelum ini.' },
        { status: 409 },
      )
    }
    return handleApiError(err)
  }
}
