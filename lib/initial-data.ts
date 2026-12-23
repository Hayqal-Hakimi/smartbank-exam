import { auth } from '@/auth'
import { CHAPTERS } from '@/lib/chapters'
import { prisma } from '@/lib/prisma'
import { getUserQuotaStatus } from '@/lib/quota'

export async function getInitialSkrin1Data() {
  const [grouped, session] = await Promise.all([
    prisma.question.groupBy({
      by: ['babUtama'],
      where: { aktif: true },
      _count: { _all: true },
    }),
    auth(),
  ])

  const counts: Record<string, number> = Object.fromEntries(CHAPTERS.map((c) => [c.kod, 0]))
  for (const row of grouped) {
    if (row.babUtama in counts) counts[row.babUtama] = row._count._all
  }

  let initialAccount: {
    authenticated: boolean
    quota?: {
      plan?: string
      pantasRemaining: number
      setRemaining: number
      pdfRemaining: number | null
      windowLabel?: string
      unlimited?: boolean
    } | null
  } = { authenticated: false }

  if (session?.user?.id) {
    const q = await getUserQuotaStatus(session.user.id).catch(() => null)
    if (q) {
      initialAccount = {
        authenticated: true,
        quota: {
          plan: q.plan,
          pantasRemaining: q.pantasRemaining,
          setRemaining: q.setRemaining,
          pdfRemaining: q.pdfRemaining,
          windowLabel: q.policy.windowLabel,
          unlimited: q.unlimited,
        },
      }
    }
  }

  return {
    initialChapters: { counts },
    initialAccount,
  }
}
