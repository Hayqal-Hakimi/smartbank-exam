import { NextResponse } from 'next/server'
import { auth } from '@/auth'
import { getChapterCounts } from '@/lib/initial-data'
import { handleApiError } from '@/lib/api-helpers'

export async function GET() {
  try {
    const session = await auth()
    const chapterData = await getChapterCounts(session?.user?.id ?? null)
    return NextResponse.json(chapterData)
  } catch (err) {
    return handleApiError(err)
  }
}
