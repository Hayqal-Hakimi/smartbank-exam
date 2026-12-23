import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { handleApiError } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { signedR2GetUrl } from '@/lib/r2'

export const runtime = 'nodejs'

/**
 * Imej soalan/skema tidak lagi dihidang dari URL R2 awam.
 * Log masuk wajib; bila setId diberi, soalan mesti milik set pengguna itu.
 * Laluan biasa: 302 ke signed URL pendek. `stream=1`: proksi bait untuk PDF.
 */
export async function GET(
  request: NextRequest,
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
    const questionId = decodeURIComponent(id)
    const sp = request.nextUrl.searchParams
    const jenis = sp.get('jenis') === 'skema' ? 'skema' : 'soalan'
    const setId = sp.get('setId')
    const stream = sp.get('stream') === '1'

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { aktif: true, imejKey: true, skemaKey: true },
    })
    if (!question?.aktif) {
      return NextResponse.json({ error: 'Imej tidak ditemui.' }, { status: 404 })
    }

    if (setId) {
      const item = await prisma.generatedSetItem.findFirst({
        where: {
          questionId,
          generatedSet: { id: setId, userId: session.user.id },
        },
        select: { id: true },
      })
      if (!item) {
        return NextResponse.json({ error: 'Imej tidak ditemui.' }, { status: 404 })
      }
    }

    const key = jenis === 'skema' ? question.skemaKey : question.imejKey
    const signedUrl = signedR2GetUrl(key)
    if (!signedUrl) {
      return NextResponse.json({ error: 'R2 belum dikonfigurasi.' }, { status: 503 })
    }

    if (stream) {
      const upstream = await fetch(signedUrl)
      if (!upstream.ok || !upstream.body) {
        return NextResponse.json({ error: 'Imej tidak dapat dimuatkan.' }, { status: 502 })
      }
      return new NextResponse(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': upstream.headers.get('content-type') ?? 'image/jpeg',
          'Cache-Control': 'private, no-store',
        },
      })
    }

    const res = NextResponse.redirect(signedUrl, 302)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (err) {
    return handleApiError(err)
  }
}
