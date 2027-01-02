import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { handleApiError, verifySameOrigin, withNoStore } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { PLAN_POLICIES } from '@/lib/config'
import { getEffectivePlan } from '@/lib/quota'

const saveSetSchema = z.object({
  generatedSetId: z.string().min(1),
  nama: z.string().trim().min(1).max(120),
})

export async function POST(request: NextRequest) {
  try {
    const badOrigin = verifySameOrigin(request)
    if (badOrigin) return badOrigin
    const session = await auth()
    if (!session?.user?.id) {
      return withNoStore(
        NextResponse.json(
          { error: 'Sila log masuk untuk meneruskan.', code: 'UNAUTHORIZED' },
          { status: 401 },
        ),
      )
    }
    const userId = session.user.id

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true, planExpiresAt: true },
    })
    if (!user) {
      return withNoStore(
        NextResponse.json(
          { error: 'Sila log masuk untuk meneruskan.', code: 'UNAUTHORIZED' },
          { status: 401 },
        ),
      )
    }

    const effectivePlan =
      session.user.role === 'ADMIN'
        ? 'MAX'
        : getEffectivePlan(user.plan, user.planExpiresAt)
    if (!PLAN_POLICIES[effectivePlan].allowSaveSet) {
      return withNoStore(
        NextResponse.json(
          {
            error: 'Simpan set hanya tersedia untuk pelan MAX.',
            code: 'PLAN_REQUIRED',
          },
          { status: 403 },
        ),
      )
    }

    const body = await request.json().catch(() => null)
    const { generatedSetId, nama } = saveSetSchema.parse(body)

    const generatedSet = await prisma.generatedSet.findFirst({
      where: { id: generatedSetId, userId },
      select: { id: true, jumlahMarkah: true },
    })
    if (!generatedSet) {
      return withNoStore(
        NextResponse.json({ error: 'Set soalan tidak ditemui.' }, { status: 404 }),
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

    return withNoStore(NextResponse.json({ savedSet }, { status: 201 }))
  } catch (err) {
    if ((err as { code?: string }).code === 'P2002') {
      return withNoStore(
        NextResponse.json({ error: 'Set ini sudah disimpan.' }, { status: 409 }),
      )
    }
    return handleApiError(err)
  }
}
