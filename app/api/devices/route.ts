import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { handleApiError, verifySameOrigin, withNoStore } from '@/lib/api-helpers'

export async function DELETE(request: NextRequest) {
  try {
    const badOrigin = verifySameOrigin(request)
    if (badOrigin) return badOrigin
    const session = await auth()
    if (!session?.user) {
      return withNoStore(
        NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 }),
      )
    }

    let id: string | null = request.nextUrl.searchParams.get('id')
    if (!id) {
      const body = await request.json().catch(() => null)
      if (body && typeof body === 'object' && typeof body.id === 'string') {
        id = body.id
      }
    }

    if (!id) {
      return withNoStore(NextResponse.json({ error: 'ID peranti diperlukan.' }, { status: 400 }))
    }

    const result = await prisma.userDevice.updateMany({
      where: { id, userId: session.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    if (result.count === 0) {
      return withNoStore(
        NextResponse.json({ error: 'Peranti tidak ditemui.' }, { status: 404 }),
      )
    }

    return withNoStore(NextResponse.json({ ok: true }))
  } catch (err) {
    return handleApiError(err)
  }
}
