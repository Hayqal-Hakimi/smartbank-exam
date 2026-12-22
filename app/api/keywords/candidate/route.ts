import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { handleApiError } from '@/lib/api-helpers'
import { searchChapterKeywords } from '@/lib/kamus'
import { prisma } from '@/lib/prisma'

const keywordSchema = z.object({
  term: z.string().trim().min(2).max(80),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const { term } = keywordSchema.parse(body)
    const result = searchChapterKeywords(term)

    if (result.isUnknown) {
      await prisma.keywordCandidate.upsert({
        where: { term: result.query },
        create: { term: result.query },
        update: { hitCount: { increment: 1 } },
      })
    }

    return NextResponse.json({ recorded: result.isUnknown })
  } catch (err) {
    return handleApiError(err)
  }
}
