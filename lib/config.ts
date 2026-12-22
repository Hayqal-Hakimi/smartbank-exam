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
  setLimit: number
  pdfLimit: number
  windowHours: number
  windowLabel: string
  allowYearFilter: boolean
  allowStateFilter: boolean
  allowSaveSet: boolean
  features: string[]
}

export const PLAN_POLICIES: Record<PlanTier, PlanPolicy> = {
  PERCUMA: {
    id: 'PERCUMA',
    nama: 'Percuma',
    hargaLabel: 'RM0',
    amountSen: 0,
    setLimit: Number(process.env.FREE_SET_LIMIT || 5),
    pdfLimit: Number(process.env.FREE_PDF_LIMIT || 3),
    windowHours: Number(process.env.FREE_WINDOW_HOURS || 96),
    windowLabel: '4 hari (tetingkap bergerak)',
    allowYearFilter: false,
    allowStateFilter: false,
    allowSaveSet: false,
    features: ['5 set / 4 hari', '3 PDF / 4 hari', 'Tetingkap bergerak 4 hari'],
  },
  RM5: {
    id: 'RM5',
    nama: 'RM5',
    hargaLabel: 'RM5 / bulan',
    amountSen: 500,
    setLimit: Number(process.env.RM5_SET_LIMIT || 10),
    pdfLimit: Number(process.env.RM5_PDF_LIMIT || 30),
    windowHours: Number(process.env.PAID_WINDOW_HOURS || 24),
    windowLabel: '24 jam (tetingkap bergerak)',
    allowYearFilter: false,
    allowStateFilter: false,
    allowSaveSet: false,
    features: ['10 set / hari', '30 PDF / hari'],
  },
  RM10: {
    id: 'RM10',
    nama: 'RM10',
    hargaLabel: 'RM10 / bulan',
    amountSen: 1000,
    setLimit: Number(process.env.RM10_SET_LIMIT || 30),
    pdfLimit: Number(process.env.RM10_PDF_LIMIT || 60),
    windowHours: Number(process.env.PAID_WINDOW_HOURS || 24),
    windowLabel: '24 jam (tetingkap bergerak)',
    allowYearFilter: true,
    allowStateFilter: true,
    allowSaveSet: true,
    features: ['30 set / hari', '60 PDF / hari', 'Tapis tahun', 'Tapis negeri', 'Simpan set'],
  },
}

export const PAYMENT_INFO = {
  recipientName: process.env.NEXT_PUBLIC_PAYMENT_NAME || 'SmartBank Study (Manual DuitNow / TNG)',
  accountHint: process.env.NEXT_PUBLIC_PAYMENT_HINT || 'Imbas QR DuitNow / TNG eWallet dan masukkan ID transaksi rujukan.',
  qrImagePath: process.env.NEXT_PUBLIC_PAYMENT_QR_PATH || '/qr-bayaran.svg',
} as const
