import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { handleApiError } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { buildR2Url } from '@/lib/r2'

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'Sila log masuk untuk meneruskan.', code: 'UNAUTHORIZED' },
        { status: 401 },
      )
    }

    const { id } = await ctx.params
    const generatedSet = await prisma.generatedSet.findFirst({
      where: { id, userId: session.user.id },
      include: {
        items: {
          orderBy: { turutan: 'asc' },
          include: { question: true },
        },
      },
    })

    if (!generatedSet) {
      return NextResponse.json(
        { error: 'Set soalan tidak ditemui.' },
        { status: 404 },
      )
    }

    const set = {
      ...generatedSet,
      items: generatedSet.items.map((item) => ({
        ...item,
        imejUrl: buildR2Url(item.question.imejKey),
        skemaUrl: buildR2Url(item.question.skemaKey),
      })),
    }

    return NextResponse.json({ set })
  } catch (err) {
    return handleApiError(err)
  }
}
