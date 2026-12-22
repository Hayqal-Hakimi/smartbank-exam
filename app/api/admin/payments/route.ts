import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { APP_CONFIG } from '@/lib/config'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

export async function GET() {
  try {
    const session = await auth()
    const email = session?.user?.email?.toLowerCase()
    const isAdmin =
      Boolean(session?.user) &&
      (session!.user.role === 'ADMIN' || (Boolean(email) && APP_CONFIG.adminEmails.includes(email!)))

    if (!isAdmin) {
      return NextResponse.json({ error: 'Akses pentadbir sahaja.' }, { status: 403 })
    }

    const payments = await prisma.paymentSubmission.findMany({
      include: {
        user: {
          select: { id: true, name: true, email: true, plan: true, planExpiresAt: true },
        },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    })

    return NextResponse.json({ payments })
  } catch (err) {
    return handleApiError(err)
  }
}
