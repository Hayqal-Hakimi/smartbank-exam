import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { handleApiError } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { signedR2GetUrl } from '@/lib/r2'

export const runtime = 'nodejs'

/**
 * Imej soalan/skema tidak lagi dihidang dari URL R2 awam.
 * Log masuk wajib; setId wajib dan soalan mesti milik set pengguna itu.
 * Laluan: 302 ke signed URL pendek R2.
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
    let questionId: string
    try {
      questionId = decodeURIComponent(id)
    } catch {
      return NextResponse.json({ error: 'Imej tidak ditemui.' }, { status: 400 })
    }
    const sp = request.nextUrl.searchParams
    const jenis = sp.get('jenis') === 'skema' ? 'skema' : 'soalan'
    const setId = sp.get('setId')
    if (!setId) {
      return NextResponse.json({ error: 'Imej tidak ditemui.' }, { status: 404 })
    }

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { aktif: true, imejKey: true, skemaKey: true },
    })
    if (!question?.aktif) {
      return NextResponse.json({ error: 'Imej tidak ditemui.' }, { status: 404 })
    }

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

    const key = jenis === 'skema' ? question.skemaKey : question.imejKey
    const signedUrl = signedR2GetUrl(key)
    if (!signedUrl) {
      return NextResponse.json({ error: 'R2 belum dikonfigurasi.' }, { status: 503 })
    }

    const res = NextResponse.redirect(signedUrl, 302)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (err) {
    return handleApiError(err)
  }
}
