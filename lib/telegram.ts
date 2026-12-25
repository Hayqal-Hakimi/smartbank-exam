import { createHmac, timingSafeEqual } from 'node:crypto'
import { PLAN_POLICIES, TELEGRAM_CONFIG } from './config'
import { formatRM, formatWaktuMY } from './format'
import { QR_IMAGE_BASE64_PLACEHOLDER } from './qr-bayaran-image'

export type QrPlan = 'PRO' | 'MAX'

const TOKEN_CONTEXT = 'smartbank-qr:v1:'
const TOKEN_MAC_BYTES = 16

export type QrTokenPayload = { userId: string; plan: QrPlan; exp: number }

function planCode(plan: QrPlan): number {
  return plan === 'PRO' ? 1 : 2
}

/** Token padat untuk parameter `start` Telegram (maks 64 aksara): userId + pelan + tamat tempoh + HMAC. */
export function signQrToken(payload: QrTokenPayload, secret: string): string {
  if (!secret) throw new Error('Rahsia token tiada.')
  if (payload.plan !== 'PRO' && payload.plan !== 'MAX') throw new Error('Pelan tidak sah.')
  if (!Number.isInteger(payload.exp) || payload.exp < 0 || payload.exp > 0xffffffff) {
    throw new Error('Tamat tempoh token tidak sah.')
  }
  const uid = Buffer.from(payload.userId, 'utf8')
  if (uid.length === 0 || uid.length > 26) throw new Error('ID pengguna tidak sah.')

  const body = Buffer.alloc(1 + uid.length + 1 + 4)
  body[0] = uid.length
  uid.copy(body, 1)
  body[1 + uid.length] = planCode(payload.plan)
  body.writeUInt32BE(payload.exp, 2 + uid.length)

  const mac = createHmac('sha256', secret)
    .update(TOKEN_CONTEXT)
    .update(body)
    .digest()
    .subarray(0, TOKEN_MAC_BYTES)
  return Buffer.concat([body, mac]).toString('base64url')
}

export function verifyQrToken(token: string, secret: string, nowSec: number): QrTokenPayload | null {
  if (!secret || !/^[A-Za-z0-9_-]{1,64}$/.test(token)) return null
  const buf = Buffer.from(token, 'base64url')
  const uidLen = buf[0]
  if (!uidLen || uidLen > 26) return null
  const bodyLen = 1 + uidLen + 1 + 4
  if (buf.length !== bodyLen + TOKEN_MAC_BYTES) return null

  const body = buf.subarray(0, bodyLen)
  const given = buf.subarray(bodyLen)
  const expected = createHmac('sha256', secret)
    .update(TOKEN_CONTEXT)
    .update(body)
    .digest()
    .subarray(0, TOKEN_MAC_BYTES)
  if (!timingSafeEqual(given, expected)) return null

  const plan = body[1 + uidLen] === 1 ? 'PRO' : body[1 + uidLen] === 2 ? 'MAX' : null
  if (!plan) return null
  const exp = body.readUInt32BE(2 + uidLen)
  if (exp <= nowSec) return null

  return { userId: body.subarray(1, 1 + uidLen).toString('utf8'), plan, exp }
}

export function buildTelegramDeepLink(username: string, token: string): string | null {
  if (!/^[A-Za-z0-9_]{3,64}$/.test(username)) return null
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(token)) return null
  return `https://t.me/${username}?start=${token}`
}

/** Pautan bot QR untuk borang /akaun; null jika bot atau rahsia belum dikonfigurasi. */
export function buildPaymentTelegramLinks(
  userId: string,
  nowSec = Math.floor(Date.now() / 1000),
): Record<QrPlan, string | null> {
  const secret = process.env.AUTH_SECRET || ''
  const username = TELEGRAM_CONFIG.qrBotUsername
  const exp = nowSec + TELEGRAM_CONFIG.qrTokenTtlMinutes * 60
  if (!secret || !username) return { PRO: null, MAX: null }

  const link = (plan: QrPlan) => {
    try {
      return buildTelegramDeepLink(username, signQrToken({ userId, plan, exp }, secret))
    } catch {
      return null
    }
  }
  return { PRO: link('PRO'), MAX: link('MAX') }
}

export function formatQrCaption(plan: QrPlan): string {
  const policy = PLAN_POLICIES[plan]
  return [
    `SmartBank Study — QR Bayaran (${policy.nama} ${formatRM(policy.amountSen)})`,
    '',
    '1. Imbas QR ini dan bayar jumlah tepat.',
    '2. Salin ID transaksi daripada resit.',
    '3. Selepas pembayaran, hantar ID transaksi pada ruangan di web yang disediakan.',
  ].join('\n')
}

export function formatAdminPaymentDm(input: {
  plan: QrPlan
  amountSen: number
  transactionRef: string
  tempat: string
  createdAt: string | Date
  userName?: string | null
  userEmail?: string | null
}): string {
  const policy = PLAN_POLICIES[input.plan]
  const nama = input.userName?.trim()
  const emel = input.userEmail?.trim()
  const pengguna = [nama, emel ? `(${emel})` : null].filter(Boolean).join(' ') || 'Pengguna'
  return [
    'Bayaran baharu menunggu semakan',
    `${policy.nama} · ${formatRM(input.amountSen)}`,
    pengguna,
    `Ref: ${input.transactionRef}`,
    `Tempat: ${input.tempat}`,
    `Dihantar: ${formatWaktuMY(input.createdAt)}`,
  ].join('\n')
}

type TelegramResult = { ok: boolean; description?: string }

async function telegramFetch(
  botToken: string,
  method: string,
  body: FormData | Record<string, unknown>,
): Promise<TelegramResult> {
  try {
    const isForm = body instanceof FormData
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      ...(isForm ? { body } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null
    if (!res.ok || !data?.ok) {
      console.error(`Telegram ${method} gagal:`, data?.description || `HTTP ${res.status}`)
      return { ok: false, description: data?.description }
    }
    return { ok: true }
  } catch {
    console.error(`Telegram ${method} gagal: ralat rangkaian.`)
    return { ok: false, description: 'Ralat rangkaian.' }
  }
}

export function sendTelegramMessage(botToken: string, chatId: string | number, text: string) {
  return telegramFetch(botToken, 'sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  })
}

export function sendTelegramQrPhoto(botToken: string, chatId: string | number, caption: string) {
  const base64 = process.env.TELEGRAM_QR_IMAGE_BASE64 || QR_IMAGE_BASE64_PLACEHOLDER
  const bytes = new Uint8Array(Buffer.from(base64, 'base64'))
  const form = new FormData()
  form.set('chat_id', String(chatId))
  form.set('caption', caption)
  const isPng = base64.startsWith('iVBOR')
  const mime = isPng ? 'image/png' : 'image/jpeg'
  const filename = isPng ? 'qr-bayaran.png' : 'qr-bayaran.jpg'
  form.set('photo', new Blob([bytes], { type: mime }), filename)
  return telegramFetch(botToken, 'sendPhoto', form)
}

/** Hantar DM admin untuk ID transaksi baharu; tidak pernah gagal menghalang permohonan pengguna. */
export async function notifyAdminNewPayment(input: Parameters<typeof formatAdminPaymentDm>[0]): Promise<void> {
  const { adminBotToken, adminChatId } = TELEGRAM_CONFIG
  if (!adminBotToken || !adminChatId) return
  try {
    await sendTelegramMessage(adminBotToken, adminChatId, formatAdminPaymentDm(input))
  } catch {
    console.error('DM admin Telegram gagal: ralat tidak dijangka.')
  }
}
