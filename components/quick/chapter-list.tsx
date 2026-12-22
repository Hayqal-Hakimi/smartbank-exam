'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageTitle } from '@/components/shared'
import { ChapterAccordion } from '@/components/chapter-accordion'
import { FilterRm10 } from '@/components/filter-rm10'
import { JenisPicker, type JenisOpsyen } from '@/components/jenis-picker'
import { TapisJawapan } from '@/components/tapis-jawapan'
import { BarLihat } from '@/components/bar-lihat'
import { StepIndicator } from '@/components/set/step-indicator'

const MIN_BAB = 2
const MAX_BAB = 3

type JenisSoalan = 'campur' | 'objektif' | 'subjektif'

const JENIS: JenisOpsyen[] = [
  { value: 'campur', nama: 'Campur' },
  { value: 'objektif', nama: 'Objektif' },
  { value: 'subjektif', nama: 'Subjektif' },
]

export type ChaptersData = {
  counts: Record<string, number>
  years: number[]
  states: string[]
}

export type AccountData = {
  authenticated: boolean
  quota?: {
    plan?: string
    setRemaining: number
    pdfRemaining: number
    windowLabel?: string
    unlimited?: boolean
    policy?: { windowLabel?: string }
  } | null
}

const CHAPTERS_KOSONG: ChaptersData = { counts: {}, years: [], states: [] }

function normalizeChapters(raw: unknown): ChaptersData {
  if (!raw || typeof raw !== 'object') return CHAPTERS_KOSONG
  const o = raw as Record<string, unknown>
  const counts: Record<string, number> = {}

  const countsRaw = o.counts ?? o.kiraan
  if (countsRaw && typeof countsRaw === 'object' && !Array.isArray(countsRaw)) {
    for (const [kod, nilai] of Object.entries(countsRaw as Record<string, unknown>)) {
      if (typeof nilai === 'number') counts[kod] = nilai
    }
  } else if (Array.isArray(o.chapters)) {
    for (const item of o.chapters) {
      if (!item || typeof item !== 'object') continue
      const c = item as Record<string, unknown>
      const kod = typeof c.kod === 'string' ? c.kod : null
      const nilai = typeof c.count === 'number' ? c.count : typeof c.kiraan === 'number' ? c.kiraan : null
      if (kod && nilai !== null) counts[kod] = nilai
    }
  }

  const yearsRaw = o.years ?? o.tahun
  const statesRaw = o.states ?? o.negeri
  const years = Array.isArray(yearsRaw) ? yearsRaw.filter((y): y is number => typeof y === 'number') : []
  const states = Array.isArray(statesRaw) ? statesRaw.filter((s): s is string => typeof s === 'string') : []

  return { counts, years, states }
}

type Props = {
  initialChapters?: ChaptersData
  initialAccount?: AccountData
}

export function ChapterList({ initialChapters, initialAccount }: Props) {
  const router = useRouter()
  const [dipilih, setDipilih] = useState<string[]>([])
  const [jenis, setJenis] = useState<JenisSoalan | null>(null)
  const [hanyaJawapan, setHanyaJawapan] = useState(false)
  const [tahun, setTahun] = useState<number | null>(null)
  const [negeri, setNegeri] = useState<string | null>(null)
  const [chapters, setChapters] = useState<ChaptersData>(initialChapters ?? CHAPTERS_KOSONG)
  const [account, setAccount] = useState<AccountData | null>(initialAccount ?? null)
  const [loading, setLoading] = useState(false)
  const [ralat, setRalat] = useState<string | null>(null)

  useEffect(() => {
    let batal = false

    if (!initialChapters) {
      fetch('/api/chapters')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!batal && data) setChapters(normalizeChapters(data))
        })
        .catch(() => {})
    }

    if (!initialAccount) {
      fetch('/api/account')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!batal && data) setAccount(data as AccountData)
        })
        .catch(() => {})
    }

    return () => {
      batal = true
    }
  }, [initialChapters, initialAccount])

  const unlocked = account?.authenticated === true && account.quota?.plan === 'RM10'
  const quotaView = account?.authenticated && account.quota
    ? {
        setRemaining: account.quota.setRemaining,
        pdfRemaining: account.quota.pdfRemaining,
        windowLabel: account.quota.policy?.windowLabel ?? account.quota.windowLabel,
        unlimited: account.quota.unlimited,
      }
    : null

  const cukupBab = dipilih.length >= MIN_BAB
  const sedia = cukupBab && jenis !== null

  async function jana() {
    if (!sedia || loading) return
    setLoading(true)
    setRalat(null)
    try {
      const res = await fetch('/api/sets/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'PANTAS',
          jenis,
          bab: dipilih,
          hanyaSkema: hanyaJawapan,
          tahun: unlocked ? tahun : null,
          negeri: unlocked ? negeri : null,
        }),
      })
      const data = await res.json().catch(() => null)

      if (res.status === 401) {
        setRalat('Sila log masuk dengan Google di halaman Akaun dahulu.')
        return
      }

      if (res.status === 201 && data && typeof data.setId === 'string') {
        if (data.quota) {
          setAccount((prev) => (prev ? { ...prev, quota: data.quota } : prev))
        }
        router.push(`/pantas?id=${encodeURIComponent(data.setId)}`)
        return
      }

      setRalat(data?.error || 'Gagal menjana set soalan. Cuba lagi.')
    } catch {
      setRalat('Ralat rangkaian. Semak sambungan dan cuba lagi.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageTitle title="Soalan Pantas" description="Pilih 2–3 bab, pilih jenis soalan, kemudian lihat soalan." />
      <StepIndicator current={jenis ? 2 : 1} />

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_22rem] md:items-start">
        <ChapterAccordion dipilih={dipilih} setDipilih={setDipilih} max={MAX_BAB} counts={chapters.counts} />

        <div className="flex flex-col gap-4">
          <FilterRm10
            years={chapters.years}
            states={chapters.states}
            tahun={tahun}
            negeri={negeri}
            onTahunChange={setTahun}
            onNegeriChange={setNegeri}
            unlocked={Boolean(unlocked)}
          />

          <JenisPicker
            tajuk="Pilih jenis soalan"
            opsyen={JENIS}
            nilai={jenis}
            onPilih={(v) => setJenis(v as JenisSoalan)}
            disabled={!cukupBab}
            nota={!cukupBab ? `Pilih ${MIN_BAB} bab dahulu` : undefined}
          />

          <TapisJawapan aktif={hanyaJawapan} onTukar={setHanyaJawapan} />
        </div>
      </div>

      <BarLihat
        onClick={jana}
        loading={loading}
        sedia={sedia}
        nota={cukupBab ? 'Pilih jenis soalan.' : `Pilih sekurang-kurangnya ${MIN_BAB} bab.`}
        error={ralat}
        quota={quotaView}
      />
    </div>
  )
}
