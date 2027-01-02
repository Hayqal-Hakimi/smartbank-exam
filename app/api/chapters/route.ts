import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { getChapterCounts } from '@/lib/initial-data'
import { handleApiError } from '@/lib/api-helpers'

export async function GET() {
  try {
    const session = await auth()
    const chapterData = await getChapterCounts(session?.user?.id ?? null)
    const res = NextResponse.json(chapterData)
    if (!session?.user?.id) {
      res.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600')
    }
    return res
  } catch (err) {
    return handleApiError(err)
  }
}
