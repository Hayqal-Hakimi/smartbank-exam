import { cache } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { auth } from '@/auth'
import { prisma } from '@/lib/prisma'
import { getChapter } from '@/lib/chapters'
import { buildImejUrl } from '@/lib/r2'
import { AnswerBadge, ChapterChip, NeutralChip, QuestionImagePlaceholder } from '@/components/shared'
import { AnswerSheet } from '@/components/answer-sheet'
import { ZoomableImage } from '@/components/zoomable-image'
import { getPecahanImej } from '@/lib/pecahan-imej'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const DEFAULT_TITLE = 'Soalan — SmartBank Study'
const getSession = cache(auth)

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const session = await getSession()
  const sp = await searchParams
  const setId = typeof sp.setId === 'string' ? sp.setId : null
  const { id } = await params
  const decodedId = safeDecode(id)
  if (!session?.user?.id || !setId || !decodedId) {
    return { title: DEFAULT_TITLE }
  }

  const item = await prisma.generatedSetItem.findFirst({
    where: {
      questionId: decodedId,
      generatedSet: { id: setId, userId: session.user.id },
      question: { aktif: true },
    },
    select: {
      question: { select: { paparanKertas: true, nomborSoalan: true } },
    },
  })
  return {
    title: item
      ? `${item.question.paparanKertas}${item.question.nomborSoalan ? ` #${item.question.nomborSoalan}` : ''} — SmartBank Study`
      : DEFAULT_TITLE,
  }
}

function explanation(jawapanStatus: 'ada_skema' | 'cadangan_sahaja' | 'tiada', puncaTiada: 'kertas' | 'carian' | null) {
  if (jawapanStatus === 'ada_skema') return 'Skema pemarkahan / jawapan daripada kertas sumber tersedia.'
  if (jawapanStatus === 'cadangan_sahaja') return 'Fail ini cadangan jawapan, bukan peraturan pemarkahan rasmi.'
  if (puncaTiada === 'carian') {
    return 'Skema untuk soalan ini belum dijumpai. Kami sedang cari; soalan masih boleh dipraktikkan.'
  }
  return 'Kertas sumber ini tiada skema jawapan. Soalan masih boleh dipraktikkan; markah ikut kertas soalan.'
}

export default async function QuestionPage({ params, searchParams }: Props) {
  const session = await getSession()
  if (!session?.user?.id) redirect('/akaun')

  const sp = await searchParams
  const setId = typeof sp.setId === 'string' ? sp.setId : null
  if (!setId) redirect('/')

  const { id } = await params
  const decodedId = safeDecode(id)
  if (!decodedId) notFound()

  const watermark = session.user.email ?? session.user.name ?? 'SmartBank Study'

  const generatedSet = await prisma.generatedSet.findFirst({
    where: { id: setId, userId: session.user.id },
    include: {
      items: { orderBy: { turutan: 'asc' }, select: { questionId: true } },
    },
  })
  if (!generatedSet) redirect('/')

  const navIds = generatedSet.items.map((i) => i.questionId)
  if (!navIds.includes(decodedId)) redirect('/')

  const q = await prisma.question.findFirst({
    where: { id: decodedId, aktif: true },
  })
  if (!q) notFound()
  const backHref = generatedSet.mode === 'SET' ? `/matematik/set/hasil?id=${encodeURIComponent(setId)}` : `/pantas?id=${encodeURIComponent(setId)}`
  const backLabel = generatedSet.mode === 'SET' ? 'Set Soalan' : 'Soalan Pantas'

  const index = navIds.indexOf(q.id)
  const prevId = index > 0 ? navIds[index - 1] : null
  const nextId = index >= 0 && index < navIds.length - 1 ? navIds[index + 1] : null
  const navQuery = `?setId=${encodeURIComponent(setId)}`

  const utama = getChapter(q.babUtama)
  const babSampingan = q.babSampingan.filter((kod) => kod !== q.babUtama)
  const imejUrl = q.imejKey ? buildImejUrl(q.id, 'soalan', setId) : null
  const skemaUrl = q.skemaKey ? buildImejUrl(q.id, 'skema', setId) : null

  return (
    <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1fr)_20rem] md:items-start md:gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={backHref}
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          {backLabel}
        </Link>
        {index >= 0 && (
          <span
            className="text-sm font-semibold tabular-nums text-muted"
            aria-label={`Soalan ${index + 1} daripada ${navIds.length}`}
          >
            {`${index + 1} / ${navIds.length}`}
          </span>
        )}
      </div>

      <div className="flex flex-col">
        <h1 className="text-base font-semibold text-balance">{q.paparanKertas}</h1>
        <p className="text-sm text-muted tabular-nums">
          {`${q.nomborSoalan ? `Soalan ${q.nomborSoalan} · ` : ''}${
            q.jenis === 'objektif' ? 'Objektif (1 markah)' : `${q.markah} markah`
          }`}
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border bg-surface p-2">
        {imejUrl ? (
          <ZoomableImage
            src={imejUrl}
            alt={`Soalan ${q.paparanKertas}${q.nomborSoalan ? ` #${q.nomborSoalan}` : ''}`}
            pecahan={getPecahanImej(q.id)}
            watermark={watermark}
            className="w-full rounded"
          />
        ) : (
          <QuestionImagePlaceholder className="mx-auto h-[40vh] max-h-[45vh] max-w-full rounded-lg" />
        )}
      </div>
      </div>

      <aside className="flex flex-col gap-3 md:sticky md:top-20">
      <section aria-label="Jawapan" className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
        <div>
          <AnswerBadge jawapan={q.jawapanStatus} />
        </div>
        {q.jawapanStatus !== 'tiada' && (
          <AnswerSheet
            kertas={q.paparanKertas}
            jenis={q.jenis}
            jawapan={q.jawapanStatus}
            jawapanHuruf={q.jawapanHuruf}
            skemaUrl={skemaUrl}
            watermark={watermark}
          />
        )}
        <p className="text-sm leading-relaxed text-muted text-pretty">
          {explanation(q.jawapanStatus, q.puncaTiada)}
        </p>
      </section>

      {navIds.length > 1 && (
        <nav aria-label="Navigasi soalan" className="grid grid-cols-2 gap-2">
          <PagerLink
            href={prevId ? `/soalan/${encodeURIComponent(prevId)}${navQuery}` : null}
            dir="prev"
          />
          <PagerLink
            href={nextId ? `/soalan/${encodeURIComponent(nextId)}${navQuery}` : null}
            dir="next"
          />
        </nav>
      )}

      <section aria-label="Butiran" className="rounded-lg border bg-surface px-3">
        <dl className="flex flex-col divide-y text-sm">
          <div className="flex flex-col gap-2 py-3">
            <dt className="text-xs text-muted">{[q.babUtama, ...babSampingan].length > 1 ? 'Bab utama & sampingan' : 'Bab utama'}</dt>
            <dd className="flex flex-col gap-2">
              <span className="flex items-center gap-2">
                <ChapterChip kod={q.babUtama} />
                <span className="leading-snug">{utama?.nama ?? q.babUtama}</span>
              </span>
              {babSampingan.map((kod) => (
                <span key={kod} className="flex items-center gap-2">
                  <ChapterChip kod={kod} variant="outline" />
                  <span className="leading-snug">{getChapter(kod)?.nama ?? kod}</span>
                </span>
              ))}
            </dd>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3 py-3">
            <dt className="shrink-0 text-xs text-muted">Jenis</dt>
            <dd className="flex min-w-0 items-center gap-2">
              {q.bercampur && <NeutralChip>Bercampur</NeutralChip>}
              <span className="font-semibold capitalize">{q.jenis}</span>
            </dd>
          </div>
          {q.atribusi && (
            <div className="flex min-h-11 items-center justify-between gap-3 py-3">
              <dt className="shrink-0 text-xs text-muted">Sumber</dt>
              <dd className="min-w-0 truncate text-xs text-muted">{q.atribusi}</dd>
            </div>
          )}
        </dl>
      </section>
      </aside>
    </div>
  )
}

function PagerLink({ href, dir }: { href: string | null; dir: 'prev' | 'next' }) {
  const content =
    dir === 'prev' ? (
      <>
        <ChevronLeft aria-hidden="true" />
        Sebelumnya
      </>
    ) : (
      <>
        Seterusnya
        <ChevronRight aria-hidden="true" />
      </>
    )
  const cls = cn(buttonVariants({ variant: 'outline' }), 'w-full')
  if (!href) {
    return (
      <span aria-disabled="true" className={cn(cls, 'opacity-50')}>
        {content}
      </span>
    )
  }
  return (
    <Link href={href} className={cls}>
      {content}
    </Link>
  )
}
