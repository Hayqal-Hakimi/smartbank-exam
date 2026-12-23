import { PLAN_POLICIES } from '@/lib/config'

const PERCUMA = PLAN_POLICIES.PERCUMA

export const KUOTA_PERCUMA = {
  pantas: PERCUMA.pantasLimit,
  set: PERCUMA.setLimit,
  pdf: PERCUMA.pdfLimit ?? 0,
  hari: PERCUMA.resetHours / 24,
} as const

export const TAJUK_KUOTA = `Percuma: ${KUOTA_PERCUMA.pantas} Pantas, ${KUOTA_PERCUMA.set} Set, ${KUOTA_PERCUMA.pdf} PDF setiap ${KUOTA_PERCUMA.hari} hari`
export const ARIA_KUOTA = `Baki kuota percuma: ${KUOTA_PERCUMA.pantas} Pantas, ${KUOTA_PERCUMA.set} set, ${KUOTA_PERCUMA.pdf} PDF`
