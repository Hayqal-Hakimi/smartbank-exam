import { cookies, headers } from 'next/headers'
import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { APP_CONFIG, SITE_URL } from '@/lib/config'
import { getClientIp, QuotaError } from '@/lib/quota'

export async function getRequestMeta() {
  const cookieStore = await cookies()
  const hdrs = await headers()
  const existingToken = cookieStore.get(APP_CONFIG.deviceCookieName)?.value ?? null
  const deviceToken = existingToken || crypto.randomUUID()
  const fpRaw = hdrs.get('x-sb-fingerprint')?.trim().toLowerCase() ?? null
  const fingerprint = fpRaw && /^[a-f0-9]{16,64}$/.test(fpRaw) ? fpRaw : null
  return {
    deviceToken,
    isNewDeviceCookie: !existingToken,
    userAgent: hdrs.get('user-agent'),
    ipAddress: getClientIp(hdrs),
    fingerprint,
  }
}

export function attachDeviceCookie(res: NextResponse, deviceToken: string, isNew: boolean) {
  if (isNew) {
    res.cookies.set(APP_CONFIG.deviceCookieName, deviceToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
  }
  return res
}

export function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'private, no-store')
  return res
}

export function verifySameOrigin(request: Request): NextResponse | null {
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
    return withNoStore(NextResponse.json({ error: 'Permintaan rentas asal ditolak.' }, { status: 403 }))
  }
  const origin = request.headers.get('origin')
  if (origin) {
    const expectedHost =
      request.headers.get('x-forwarded-host') ??
      request.headers.get('host') ??
      new URL(SITE_URL).host
    try {
      const originHost = new URL(origin).host
      if (originHost !== expectedHost && originHost !== new URL(SITE_URL).host) {
        return withNoStore(NextResponse.json({ error: 'Permintaan rentas asal ditolak.' }, { status: 403 }))
      }
    } catch {
      return withNoStore(NextResponse.json({ error: 'Permintaan rentas asal ditolak.' }, { status: 403 }))
    }
  }
  return null
}

export function handleApiError(err: unknown) {
  if (err instanceof QuotaError) {
    return withNoStore(
      NextResponse.json({ error: err.message, code: err.code }, { status: err.status }),
    )
  }
  if (err instanceof ZodError) {
    return withNoStore(
      NextResponse.json({ error: 'Input tidak sah.', issues: err.issues }, { status: 400 }),
    )
  }
  console.error('API Error:', err)
  return withNoStore(NextResponse.json({ error: 'Ralat pelayan dalaman.' }, { status: 500 }))
}
