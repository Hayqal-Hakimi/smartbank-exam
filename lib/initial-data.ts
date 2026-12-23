import { cookies } from 'next/headers'
import { APP_CONFIG } from '@/lib/config'
import { auth } from '@/auth'
import { CHAPTERS } from '@/lib/chapters'
import { prisma } from '@/lib/prisma'
import { getUserQuotaStatus } from '@/lib/quota'

export async function getChapterCounts(
  userId: string | null,
): Promise<{ counts: Record<string, number>; personal: boolean }> {
  const seen = userId
    ? await prisma.generatedSetItem.findMany({
        where: { generatedSet: { userId } },
        select: { questionId: true },
        distinct: ['questionId'],
      })
    : []
  const grouped = await prisma.question.groupBy({
    by: ['babUtama'],
    where: {
      aktif: true,
      ...(seen.length > 0 ? { id: { notIn: seen.map((s) => s.questionId) } } : {}),
    },
    _count: { _all: true },
  })
  const counts: Record<string, number> = Object.fromEntries(CHAPTERS.map((c) => [c.kod, 0]))
  for (const row of grouped) {
    if (row.babUtama in counts) counts[row.babUtama] = row._count._all
  }
  return { counts, personal: Boolean(userId) }
}

export async function getInitialSkrin1Data() {
  const session = await auth()
  const userId = session?.user?.id ?? null
  const cookieStore = await cookies()
  const deviceToken = cookieStore.get(APP_CONFIG.deviceCookieName)?.value ?? null

  const [chapterData, q] = await Promise.all([
    getChapterCounts(userId),
    userId
      ? getUserQuotaStatus(userId, new Date(), { deviceToken }).catch(() => null)
      : Promise.resolve(null),
  ])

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

  return {
    initialChapters: chapterData,
    initialAccount,
  }
}
