import type { PlanTier } from '@prisma/client'

const DEFAULT_R2_BASE_URL = 'https://pub-3dad0f2387c74c168db93ee1e67898e8.r2.dev'

export const APP_CONFIG = {
  r2BaseUrl: (process.env.NEXT_PUBLIC_R2_BASE_URL || DEFAULT_R2_BASE_URL).replace(/\/+$/, ''),
  maxDevicesPerUser: Number(process.env.MAX_DEVICES_PER_USER || 3),
  paidPlanDurationDays: Number(process.env.PAID_PLAN_DURATION_DAYS || 30),
  deviceCookieName: 'sb_device_id',
  adminEmails: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  /** Mod ujian tempatan: hanya aktif di luar production (next dev) dengan LOCAL_TEST_UNLIMITED=true. */
  localTest: process.env.NODE_ENV !== 'production' && process.env.LOCAL_TEST_UNLIMITED === 'true',
  localTestEmail: (process.env.LOCAL_TEST_EMAIL || 'ujian-tempatan@smartbank.local').toLowerCase(),
  localTestLimit: Number(process.env.LOCAL_TEST_LIMIT || 1000000),
} as const

export type PlanPolicy = {
  id: PlanTier
  nama: string
  hargaLabel: string
  amountSen: number
  pantasLimit: number
  setLimit: number
  pdfLimit: number | null
  resetHours: number
  windowLabel: string
  allowSaveSet: boolean
  features: string[]
}

const FREE_PANTAS = Number(process.env.FREE_PANTAS_LIMIT || 3)
const FREE_SET = Number(process.env.FREE_SET_LIMIT || 2)
const FREE_PDF = Number(process.env.FREE_PDF_LIMIT || 3)
const FREE_RESET_HOURS = Number(process.env.FREE_RESET_HOURS || 120)

const PRO_PANTAS = Number(process.env.PRO_PANTAS_LIMIT || 6)
const PRO_SET = Number(process.env.PRO_SET_LIMIT || 4)
const PRO_PDF = Number(process.env.PRO_PDF_LIMIT || 5)
const PRO_RESET_HOURS = Number(process.env.PRO_RESET_HOURS || 48)

const MAX_PANTAS = Number(process.env.MAX_PANTAS_LIMIT || 9)
const MAX_SET = Number(process.env.MAX_SET_LIMIT || 6)
const MAX_RESET_HOURS = Number(process.env.MAX_RESET_HOURS || 24)

function resetLabel(hours: number): string {
  if (hours >= 24 && hours % 24 === 0 && hours !== 24) return `${hours / 24} hari`
  return `${hours} jam`
}

export const PLAN_POLICIES: Record<PlanTier, PlanPolicy> = {
  PERCUMA: {
    id: 'PERCUMA',
    nama: 'Percuma',
    hargaLabel: 'RM0',
    amountSen: 0,
    pantasLimit: FREE_PANTAS,
    setLimit: FREE_SET,
    pdfLimit: FREE_PDF,
    resetHours: FREE_RESET_HOURS,
    windowLabel: `reset setiap ${resetLabel(FREE_RESET_HOURS)}`,
    allowSaveSet: false,
    features: [
      `${FREE_PANTAS} Soalan Pantas / ${resetLabel(FREE_RESET_HOURS)}`,
      `${FREE_SET} Set Soalan / ${resetLabel(FREE_RESET_HOURS)}`,
      `${FREE_PDF} PDF / ${resetLabel(FREE_RESET_HOURS)}`,
    ],
  },
  PRO: {
    id: 'PRO',
    nama: 'PRO',
    hargaLabel: 'RM5 / bulan',
    amountSen: 500,
    pantasLimit: PRO_PANTAS,
    setLimit: PRO_SET,
    pdfLimit: PRO_PDF,
    resetHours: PRO_RESET_HOURS,
    windowLabel: `reset setiap ${resetLabel(PRO_RESET_HOURS)}`,
    allowSaveSet: false,
    features: [
      `${PRO_PANTAS} Soalan Pantas / ${resetLabel(PRO_RESET_HOURS)}`,
      `${PRO_SET} Set Soalan / ${resetLabel(PRO_RESET_HOURS)}`,
      `${PRO_PDF} PDF / ${resetLabel(PRO_RESET_HOURS)}`,
    ],
  },
  MAX: {
    id: 'MAX',
    nama: 'MAX',
    hargaLabel: 'RM8 / bulan',
    amountSen: 800,
    pantasLimit: MAX_PANTAS,
    setLimit: MAX_SET,
    pdfLimit: null,
    resetHours: MAX_RESET_HOURS,
    windowLabel: `reset setiap ${resetLabel(MAX_RESET_HOURS)}`,
    allowSaveSet: true,
    features: [
      `${MAX_PANTAS} Soalan Pantas / ${resetLabel(MAX_RESET_HOURS)}`,
      `${MAX_SET} Set Soalan / ${resetLabel(MAX_RESET_HOURS)}`,
      'PDF tanpa had',
      'Simpan set',
    ],
  },
}

export const PAYMENT_INFO = {
  recipientName: process.env.NEXT_PUBLIC_PAYMENT_NAME || 'SmartBank Study (Manual DuitNow / TNG)',
  accountHint: process.env.NEXT_PUBLIC_PAYMENT_HINT || 'Imbas QR DuitNow / TNG eWallet dan masukkan ID transaksi rujukan.',
  qrImagePath: process.env.NEXT_PUBLIC_PAYMENT_QR_PATH || '/qr-bayaran.svg',
} as const
