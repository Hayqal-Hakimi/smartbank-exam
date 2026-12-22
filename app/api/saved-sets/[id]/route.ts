import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { handleApiError } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'

export async function DELETE(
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
    const deleted = await prisma.savedSet.deleteMany({
      where: { id, userId: session.user.id },
    })

    if (deleted.count === 0) {
      return NextResponse.json(
        { error: 'Set disimpan tidak ditemui.' },
        { status: 404 },
      )
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return handleApiError(err)
  }
}
