import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ChevronLeft, FileDown } from 'lucide-react'
import { buildPool, getSetType, isSetType, parseBabParam, parseHanyaJawapan, totalMarkah } from '@/lib/sets'
import { AnswerBadge, ChapterChip, DemoNote, LockNote, QuestionImagePlaceholder } from '@/components/shared'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Set Soalan — SmartBank Study' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function SetResultPage({ searchParams }: Props) {
  const sp = await searchParams
  const bab = parseBabParam(typeof sp.bab === 'string' ? sp.bab : null)
  const jenis = isSetType(typeof sp.jenis === 'string' ? sp.jenis : null) ? (sp.jenis as string) : null
  const hanyaJawapan = parseHanyaJawapan(typeof sp.jawapan === 'string' ? sp.jawapan : null)

  if (bab.length === 0 || jenis === null || !isSetType(jenis)) redirect('/set')

  const spesifikasi = getSetType(jenis)
  const pool = buildPool(bab, jenis, hanyaJawapan)
  const markah = totalMarkah(pool)
  const tiadaSkema = pool.filter((q) => q.jawapan === 'tiada').length

  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/set"
        className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-accent"
      >
        <ChevronLeft className="size-5" aria-hidden="true" />
        Set Soalan
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Set anda</h1>
        <p className="text-sm text-muted tabular-nums">
          {`${bab.length} bab · ${spesifikasi?.nama ?? jenis} · ${pool.length} unit · ${markah} markah`}
        </p>
        <p className="flex flex-wrap gap-1 pt-1">
          {bab.map((k) => (
            <ChapterChip key={k} kod={k} />
          ))}
        </p>
      </div>

      {pool.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-surface p-4">
          <p className="text-sm leading-relaxed text-muted">
            Tiada soalan {spesifikasi?.nama.toLowerCase()} dalam bab yang dipilih. Kembali dan pilih jenis atau bab lain.
          </p>
          <Link href="/set" className="text-sm font-semibold text-primary">
            Tukar pilihan
          </Link>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {pool.map((q, i) => (
              <li key={q.id}>
                <Link
                  href={`/soalan/${q.id}`}
                  className="flex min-h-24 gap-3 rounded-lg border bg-surface p-3 transition-colors duration-150 hover:border-primary"
                >
                  <QuestionImagePlaceholder className="w-14 shrink-0 self-start" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex flex-col">
                      <p className="truncate text-sm font-semibold">
                        {`${i + 1}. ${q.kertas}`}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        {`Halaman ${q.halaman} · ${q.markah !== null ? `${q.markah} markah` : 'Objektif'}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ChapterChip kod={q.babUtama} />
                      <AnswerBadge jawapan={q.jawapan} />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {tiadaSkema > 0 && (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted">
              {`${tiadaSkema} unit tiada skema jawapan. PDF soalan tetap dijana; PDF skema hanya mengandungi unit yang ada skema.`}
            </p>
          )}

          <div className="sticky bottom-16 z-10 -mx-4 flex flex-col gap-2 border-t bg-surface px-4 py-3">
            <div className="grid grid-cols-2 gap-2">
              <Button disabled>
                <FileDown aria-hidden="true" />
                Jana PDF
              </Button>
              <Button variant="outline" disabled>
                Simpan set
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <DemoNote />
              <LockNote>RM10</LockNote>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
