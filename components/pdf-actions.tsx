'use client'

import { useState } from 'react'
import { Bookmark, Check, FileDown } from 'lucide-react'
import {
  generateBrowserPdfs,
  pdfProgressTotals,
  pdfRowState,
  triggerDownload,
  type PdfDownloadFile,
  type PdfProgress,
  type PdfProgressPhase,
  type PdfRowState,
  type PdfSetPayload,
} from '@/lib/pdf-browser'
import { LockNote } from '@/components/shared'
import { fingerprintHeaders } from '@/lib/fingerprint'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const HINT_TURUN = 'Dua fail dimuat turun automatik selepas siap.'

const PDF_PHASE_COPY: Record<PdfProgressPhase, { title: string; hint: string }> = {
  menyemak: {
    title: 'Menyemak kuota PDF',
    hint: 'Seterusnya: bina PDF Soalan, kemudian PDF Skema.',
  },
  soalan: { title: 'Menjana PDF', hint: HINT_TURUN },
  skema: { title: 'Menjana PDF', hint: HINT_TURUN },
  'muat-turun': {
    title: 'Menyiapkan fail PDF',
    hint: 'Menyimpan dan memuat turun 2 fail PDF...',
  },
}

function PdfProgressRow({
  label,
  done,
  total,
  state,
}: {
  label: string
  done: number
  total: number
  state: PdfRowState
}) {
  const max = Math.max(total, 1)
  const value = state === 'done' ? max : Math.min(done, max)
  const percent = (value / max) * 100
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={cn('font-semibold', state === 'pending' ? 'text-muted' : 'text-text')}>
          {label}
        </span>
        {state === 'done' ? (
          <span className="inline-flex items-center gap-1 font-bold text-ok">
            <Check aria-hidden="true" className="size-3.5" />
            Siap
          </span>
        ) : (
          <span
            className={cn(
              'font-bold tabular-nums',
              state === 'pending' ? 'text-muted' : 'text-primary',
            )}
          >
            {Math.min(done, total)}/{total}
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={state === 'done' ? 'Siap' : `${value} daripada ${total}`}
        className="h-2 overflow-hidden rounded-sm bg-border"
      >
        <div
          className={cn(
            'h-full rounded-sm transition-[width] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            state === 'done' ? 'bg-ok' : 'bg-primary',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

function PdfProgressPanel({ progress }: { progress: PdfProgress }) {
  const { title, hint } = PDF_PHASE_COPY[progress.phase]
  return (
    <section aria-label="Kemajuan menjana PDF" className="flex flex-col gap-3">
      <p role="status" aria-live="polite" className="text-sm font-bold text-text">
        {title}
      </p>
      <div className="flex flex-col gap-3">
        <PdfProgressRow
          label="PDF Soalan"
          done={progress.soalanDone}
          total={progress.soalanTotal}
          state={pdfRowState(progress, 'soalan')}
        />
        <PdfProgressRow
          label="PDF Skema"
          done={progress.skemaDone}
          total={progress.skemaTotal}
          state={pdfRowState(progress, 'skema')}
        />
      </div>
      <p className="text-xs leading-relaxed text-muted">{hint}</p>
    </section>
  )
}

type Props = {
  payload: PdfSetPayload
  showSaveSet?: boolean
  canSaveSet?: boolean
  initialSaved?: boolean
}

export function PdfActions({
  payload,
  showSaveSet = false,
  canSaveSet = false,
  initialSaved = false,
}: Props) {
  const [pdfBusy, setPdfBusy] = useState(false)
  const [progress, setProgress] = useState<PdfProgress | null>(null)
  const [saveBusy, setSaveBusy] = useState(false)
  const [saved, setSaved] = useState(initialSaved)
  const [saveName, setSaveName] = useState(payload.tajuk)
  const [showSaveInput, setShowSaveInput] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [manualFiles, setManualFiles] = useState<PdfDownloadFile[]>([])

  async function handleGeneratePdf() {
    const totals = pdfProgressTotals(payload.items)
    setPdfBusy(true)
    setProgress({
      phase: 'menyemak',
      soalanDone: 0,
      soalanTotal: totals.soalan,
      skemaDone: 0,
      skemaTotal: totals.skema,
    })
    setErrorMsg(null)
    setStatusMsg(null)
    setManualFiles([])
    try {
      const res = await fetch(`/api/sets/${encodeURIComponent(payload.id)}/pdf`, {
        method: 'POST',
        headers: { ...(await fingerprintHeaders()) },
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setErrorMsg(data?.error || 'Gagal mengesahkan kuota PDF.')
        return
      }
      if (!data || typeof data.manifest !== 'object' || data.manifest === null) {
        setErrorMsg('Manifest imej tidak lengkap. Sila cuba lagi.')
        return
      }
      const pdfRes = await generateBrowserPdfs(payload, {
        manifest: data.manifest,
        onProgress: setProgress,
      })
      setManualFiles(pdfRes.files)
      if (pdfRes.failedImages > 0) {
        setErrorMsg(
          `Amaran: ${pdfRes.failedImages} imej gagal dimuat turun dari pelayan. Semak fail atau muat turun semula jika perlu.`,
        )
        return
      }
      setStatusMsg(
        data.quota?.pdfLimit === null
          ? '2 fail PDF (Soalan & Skema) dimuat turun. PDF tanpa had.'
          : `2 fail PDF (Soalan & Skema) dimuat turun. Baki PDF: ${data.quota?.pdfRemaining ?? '-'}/${data.quota?.pdfLimit ?? '-'}.`,
      )
    } catch {
      setErrorMsg('Ralat menjana fail PDF dalam pelayar.')
    } finally {
      setPdfBusy(false)
      setProgress(null)
    }
  }

  async function handleSaveSet() {
    if (!showSaveInput) {
      setShowSaveInput(true)
      return
    }
    const cleanName = saveName.trim()
    if (!cleanName) {
      setErrorMsg('Sila masukkan nama set.')
      return
    }
    setSaveBusy(true)
    setErrorMsg(null)
    try {
      const res = await fetch('/api/saved-sets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ generatedSetId: payload.id, nama: cleanName }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setErrorMsg(data?.error || 'Gagal menyimpan set.')
        return
      }
      setSaved(true)
      setShowSaveInput(false)
      setStatusMsg('Set disimpan ke Akaun > Set saya.')
    } catch {
      setErrorMsg('Ralat rangkaian semasa menyimpan set.')
    } finally {
      setSaveBusy(false)
    }
  }

  return (
    <div className="sticky bottom-0 z-10 mt-auto -mx-4 flex flex-col gap-2 border-t bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:-mx-6 md:px-6">
      {pdfBusy && progress ? (
        <PdfProgressPanel progress={progress} />
      ) : (
        <>
          {showSaveInput && !saved && (
            <div className="flex gap-2">
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder="Nama set latihan..."
                aria-label="Nama set latihan"
                className="min-h-11 flex-1 rounded-md border bg-surface px-3 text-sm"
              />
              <Button onClick={handleSaveSet} disabled={saveBusy}>
                {saveBusy ? 'Menyimpan...' : 'Sahkan'}
              </Button>
            </div>
          )}

          <div className={showSaveSet ? 'grid grid-cols-2 gap-2' : 'flex'}>
            <Button
              onClick={handleGeneratePdf}
              disabled={pdfBusy}
              className={showSaveSet ? '' : 'w-full'}
            >
              <FileDown aria-hidden="true" />
              Jana PDF
            </Button>

            {showSaveSet && (
              <Button
                variant="outline"
                onClick={handleSaveSet}
                disabled={saveBusy || saved || !canSaveSet}
              >
                {saved ? <Check aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
                {saved ? 'Disimpan' : 'Simpan set'}
              </Button>
            )}
          </div>

          {showSaveSet && !canSaveSet && (
            <div className="flex items-center justify-end">
              <LockNote>MAX sahaja</LockNote>
            </div>
          )}

          {statusMsg && (
            <p role="status" className="text-xs font-medium text-ok">
              {statusMsg}
            </p>
          )}
          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-danger">
              {errorMsg}
            </p>
          )}
          {manualFiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>Muat turun manual:</span>
              {manualFiles.map((file) => (
                <button
                  key={file.filename}
                  type="button"
                  onClick={() => triggerDownload(file.bytes, file.filename)}
                  className="min-h-11 rounded-md border px-3 font-semibold text-primary hover:bg-accent"
                >
                  {file.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
