import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { handleApiError } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { PLAN_POLICIES } from '@/lib/config'
import { getEffectivePlan } from '@/lib/quota'

const saveSetSchema = z.object({
  generatedSetId: z.string().min(1),
  nama: z.string().trim().min(1).max(120),
})

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Sila log masuk untuk meneruskan.', code: 'UNAUTHORIZED' },
        { status: 401 },
      )
    }

    const savedSets = await prisma.savedSet.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json({ savedSets })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Sila log masuk untuk meneruskan.', code: 'UNAUTHORIZED' },
        { status: 401 },
      )
    }
    const userId = session.user.id

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true, planExpiresAt: true },
    })
    if (!user) {
      return NextResponse.json(
        { error: 'Sila log masuk untuk meneruskan.', code: 'UNAUTHORIZED' },
        { status: 401 },
      )
    }

    const effectivePlan =
      session.user.role === 'ADMIN'
        ? 'MAX'
        : getEffectivePlan(user.plan, user.planExpiresAt)
    if (!PLAN_POLICIES[effectivePlan].allowSaveSet) {
      return NextResponse.json(
        {
          error: 'Simpan set hanya tersedia untuk pelan MAX.',
          code: 'PLAN_REQUIRED',
        },
        { status: 403 },
      )
    }

    const body = await request.json().catch(() => null)
    const { generatedSetId, nama } = saveSetSchema.parse(body)

    const generatedSet = await prisma.generatedSet.findFirst({
      where: { id: generatedSetId, userId },
      select: { id: true, jumlahMarkah: true },
    })
    if (!generatedSet) {
      return NextResponse.json(
        { error: 'Set soalan tidak ditemui.' },
        { status: 404 },
      )
    }

    const savedSet = await prisma.savedSet.create({
      data: {
        userId,
        generatedSetId: generatedSet.id,
        nama,
        jumlahMarkah: generatedSet.jumlahMarkah,
      },
    })

    return NextResponse.json({ savedSet }, { status: 201 })
  } catch (err) {
    return handleApiError(err)
  }
}
