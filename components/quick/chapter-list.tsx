'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { PageTitle } from '@/components/shared'
import { ChapterAccordion } from '@/components/chapter-accordion'
import { JenisPicker, type JenisOpsyen } from '@/components/jenis-picker'
import { TapisJawapan } from '@/components/tapis-jawapan'
import { BarLihat } from '@/components/bar-lihat'
import { fingerprintHeaders } from '@/lib/fingerprint'
import { StepIndicator } from '@/components/set/step-indicator'

const MIN_BAB = 1
const MAX_BAB = 3

type JenisSoalan = 'campur' | 'objektif' | 'subjektif'

const JENIS: JenisOpsyen[] = [
  { value: 'campur', nama: 'Campur', butiran: '3 objektif + 2 subjektif' },
  { value: 'objektif', nama: 'Objektif', butiran: '9 soalan' },
  { value: 'subjektif', nama: 'Subjektif', butiran: '3 soalan' },
]

export type ChaptersData = {
  counts: Record<string, number>
  personal?: boolean
}

export type AccountData = {
  authenticated: boolean
  quota?: {
    plan?: string
    pantasRemaining: number
    setRemaining: number
    pdfRemaining: number | null
    windowLabel?: string
    unlimited?: boolean
    policy?: { windowLabel?: string }
  } | null
}

const CHAPTERS_KOSONG: ChaptersData = { counts: {} }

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

  return { counts, personal: Boolean(o.personal) }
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
  const [chapters, setChapters] = useState<ChaptersData>(initialChapters ?? CHAPTERS_KOSONG)
  const [account, setAccount] = useState<AccountData | null>(initialAccount ?? null)
  const [loading, setLoading] = useState(false)
  const [ralat, setRalat] = useState<string | null>(null)
  const [akaunHref, setAkaunHref] = useState<string | null>(null)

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

    if (!initialAccount || initialAccount.authenticated) {
      fingerprintHeaders()
        .then((headers) => fetch('/api/account', { headers }))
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

  const quotaView = account?.authenticated && account.quota
    ? {
        pantasRemaining: account.quota.pantasRemaining,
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
    setAkaunHref(null)
    try {
      const res = await fetch('/api/sets/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await fingerprintHeaders()) },
        body: JSON.stringify({
          mode: 'PANTAS',
          jenis,
          bab: dipilih,
          hanyaSkema: hanyaJawapan,
        }),
      })
      const data = await res.json().catch(() => null)

      if (res.status === 401) {
        setRalat('Sila log masuk dengan Google di halaman Akaun dahulu.')
        setAkaunHref('/akaun?callbackUrl=%2Fmatematik')
        return
      }

      if (res.status === 201 && data && typeof data.setId === 'string') {
        if (data.quota) {
          setAccount((prev) => (prev ? { ...prev, quota: data.quota } : prev))
        }
        router.push(`/pantas?id=${encodeURIComponent(data.setId)}`)
        return
      }

      if (data?.code === 'QUOTA_EXCEEDED' || data?.code === 'DEVICE_CAP_REACHED') {
        setAkaunHref('/akaun')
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
      <Link
        href="/"
        className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-md border bg-surface px-3 text-[13px] font-semibold text-primary transition-[color,background-color,border-color,transform] duration-150 hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-safe:active:scale-[0.98] motion-reduce:transition-none"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Laman utama
      </Link>
      <PageTitle
        title="Soalan Pantas"
        description="Pilih 1–3 bab, pilih jenis soalan, kemudian lihat soalan."
        titleClassName="vt-matematik-tajuk"
      />
      <StepIndicator current={cukupBab && jenis ? 2 : 1} />

      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_22rem] md:items-start">
        <ChapterAccordion
          dipilih={dipilih}
          setDipilih={setDipilih}
          max={MAX_BAB}
          counts={chapters.counts}
          bakiPeribadi={chapters.personal}
        />

        <div className="flex flex-col gap-4">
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
        nota={cukupBab ? 'Pilih jenis soalan.' : 'Pilih sekurang-kurangnya 1 bab.'}
        error={ralat}
        akaunHref={akaunHref}
        quota={quotaView}
      />
    </div>
  )
}
