'use client'

import { useState } from 'react'
import { CHAPTERS, QUESTIONS, type Tingkatan } from '@/lib/mock-data'
import { ChapterChip, DemoNote, LockNote, PageTitle, SectionHeading } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MAX_BAB = 6

type SetType = 'subjektif' | 'campur' | 'objektif'

const SET_TYPES: { value: SetType; nama: string; butiran: string; soalan: number; markah: number }[] = [
  { value: 'subjektif', nama: 'Subjektif', butiran: '100 markah', soalan: 20, markah: 100 },
  { value: 'campur', nama: 'Campur', butiran: '100 markah, objektif maksimum 20', soalan: 36, markah: 100 },
  { value: 'objektif', nama: 'Objektif', butiran: '40 soalan', soalan: 40, markah: 40 },
]

export function SetBuilder() {
  const [babDipilih, setBabDipilih] = useState<string[]>([])
  const [jenisSet, setJenisSet] = useState<SetType | null>(null)
  const [maxError, setMaxError] = useState(false)

  function toggleBab(kod: string) {
    if (babDipilih.includes(kod)) {
      setBabDipilih(babDipilih.filter((k) => k !== kod))
      setMaxError(false)
      return
    }
    if (babDipilih.length >= MAX_BAB) {
      setMaxError(true)
      return
    }
    setBabDipilih([...babDipilih, kod])
  }

  const set = SET_TYPES.find((s) => s.value === jenisSet)
  const tiadaSkema = QUESTIONS.filter((q) => babDipilih.includes(q.babUtama) && q.jawapan === 'tiada')
  const sedia = babDipilih.length > 0 && set

  return (
    <div className="flex flex-col gap-4">
      <PageTitle title="Set Soalan" description="Pilih 1 hingga 6 bab dan jenis set, kemudian semak pratonton." />

      <section aria-labelledby="langkah-1" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <SectionHeading
          aside={
            <span className="text-xs tabular-nums text-muted">
              {babDipilih.length}/{MAX_BAB} bab
            </span>
          }
        >
          <span id="langkah-1">1. Pilih bab</span>
        </SectionHeading>

        {maxError && (
          <p role="alert" className="rounded-md border border-warn px-3 py-2 text-sm font-semibold text-warn">
            Maksimum 6 bab
          </p>
        )}

        {([4, 5] as Tingkatan[]).map((t) => (
          <fieldset key={t} className="flex flex-col gap-1">
            <legend className="pb-1 text-xs font-semibold text-muted">Tingkatan {t}</legend>
            {CHAPTERS.filter((c) => c.tingkatan === t).map((c) => {
              const checked = babDipilih.includes(c.kod)
              return (
                <label
                  key={c.kod}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-primary',
                    checked ? 'bg-accent' : 'hover:bg-surface-2',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBab(c.kod)}
                    className="size-5 shrink-0 accent-primary focus-visible:outline-none"
                  />
                  <span className="w-12 shrink-0 text-xs font-semibold tabular-nums">{c.kod}</span>
                  <span className="min-w-0 flex-1 leading-snug">{c.nama}</span>
                </label>
              )
            })}
          </fieldset>
        ))}
      </section>

      <section aria-labelledby="langkah-2" className="flex flex-col gap-3">
        <SectionHeading>
          <span id="langkah-2">2. Pilih jenis set</span>
        </SectionHeading>
        <div role="radiogroup" aria-labelledby="langkah-2" className="grid auto-rows-fr gap-2">
          {SET_TYPES.map((s) => (
            <label
              key={s.value}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border bg-surface p-3 transition-colors duration-150 hover:border-primary has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
            >
              <input
                type="radio"
                name="jenis-set"
                value={s.value}
                checked={jenisSet === s.value}
                onChange={() => setJenisSet(s.value)}
                className="size-5 shrink-0 accent-primary focus-visible:outline-none"
              />
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{s.nama}</span>
                <span className="text-xs text-muted">{s.butiran}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <section aria-labelledby="langkah-3" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <SectionHeading>
          <span id="langkah-3">3. Pratonton</span>
        </SectionHeading>

        {sedia ? (
          <>
            <dl className="flex flex-col divide-y text-sm">
              <Row label="Bab">
                <span className="flex flex-wrap justify-end gap-1">
                  {babDipilih.map((kod) => (
                    <ChapterChip key={kod} kod={kod} />
                  ))}
                </span>
              </Row>
              <Row label="Jenis set">{set.nama}</Row>
              <Row label="Soalan dijangka">{`± ${set.soalan} soalan`}</Row>
              <Row label="Jumlah markah">{`${set.markah} markah`}</Row>
            </dl>

            <div className="flex flex-col gap-2">
              <p className="text-xs font-semibold text-muted">Unit tiada skema ({tiadaSkema.length})</p>
              {tiadaSkema.length > 0 ? (
                <ul className="flex flex-col gap-1">
                  {tiadaSkema.map((q) => (
                    <li key={q.id} className="flex items-center gap-2 text-sm">
                      <ChapterChip kod={q.babUtama} variant="outline" />
                      <span className="min-w-0 flex-1 truncate">{q.kertas}</span>
                      <span className="shrink-0 text-xs text-muted tabular-nums">hlm {q.halaman}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Semua soalan dalam bab ini ada skema atau cadangan jawapan.</p>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">
            {babDipilih.length === 0 ? 'Pilih sekurang-kurangnya 1 bab.' : 'Pilih jenis set.'}
          </p>
        )}

        <div className="flex flex-col gap-2 border-t pt-3">
          <div className="grid grid-cols-2 gap-2">
            <Button disabled>Jana PDF</Button>
            <Button variant="outline" disabled>
              Simpan set
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <DemoNote />
            <LockNote />
          </div>
        </div>
      </section>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  )
}
