'use client'

import { PDFDocument, PageSizes, StandardFonts, rgb } from 'pdf-lib'

export type PdfQuestionItem = {
  id: string
  turutan: number
  paparanKertas: string
  nomborSoalan: number | null
  jenis: 'objektif' | 'subjektif'
  babUtama: string
  markah: number
  jawapanStatus: 'ada_skema' | 'cadangan_sahaja' | 'tiada'
  jawapanHuruf: string | null
  adaSkema: boolean
}

export type PdfSetPayload = {
  id: string
  tajuk: string
  babKod: string[]
  jumlahMarkah: number
  notaTambahan: string | null
  items: PdfQuestionItem[]
}

function triggerDownload(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function fetchJpgBytes(
  questionId: string,
  jenis: 'soalan' | 'skema',
  setId: string,
): Promise<ArrayBuffer> {
  const res = await fetch(
    `/api/imej/${encodeURIComponent(questionId)}?jenis=${jenis}&setId=${encodeURIComponent(setId)}&stream=1`,
  )
  if (!res.ok) {
    throw new Error(`Gagal muat imej (${res.status})`)
  }
  return res.arrayBuffer()
}

function safeAscii(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, ' ')
}

export async function generateBrowserPdfs(payload: PdfSetPayload): Promise<void> {
  const shortId = payload.id.slice(-6)
  const tiadaSkemaItems = payload.items.filter((q) => q.jawapanStatus === 'tiada')

  // 1. Bina PDF Soalan
  const soalanDoc = await PDFDocument.create()
  const font = await soalanDoc.embedFont(StandardFonts.Helvetica)
  const fontBold = await soalanDoc.embedFont(StandardFonts.HelveticaBold)

  const cover = soalanDoc.addPage(PageSizes.A4)
  const { width: cw, height: ch } = cover.getSize()
  let y = ch - 56

  cover.drawText('SmartBank Study - Set Soalan Matematik SPM', {
    x: 42,
    y,
    size: 16,
    font: fontBold,
    color: rgb(0.07, 0.09, 0.15),
  })
  y -= 26
  cover.drawText(safeAscii(payload.tajuk), { x: 42, y, size: 12, font: fontBold })
  y -= 18
  cover.drawText(
    safeAscii(`Bab: ${payload.babKod.join(', ')} | ${payload.items.length} soalan | ${payload.jumlahMarkah} markah`),
    { x: 42, y, size: 10, font },
  )
  y -= 18

  if (payload.notaTambahan) {
    cover.drawText(safeAscii(`Nota: ${payload.notaTambahan}`), {
      x: 42,
      y,
      size: 10,
      font: fontBold,
      color: rgb(0.57, 0.25, 0.05),
    })
    y -= 20
  }

  // Muka depan wajib senarai unit tiada skema lebih awal (keputusan #41)
  if (tiadaSkemaItems.length > 0) {
    y -= 8
    cover.drawText(
      `AMARAN AWAL: ${tiadaSkemaItems.length} soalan tiada skema jawapan:`,
      { x: 42, y, size: 10, font: fontBold, color: rgb(0.57, 0.25, 0.05) },
    )
    y -= 16
    for (const item of tiadaSkemaItems.slice(0, 20)) {
      cover.drawText(
        safeAscii(`- Soalan ${item.turutan} (${item.babUtama} - ${item.paparanKertas})`),
        { x: 50, y, size: 9, font },
      )
      y -= 13
      if (y < 70) break
    }
  } else {
    y -= 8
    cover.drawText('Semua soalan dalam set ini mempunyai jawapan / skema.', {
      x: 42,
      y,
      size: 10,
      font,
      color: rgb(0.08, 0.5, 0.24),
    })
  }

  for (const item of payload.items) {
    const page = soalanDoc.addPage(PageSizes.A4)
    const { width, height } = page.getSize()
    const header = safeAscii(
      `Soalan ${item.turutan} | ${item.babUtama} | ${item.jenis === 'objektif' ? 'Objektif (1 markah)' : `${item.markah} markah`} | ${item.paparanKertas}${item.nomborSoalan ? ` #${item.nomborSoalan}` : ''}`,
    )
    page.drawText(header.slice(0, 95), { x: 36, y: height - 32, size: 9, font: fontBold })

    try {
      const jpgBytes = await fetchJpgBytes(item.id, 'soalan', payload.id)
      const jpg = await soalanDoc.embedJpg(jpgBytes)
      const dims = jpg.scaleToFit(width - 72, height - 88)
      page.drawImage(jpg, {
        x: (width - dims.width) / 2,
        y: height - 48 - dims.height,
        width: dims.width,
        height: dims.height,
      })
    } catch {
      page.drawText('Imej soalan gagal dimuat dari pelayan storan.', {
        x: 36,
        y: height - 72,
        size: 10,
        font,
        color: rgb(0.57, 0.25, 0.05),
      })
    }
  }

  // 2. Bina PDF Skema (fail berasingan)
  const skemaDoc = await PDFDocument.create()
  const sFont = await skemaDoc.embedFont(StandardFonts.Helvetica)
  const sBold = await skemaDoc.embedFont(StandardFonts.HelveticaBold)

  const objItems = payload.items.filter((q) => q.jenis === 'objektif' && q.jawapanHuruf)
  const subjItems = payload.items.filter((q) => q.jenis === 'subjektif' && q.adaSkema)

  if (objItems.length > 0 || (objItems.length === 0 && subjItems.length === 0)) {
    let page = skemaDoc.addPage(PageSizes.A4)
    const { height } = page.getSize()
    let sy = height - 52
    page.drawText('SmartBank Study - Skema & Jawapan', { x: 42, y: sy, size: 15, font: sBold })
    sy -= 22
    page.drawText(safeAscii(payload.tajuk), { x: 42, y: sy, size: 10, font: sFont })
    sy -= 24

    if (objItems.length > 0) {
      page.drawText('Jawapan Objektif (Kertas 1):', { x: 42, y: sy, size: 11, font: sBold })
      sy -= 18
      for (const item of objItems) {
        if (sy < 48) {
          page = skemaDoc.addPage(PageSizes.A4)
          sy = page.getSize().height - 48
        }
        page.drawText(
          safeAscii(
            `Soalan ${item.turutan}: ${item.jawapanHuruf}   (${item.babUtama} - ${item.paparanKertas})`,
          ),
          { x: 48, y: sy, size: 10, font: sFont },
        )
        sy -= 16
      }
    } else {
      page.drawText('Tiada skema tersedia untuk set ini.', { x: 42, y: sy, size: 10, font: sFont })
    }
  }

  for (const item of subjItems) {
    const page = skemaDoc.addPage(PageSizes.A4)
    const { width, height } = page.getSize()
    const header = safeAscii(
      `Skema Soalan ${item.turutan} | ${item.babUtama} | ${item.paparanKertas}${item.nomborSoalan ? ` #${item.nomborSoalan}` : ''}`,
    )
    page.drawText(header.slice(0, 95), { x: 36, y: height - 32, size: 9, font: sBold })
    try {
      const jpgBytes = await fetchJpgBytes(item.id, 'skema', payload.id)
      const jpg = await skemaDoc.embedJpg(jpgBytes)
      const dims = jpg.scaleToFit(width - 72, height - 88)
      page.drawImage(jpg, {
        x: (width - dims.width) / 2,
        y: height - 48 - dims.height,
        width: dims.width,
        height: dims.height,
      })
    } catch {
      page.drawText('Imej skema gagal dimuat.', { x: 36, y: height - 72, size: 10, font: sFont })
    }
  }

  const soalanBytes = await soalanDoc.save()
  const skemaBytes = await skemaDoc.save()

  triggerDownload(soalanBytes, `SmartBank-Soalan-${shortId}.pdf`)
  setTimeout(() => {
    triggerDownload(skemaBytes, `SmartBank-Skema-${shortId}.pdf`)
  }, 300)
}
