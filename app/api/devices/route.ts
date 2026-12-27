import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 })
    }

    const devices = await prisma.userDevice.findMany({
      where: { userId: session.user.id, revokedAt: null },
      orderBy: { lastSeenAt: 'desc' },
    })

    return NextResponse.json({ devices })
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 })
    }

    let id: string | null = request.nextUrl.searchParams.get('id')
    if (!id) {
      const body = await request.json().catch(() => null)
      if (body && typeof body === 'object' && typeof body.id === 'string') {
        id = body.id
      }
    }

    if (!id) {
      return NextResponse.json({ error: 'ID peranti diperlukan.' }, { status: 400 })
    }

    const result = await prisma.userDevice.updateMany({
      where: { id, userId: session.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    if (result.count === 0) {
      return NextResponse.json({ error: 'Peranti tidak ditemui.' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return handleApiError(err)
  }
}
