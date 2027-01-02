import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { auth } from '@/auth'
import { handleApiError, verifySameOrigin, withNoStore } from '@/lib/api-helpers'
import { searchChapterKeywords } from '@/lib/kamus'
import { prisma } from '@/lib/prisma'

const MAX_CANDIDATES_PER_DAY = 20

const keywordSchema = z.object({
  term: z.string().trim().min(2).max(80),
})

export async function POST(request: NextRequest) {
  try {
    const badOrigin = verifySameOrigin(request)
    if (badOrigin) return badOrigin
    const session = await auth()
    if (!session?.user?.id) {
      return withNoStore(
        NextResponse.json({ error: 'Sila log masuk untuk meneruskan.' }, { status: 401 }),
      )
    }

    const body = await request.json().catch(() => null)
    const { term } = keywordSchema.parse(body)
    const result = searchChapterKeywords(term)

    if (result.isUnknown) {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
      const recentCount = await prisma.keywordCandidate.count({
        where: { lastUserId: session.user.id, updatedAt: { gte: since } },
      })
      if (recentCount >= MAX_CANDIDATES_PER_DAY) {
        return withNoStore(
          NextResponse.json(
            { error: 'Had calon kata kunci harian telah dicapai.' },
            { status: 429 },
          ),
        )
      }

      await prisma.keywordCandidate.upsert({
        where: { term: result.query },
        create: { term: result.query, lastUserId: session.user.id },
        update: { hitCount: { increment: 1 }, lastUserId: session.user.id },
      })
    }

    return withNoStore(NextResponse.json({ recorded: result.isUnknown }))
  } catch (err) {
    return handleApiError(err)
  }
}
