'use client'

import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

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

const MARGIN_X = 36
const MARGIN_TOP = 44
const MARGIN_BOTTOM = 36
const HEADER_LINE = 14
const QUESTION_GAP = 14
const MIN_SLICE_HEIGHT = 60
const SLICE_JPEG_QUALITY = 0.9

type FlowState = {
  doc: PDFDocument
  font: PDFFont
  fontBold: PDFFont
  page: PDFPage | null
  y: number
  contentWidth: number
}

function startFlowPage(flow: FlowState) {
  flow.page = flow.doc.addPage(PageSizes.A4)
  const { width, height } = flow.page.getSize()
  flow.contentWidth = width - MARGIN_X * 2
  flow.y = height - MARGIN_TOP
}

async function canvasJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', SLICE_JPEG_QUALITY),
  )
  if (!blob) throw new Error('Gagal mengekod imej PDF')
  return new Uint8Array(await blob.arrayBuffer())
}

function drawFlowHeader(flow: FlowState, label: string) {
  if (!flow.page || flow.y - HEADER_LINE - 4 < MARGIN_BOTTOM) {
    startFlowPage(flow)
  }
  const page = flow.page!
  page.drawText(label.slice(0, 110), {
    x: MARGIN_X,
    y: flow.y - 9,
    size: 8,
    font: flow.fontBold,
    color: rgb(0.35, 0.38, 0.45),
  })
  flow.y -= HEADER_LINE
}

/** Lukis imej JPG penuh lebar halaman; potong sambung ke halaman seterusnya bila ruang habis. */
async function drawJpgFlow(flow: FlowState, jpgBytes: ArrayBuffer, label: string) {
  drawFlowHeader(flow, label)
  const bitmap = await createImageBitmap(new Blob([jpgBytes], { type: 'image/jpeg' }))
  try {
    const scale = flow.contentWidth / bitmap.width
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas tidak tersedia')

    let sourceY = 0
    while (sourceY < bitmap.height) {
      let available = flow.y - MARGIN_BOTTOM
      if (!flow.page || available < Math.min(MIN_SLICE_HEIGHT, (bitmap.height - sourceY) * scale)) {
        startFlowPage(flow)
        available = flow.y - MARGIN_BOTTOM
      }
      const remainingPx = bitmap.height - sourceY
      const slicePx = Math.max(1, Math.min(remainingPx, Math.floor(available / scale)))
      canvas.height = slicePx
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bitmap, 0, sourceY, bitmap.width, slicePx, 0, 0, bitmap.width, slicePx)

      const jpg = await flow.doc.embedJpg(await canvasJpegBytes(canvas))
      const drawHeight = slicePx * scale
      flow.page!.drawImage(jpg, {
        x: MARGIN_X,
        y: flow.y - drawHeight,
        width: flow.contentWidth,
        height: drawHeight,
      })
      flow.y -= drawHeight
      sourceY += slicePx
    }
  } finally {
    bitmap.close()
  }
  flow.y -= QUESTION_GAP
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

  const soalanFlow: FlowState = { doc: soalanDoc, font, fontBold, page: null, y: 0, contentWidth: 0 }
  for (const item of payload.items) {
    const header = safeAscii(
      `Soalan ${item.turutan} | ${item.babUtama} | ${item.jenis === 'objektif' ? 'Objektif (1 markah)' : `${item.markah} markah`} | ${item.paparanKertas}${item.nomborSoalan ? ` #${item.nomborSoalan}` : ''}`,
    )
    try {
      const jpgBytes = await fetchJpgBytes(item.id, 'soalan', payload.id)
      await drawJpgFlow(soalanFlow, jpgBytes, header)
    } catch {
      drawFlowHeader(soalanFlow, header)
      soalanFlow.page!.drawText('Imej soalan gagal dimuat dari pelayan storan.', {
        x: MARGIN_X,
        y: soalanFlow.y - 2,
        size: 10,
        font,
        color: rgb(0.57, 0.25, 0.05),
      })
      soalanFlow.y -= 22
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

  const skemaFlow: FlowState = { doc: skemaDoc, font: sFont, fontBold: sBold, page: null, y: 0, contentWidth: 0 }
  for (const item of subjItems) {
    const header = safeAscii(
      `Skema Soalan ${item.turutan} | ${item.babUtama} | ${item.paparanKertas}${item.nomborSoalan ? ` #${item.nomborSoalan}` : ''}`,
    )
    try {
      const jpgBytes = await fetchJpgBytes(item.id, 'skema', payload.id)
      await drawJpgFlow(skemaFlow, jpgBytes, header)
    } catch {
      drawFlowHeader(skemaFlow, header)
      skemaFlow.page!.drawText('Imej skema gagal dimuat.', {
        x: MARGIN_X,
        y: skemaFlow.y - 2,
        size: 10,
        font: sFont,
        color: rgb(0.57, 0.25, 0.05),
      })
      skemaFlow.y -= 22
    }
  }

  const soalanBytes = await soalanDoc.save()
  const skemaBytes = await skemaDoc.save()

  triggerDownload(soalanBytes, `SmartBank-Soalan-${shortId}.pdf`)
  setTimeout(() => {
    triggerDownload(skemaBytes, `SmartBank-Skema-${shortId}.pdf`)
  }, 300)
}
