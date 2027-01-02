'use client'

import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { APP_CONFIG } from '@/lib/config'
import type { PdfManifest } from '@/lib/r2'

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

export type PdfProgressPhase = 'menyemak' | 'soalan' | 'skema' | 'muat-turun'

export type PdfProgress = {
  phase: PdfProgressPhase
  soalanDone: number
  soalanTotal: number
  skemaDone: number
  skemaTotal: number
}

export type PdfRowState = 'pending' | 'active' | 'done'

const PDF_PHASE_ORDER: Record<PdfProgressPhase, number> = {
  menyemak: 0,
  soalan: 1,
  skema: 2,
  'muat-turun': 3,
}

/** Status satu baris kemajuan pada fasa semasa. */
export function pdfRowState(progress: PdfProgress, row: 'soalan' | 'skema'): PdfRowState {
  const total = row === 'soalan' ? progress.soalanTotal : progress.skemaTotal
  const done = row === 'soalan' ? progress.soalanDone : progress.skemaDone
  if (total === 0) return 'done'
  const diff = PDF_PHASE_ORDER[progress.phase] - PDF_PHASE_ORDER[row]
  if (diff < 0) return 'pending'
  if (diff > 0) return 'done'
  return done >= total ? 'done' : 'active'
}

/** Kiraan unit yang diproses dalam setiap PDF; sama dengan gelung dalam generateBrowserPdfs. */
export function pdfProgressTotals(
  items: Pick<PdfQuestionItem, 'jenis' | 'adaSkema'>[],
): { soalan: number; skema: number } {
  return {
    soalan: items.length,
    skema: items.filter((q) => q.jenis === 'subjektif' && q.adaSkema).length,
  }
}

export type PdfDownloadFile = {
  label: string
  filename: string
  bytes: Uint8Array
}

export type PdfGenerateResult = {
  failedImages: number
  files: PdfDownloadFile[]
}

export function triggerDownload(bytes: Uint8Array, filename: string) {
  if (typeof document === 'undefined') return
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

async function fetchJpgBytes(url: string | undefined): Promise<ArrayBuffer> {
  if (!url) {
    throw new Error('URL imej tiada dalam manifest')
  }
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Gagal muat imej (${res.status})`)
  }
  return res.arrayBuffer()
}

const PDF_DOWNLOAD_CONCURRENCY = Math.max(
  1,
  Math.floor(Number(APP_CONFIG.pdfDownloadConcurrency) || 4),
)

function createImagePrefetcher(urls: Array<string | undefined>, concurrency: number) {
  const queue = Array.from(new Set(urls.filter((u): u is string => Boolean(u))))
  const pending = new Map<string, Promise<ArrayBuffer>>()
  let next = 0
  const pump = () => {
    while (pending.size < concurrency && next < queue.length) {
      const url = queue[next++]
      const promise = fetchJpgBytes(url)
      promise.catch(() => {})
      pending.set(url, promise)
    }
  }
  pump()
  return (url: string | undefined): Promise<ArrayBuffer> => {
    if (!url) return fetchJpgBytes(url)
    const promise = pending.get(url)
    if (promise) {
      pending.delete(url)
      pump()
      return promise
    }
    return fetchJpgBytes(url)
  }
}

function detectImageKind(bytes: ArrayBuffer): 'jpeg' | 'png' | 'webp' | 'unknown' {
  const v = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 12))
  if (v.length >= 3 && v[0] === 0xff && v[1] === 0xd8 && v[2] === 0xff) return 'jpeg'
  if (
    v.length >= 8 &&
    v[0] === 0x89 &&
    v[1] === 0x50 &&
    v[2] === 0x4e &&
    v[3] === 0x47 &&
    v[4] === 0x0d &&
    v[5] === 0x0a &&
    v[6] === 0x1a &&
    v[7] === 0x0a
  ) {
    return 'png'
  }
  if (
    v.length >= 12 &&
    v[0] === 0x52 &&
    v[1] === 0x49 &&
    v[2] === 0x46 &&
    v[3] === 0x46 &&
    v[8] === 0x57 &&
    v[9] === 0x45 &&
    v[10] === 0x42 &&
    v[11] === 0x50
  ) {
    return 'webp'
  }
  return 'unknown'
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
const MIN_FIRST_SLICE_HEIGHT = 180
const SLICE_JPEG_QUALITY = 0.9
const BAND_SCAN_WIDTH = 300
const BAND_DARK_LUMINANCE = 200
const BAND_DARK_RATIO = 0.005
const BAND_MIN_HEIGHT_PX = 8
const PREFERRED_BAND_PT = 20
const PREFERRED_BAND_SLACK = 0.2

export type BlankBand = { start: number; end: number }

/** Pilih titik potong pada jalur putih; utamakan jurang besar berhampiran had halaman. */
export function pickCutRow(
  bands: BlankBand[],
  sourceY: number,
  limit: number,
  scale: number,
  pageHeightPt: number,
  minSlicePt = MIN_SLICE_HEIGHT,
): number {
  let preferred = -1
  let any = -1
  const slackPt = pageHeightPt * PREFERRED_BAND_SLACK
  for (const band of bands) {
    if (band.end <= sourceY) continue
    if (band.start >= limit) break
    const cut = Math.min(band.end, limit)
    if (cut <= sourceY) continue
    if ((cut - sourceY) * scale < minSlicePt) continue
    if (cut > any) any = cut
    if ((band.end - band.start) * scale >= PREFERRED_BAND_PT && (limit - cut) * scale <= slackPt) {
      if (cut > preferred) preferred = cut
    }
  }
  if (preferred >= 0) return preferred
  return any >= 0 ? any : limit
}

type FlowState = {
  doc: PDFDocument
  font: PDFFont
  fontBold: PDFFont
  page: PDFPage | null
  pageHeight: number
  y: number
  contentWidth: number
}

function startFlowPage(flow: FlowState) {
  flow.page = flow.doc.addPage(PageSizes.A4)
  const { width, height } = flow.page.getSize()
  flow.pageHeight = height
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

/** Cari jalur mendatar hampir putih pada imej (dikurangkan ke BAND_SCAN_WIDTH untuk laju). */
function detectBlankBands(bitmap: ImageBitmap): BlankBand[] {
  const scanWidth = Math.min(BAND_SCAN_WIDTH, bitmap.width)
  const scanHeight = Math.max(1, Math.round((bitmap.height * scanWidth) / bitmap.width))
  const canvas = document.createElement('canvas')
  canvas.width = scanWidth
  canvas.height = scanHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas tidak tersedia')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, scanWidth, scanHeight)
  ctx.drawImage(bitmap, 0, 0, scanWidth, scanHeight)
  const { data } = ctx.getImageData(0, 0, scanWidth, scanHeight)
  const maxDark = Math.floor(scanWidth * BAND_DARK_RATIO)
  const rowsToSource = bitmap.height / scanHeight
  const bands: BlankBand[] = []
  let start = -1
  for (let y = 0; y <= scanHeight; y++) {
    let blank = false
    if (y < scanHeight) {
      let dark = 0
      for (let x = 0; x < scanWidth; x++) {
        const i = (y * scanWidth + x) * 4
        const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
        if (lum < BAND_DARK_LUMINANCE) {
          dark++
          if (dark > maxDark) break
        }
      }
      blank = dark <= maxDark
    }
    if (blank) {
      if (start < 0) start = y
    } else if (start >= 0) {
      const a = Math.round(start * rowsToSource)
      const b = Math.round(y * rowsToSource)
      if (b - a >= BAND_MIN_HEIGHT_PX) bands.push({ start: a, end: b })
      start = -1
    }
  }
  return bands
}

export function getImageDimensions(
  bytes: ArrayBuffer,
  kind: 'jpeg' | 'png' | 'webp' | 'unknown',
): { width: number; height: number } | null {
  const b = new Uint8Array(bytes)
  const v = new DataView(bytes)
  if (kind === 'png') {
    if (b.length < 24 || b[12] !== 0x49 || b[13] !== 0x48 || b[14] !== 0x44 || b[15] !== 0x52) {
      return null
    }
    const width = v.getUint32(16, false)
    const height = v.getUint32(20, false)
    return width > 0 && height > 0 ? { width, height } : null
  }
  if (kind !== 'jpeg' || b.length < 4) return null
  let i = 2
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null
    while (i < b.length && b[i] === 0xff) i++
    if (i >= b.length) return null
    const marker = b[i++]
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue
    if (marker === 0xd9 || marker === 0xda) break
    if (i + 2 > b.length) break
    const segLen = v.getUint16(i, false)
    if (segLen < 2 || i + segLen > b.length) break
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (segLen < 7) return null
      const height = v.getUint16(i + 3, false)
      const width = v.getUint16(i + 5, false)
      return width > 0 && height > 0 ? { width, height } : null
    }
    i += segLen
  }
  return null
}

/** Lukis imej JPG penuh lebar halaman; potong sambung ke halaman seterusnya pada jalur putih. */
async function drawJpgFlow(flow: FlowState, jpgBytes: ArrayBuffer, label: string) {
  const kind = detectImageKind(jpgBytes)
  const dims = getImageDimensions(jpgBytes, kind)
  if (dims && (kind === 'jpeg' || kind === 'png')) {
    if (!flow.page) startFlowPage(flow)
    const scale = flow.contentWidth / dims.width
    const drawnHeight = dims.height * scale
    const fullHeight = flow.pageHeight - MARGIN_TOP - MARGIN_BOTTOM
    if (HEADER_LINE + drawnHeight <= fullHeight) {
      if (flow.y - MARGIN_BOTTOM - HEADER_LINE < drawnHeight) startFlowPage(flow)
      drawFlowHeader(flow, label)
      const embedded =
        kind === 'jpeg' ? await flow.doc.embedJpg(jpgBytes) : await flow.doc.embedPng(jpgBytes)
      flow.page!.drawImage(embedded, {
        x: MARGIN_X,
        y: flow.y - drawnHeight,
        width: flow.contentWidth,
        height: drawnHeight,
      })
      flow.y -= drawnHeight + QUESTION_GAP
      return
    }
  }

  const mime = kind === 'png' ? 'image/png' : kind === 'webp' ? 'image/webp' : 'image/jpeg'
  const bitmap = await createImageBitmap(new Blob([jpgBytes], { type: mime }))
  try {
    if (!flow.page) startFlowPage(flow)
    const scale = flow.contentWidth / bitmap.width
    const drawnHeight = bitmap.height * scale
    const fullHeight = flow.pageHeight - MARGIN_TOP - MARGIN_BOTTOM
    const fitsPage = HEADER_LINE + drawnHeight <= fullHeight

    if (fitsPage) {
      if (flow.y - MARGIN_BOTTOM - HEADER_LINE < drawnHeight) startFlowPage(flow)
    } else if (flow.y - MARGIN_BOTTOM - HEADER_LINE < MIN_FIRST_SLICE_HEIGHT) {
      startFlowPage(flow)
    }

    if (fitsPage && (kind === 'jpeg' || kind === 'png')) {
      drawFlowHeader(flow, label)
      const embedded =
        kind === 'jpeg' ? await flow.doc.embedJpg(jpgBytes) : await flow.doc.embedPng(jpgBytes)
      flow.page!.drawImage(embedded, {
        x: MARGIN_X,
        y: flow.y - drawnHeight,
        width: flow.contentWidth,
        height: drawnHeight,
      })
      flow.y -= drawnHeight + QUESTION_GAP
      return
    }

    const bands = fitsPage ? [] : detectBlankBands(bitmap)
    if (!fitsPage) {
      const firstAvail = flow.y - MARGIN_BOTTOM - HEADER_LINE
      if (firstAvail + 1e-6 < fullHeight - HEADER_LINE) {
        const limitPx = Math.floor(firstAvail / scale)
        const cut = pickCutRow(bands, 0, limitPx, scale, flow.pageHeight, MIN_FIRST_SLICE_HEIGHT)
        const onBand = bands.some((b) => cut >= b.start && cut <= b.end)
        if (!onBand) startFlowPage(flow)
      }
    }
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas tidak tersedia')

    let sourceY = 0
    let first = true
    while (sourceY < bitmap.height) {
      const available = flow.y - MARGIN_BOTTOM - (first ? HEADER_LINE : 0)
      const remainingPx = bitmap.height - sourceY
      let slicePx = remainingPx
      if (remainingPx * scale > available + 1e-6) {
        const limitPx = sourceY + Math.floor(available / scale)
        const cut = pickCutRow(
          bands,
          sourceY,
          limitPx,
          scale,
          flow.pageHeight,
          first ? MIN_FIRST_SLICE_HEIGHT : MIN_SLICE_HEIGHT,
        )
        slicePx = Math.max(1, cut - sourceY)
      }

      if (first) drawFlowHeader(flow, label)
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
      first = false
      if (sourceY < bitmap.height) startFlowPage(flow)
    }
    flow.y -= QUESTION_GAP
  } finally {
    bitmap.close()
  }
}

export async function generateBrowserPdfs(
  payload: PdfSetPayload,
  options: { manifest: PdfManifest; onProgress?: (progress: PdfProgress) => void },
): Promise<PdfGenerateResult> {
  const shortId = payload.id.slice(-6)
  const tiadaSkemaItems = payload.items.filter((q) => q.jawapanStatus === 'tiada')
  const { soalan: soalanTotal, skema: skemaTotal } = pdfProgressTotals(payload.items)
  let soalanDone = 0
  let skemaDone = 0
  let failedImages = 0
  const report = (phase: PdfProgressPhase) => {
    options.onProgress?.({ phase, soalanDone, soalanTotal, skemaDone, skemaTotal })
  }

  report('soalan')

  const loadImage = createImagePrefetcher(
    [
      ...payload.items.map((item) => options.manifest[item.id]?.soalan),
      ...payload.items
        .filter((q) => q.jenis === 'subjektif' && q.adaSkema)
        .map((item) => options.manifest[item.id]?.skema),
    ],
    PDF_DOWNLOAD_CONCURRENCY,
  )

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
    let shown = 0
    for (const item of tiadaSkemaItems.slice(0, 20)) {
      cover.drawText(
        safeAscii(`- Soalan ${item.turutan} (${item.babUtama} - ${item.paparanKertas})`),
        { x: 50, y, size: 9, font },
      )
      shown += 1
      y -= 13
      if (y < 70) break
    }
    const extraMissing = tiadaSkemaItems.length - shown
    if (extraMissing > 0) {
      cover.drawText(safeAscii(`... dan ${extraMissing} soalan lagi tiada skema.`), {
        x: 50,
        y: Math.max(y, 52),
        size: 9,
        font: fontBold,
      })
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

  const soalanFlow: FlowState = { doc: soalanDoc, font, fontBold, page: null, pageHeight: 0, y: 0, contentWidth: 0 }
  for (const item of payload.items) {
    const header = safeAscii(
      `Soalan ${item.turutan} | ${item.babUtama} | ${item.jenis === 'objektif' ? 'Objektif (1 markah)' : `${item.markah} markah`} | ${item.paparanKertas}${item.nomborSoalan ? ` #${item.nomborSoalan}` : ''}`,
    )
    try {
      const jpgBytes = await loadImage(options.manifest[item.id]?.soalan)
      await drawJpgFlow(soalanFlow, jpgBytes, header)
    } catch {
      failedImages += 1
      drawFlowHeader(soalanFlow, header)
      soalanFlow.page!.drawText('Imej soalan gagal dimuat dari pelayan storan.', {
        x: MARGIN_X,
        y: soalanFlow.y - 2,
        size: 10,
        font,
        color: rgb(0.57, 0.25, 0.05),
      })
      soalanFlow.y -= 22
    } finally {
      soalanDone += 1
      report('soalan')
    }
  }

  // 2. Bina PDF Skema (fail berasingan)
  report('skema')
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

  const skemaFlow: FlowState = { doc: skemaDoc, font: sFont, fontBold: sBold, page: null, pageHeight: 0, y: 0, contentWidth: 0 }
  for (const item of subjItems) {
    const header = safeAscii(
      `Skema Soalan ${item.turutan} | ${item.babUtama} | ${item.paparanKertas}${item.nomborSoalan ? ` #${item.nomborSoalan}` : ''}`,
    )
    try {
      const jpgBytes = await loadImage(options.manifest[item.id]?.skema)
      await drawJpgFlow(skemaFlow, jpgBytes, header)
    } catch {
      failedImages += 1
      drawFlowHeader(skemaFlow, header)
      skemaFlow.page!.drawText('Imej skema gagal dimuat.', {
        x: MARGIN_X,
        y: skemaFlow.y - 2,
        size: 10,
        font: sFont,
        color: rgb(0.57, 0.25, 0.05),
      })
      skemaFlow.y -= 22
    } finally {
      skemaDone += 1
      report('skema')
    }
  }

  report('muat-turun')
  const soalanBytes = await soalanDoc.save()
  const skemaBytes = await skemaDoc.save()
  const files: PdfDownloadFile[] = [
    { label: 'PDF Soalan', filename: `SmartBank-Soalan-${shortId}.pdf`, bytes: soalanBytes },
    { label: 'PDF Skema', filename: `SmartBank-Skema-${shortId}.pdf`, bytes: skemaBytes },
  ]

  triggerDownload(files[0].bytes, files[0].filename)
  setTimeout(() => {
    triggerDownload(files[1].bytes, files[1].filename)
  }, 300)

  return { failedImages, files }
}
