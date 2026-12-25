import { timingSafeEqual } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { TELEGRAM_CONFIG } from '@/lib/config'
import { formatQrCaption, sendTelegramMessage, sendTelegramQrPhoto, verifyQrToken } from '@/lib/telegram'

function webhookSecretMatches(given: string | null): boolean {
  const expected = TELEGRAM_CONFIG.webhookSecret
  if (!expected || !given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Webhook bot Telegram QR: `/start <token>` → hantar QR bayaran; tiada balasan untuk mesej lain. */
export async function POST(request: NextRequest) {
  if (!webhookSecretMatches(request.headers.get('x-telegram-bot-api-secret-token'))) {
    return NextResponse.json({ error: 'Tidak sah.' }, { status: 401 })
  }

  const botToken = TELEGRAM_CONFIG.qrBotToken
  if (!botToken) {
    console.error('Webhook Telegram: TELEGRAM_QR_BOT_TOKEN belum ditetapkan.')
    return NextResponse.json({ ok: true })
  }

  const update = await request.json().catch(() => null)
  const message = update?.message
  const chatId = message?.chat?.id
  const text = typeof message?.text === 'string' ? message.text.trim() : ''
  if ((typeof chatId !== 'number' && typeof chatId !== 'string') || !text.startsWith('/start')) {
    return NextResponse.json({ ok: true })
  }

  const match = /^\/start(?:@[A-Za-z0-9_]+)?(?:\s+(\S+))?$/.exec(text)
  const token = match?.[1]
  if (!token) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Buka halaman Akaun di laman SmartBank Study dan tekan butang Telegram untuk menerima QR bayaran.',
    )
    return NextResponse.json({ ok: true })
  }

  const payload = verifyQrToken(token, process.env.AUTH_SECRET || '', Math.floor(Date.now() / 1000))
  if (!payload) {
    await sendTelegramMessage(
      botToken,
      chatId,
      'Pautan QR tidak sah atau sudah tamat tempoh. Kembali ke halaman Akaun dan tekan butang Telegram semula.',
    )
    return NextResponse.json({ ok: true })
  }

  await sendTelegramQrPhoto(botToken, chatId, formatQrCaption(payload.plan))
  return NextResponse.json({ ok: true })
}
