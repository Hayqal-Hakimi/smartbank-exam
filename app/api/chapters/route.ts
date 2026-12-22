import { NextResponse } from 'next/server'
import { CHAPTERS } from '@/lib/chapters'
import { prisma } from '@/lib/prisma'
import { handleApiError } from '@/lib/api-helpers'

export async function GET() {
  try {
    const [grouped, tahunRows, negeriRows] = await Promise.all([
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
    ])

    const counts: Record<string, number> = Object.fromEntries(
      CHAPTERS.map((chapter) => [chapter.kod, 0]),
    )
    for (const row of grouped) {
      if (row.babUtama in counts) {
        counts[row.babUtama] = row._count._all
      }
    }

    const tahun = tahunRows
      .map((row) => row.tahun)
      .filter((value): value is number => value !== null)
    const negeri = negeriRows
      .map((row) => row.negeri)
      .filter((value): value is string => value !== null)

    return NextResponse.json({ counts, tahun, negeri })
  } catch (err) {
    return handleApiError(err)
  }
}
