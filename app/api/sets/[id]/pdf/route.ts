import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { attachDeviceCookie, getRequestMeta, handleApiError } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { consumeQuotaAndRun } from '@/lib/quota'
import { buildPdfManifest } from '@/lib/r2'

export async function POST(
  _request: NextRequest,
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
    const userId = session.user.id

    const { id } = await ctx.params
    const generatedSet = await prisma.generatedSet.findFirst({
      where: { id, userId },
      select: {
        id: true,
        items: {
          select: { question: { select: { id: true, imejKey: true, skemaKey: true } } },
        },
      },
    })
    if (!generatedSet) {
      return NextResponse.json(
        { error: 'Set soalan tidak ditemui.' },
        { status: 404 },
      )
    }

    const meta = await getRequestMeta()
    const { quota } = await consumeQuotaAndRun(
      {
        userId,
        action: 'PDF_GENERATED',
        deviceToken: meta.deviceToken,
        fingerprint: meta.fingerprint,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
      async () => ({ result: true, refId: generatedSet.id }),
    )

    const manifest = buildPdfManifest(
      generatedSet.items.map((item) => ({
        questionId: item.question.id,
        imejKey: item.question.imejKey,
        skemaKey: item.question.skemaKey,
      })),
    )

    const res = NextResponse.json({ ok: true, quota, manifest })
    return attachDeviceCookie(res, meta.deviceToken, meta.isNewDeviceCookie)
  } catch (err) {
    return handleApiError(err)
  }
}
