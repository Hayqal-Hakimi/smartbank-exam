'use client'

import { useState } from 'react'
import { Bookmark, Check, FileDown } from 'lucide-react'
import { generateBrowserPdfs, type PdfSetPayload } from '@/lib/pdf-browser'
import { LockNote } from '@/components/shared'
import { fingerprintHeaders } from '@/lib/fingerprint'
import { Button } from '@/components/ui/button'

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
  const [saveBusy, setSaveBusy] = useState(false)
  const [saved, setSaved] = useState(initialSaved)
  const [saveName, setSaveName] = useState(payload.tajuk)
  const [showSaveInput, setShowSaveInput] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  async function handleGeneratePdf() {
    setPdfBusy(true)
    setErrorMsg(null)
    setStatusMsg(null)
    try {
      const res = await fetch(`/api/sets/${encodeURIComponent(payload.id)}/pdf`, {
        method: 'POST',
        headers: { ...(await fingerprintHeaders()) },
      })
      const data = await res.json()
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengesahkan kuota PDF.')
        return
      }
      await generateBrowserPdfs(payload)
      setStatusMsg(
        data.quota.pdfLimit === null
          ? '2 fail PDF (Soalan & Skema) dimuat turun. PDF tanpa had.'
          : `2 fail PDF (Soalan & Skema) dimuat turun. Baki PDF: ${data.quota.pdfRemaining}/${data.quota.pdfLimit}.`,
      )
    } catch {
      setErrorMsg('Ralat menjana fail PDF dalam pelayar.')
    } finally {
      setPdfBusy(false)
    }
  }

  async function handleSaveSet() {
    if (!canSaveSet) {
      setErrorMsg('Simpan set hanya untuk pelan MAX.')
      return
    }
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
      const data = await res.json()
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal menyimpan set.')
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
    <div className="sticky bottom-16 z-10 -mx-4 flex flex-col gap-2 border-t bg-surface px-4 py-3 md:bottom-0 md:-mx-6 md:px-6">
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
        <Button onClick={handleGeneratePdf} disabled={pdfBusy} className={showSaveSet ? '' : 'w-full'}>
          <FileDown aria-hidden="true" />
          {pdfBusy ? 'Menjana PDF...' : 'Jana PDF'}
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

      {statusMsg && <p className="text-xs font-medium text-ok">{statusMsg}</p>}
      {errorMsg && <p className="text-xs font-medium text-warn">{errorMsg}</p>}
    </div>
  )
}
