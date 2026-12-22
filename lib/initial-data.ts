import { auth } from '@/auth'
import { CHAPTERS } from '@/lib/chapters'
import { prisma } from '@/lib/prisma'
import { getUserQuotaStatus } from '@/lib/quota'

export async function getInitialSkrin1Data() {
  const [grouped, tahunRows, negeriRows, session] = await Promise.all([
    prisma.question.groupBy({
      by: ['babUtama'],
      where: { aktif: true },
      _count: { _all: true },
    }),
    prisma.question.groupBy({
      by: ['tahun'],
      where: { aktif: true, tahun: { not: null } },
      orderBy: { tahun: 'asc' },
    }),
    prisma.question.groupBy({
      by: ['negeri'],
      where: { aktif: true, negeri: { not: null } },
      orderBy: { negeri: 'asc' },
    }),
    auth(),
  ])

  const counts: Record<string, number> = Object.fromEntries(CHAPTERS.map((c) => [c.kod, 0]))
  for (const row of grouped) {
    if (row.babUtama in counts) counts[row.babUtama] = row._count._all
  }

  const years = tahunRows.map((r) => r.tahun).filter((v): v is number => v !== null)
  const states = negeriRows.map((r) => r.negeri).filter((v): v is string => v !== null)

  let initialAccount: {
    authenticated: boolean
    quota?: {
      plan?: string
      setRemaining: number
      pdfRemaining: number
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
          setRemaining: q.setRemaining,
          pdfRemaining: q.pdfRemaining,
          windowLabel: q.policy.windowLabel,
          unlimited: q.unlimited,
        },
      }
    }
  }

  return {
    initialChapters: { counts, years, states },
    initialAccount,
  }
}
