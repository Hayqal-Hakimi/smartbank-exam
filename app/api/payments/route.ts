import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { PLAN_POLICIES } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

const paymentSchema = z.object({
  plan: z.enum(['RM5', 'RM10']),
  transactionRef: z.string().trim().min(4).max(80),
  nota: z.string().optional(),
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

    const payment = await prisma.paymentSubmission.create({
      data: {
        userId: session.user.id,
        plan: parsed.plan,
        amountSen: PLAN_POLICIES[parsed.plan].amountSen,
        transactionRef: parsed.transactionRef,
        nota: parsed.nota,
        status: 'PENDING',
      },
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
