import { NextResponse } from 'next/server'
import { CHAPTERS } from '@/lib/chapters'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

export async function GET() {
  try {
    const grouped = await prisma.question.groupBy({
      by: ['babUtama'],
      where: { aktif: true },
      _count: { _all: true },
    })

    const counts: Record<string, number> = Object.fromEntries(
      CHAPTERS.map((chapter) => [chapter.kod, 0]),
    )
    for (const row of grouped) {
      if (row.babUtama in counts) {
        counts[row.babUtama] = row._count._all
      }
    }

    return NextResponse.json({ counts })
  } catch (err) {
    return handleApiError(err)
  }
}
