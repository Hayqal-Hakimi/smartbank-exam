'use client'

let cached: Promise<string | null> | null = null

async function computeFingerprint(): Promise<string | null> {
  try {
    const skrin = `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}@${window.devicePixelRatio ?? 1}`
    const zon = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
    const bahasa = navigator.language ?? ''
    const mentah = `${navigator.userAgent}|${skrin}|${zon}|${bahasa}`
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mentah))
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32)
  } catch {
    return null
  }
}

export function getFingerprint(): Promise<string | null> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if (!cached) cached = computeFingerprint()
  return cached
}

export async function fingerprintHeaders(): Promise<Record<string, string>> {
  const fp = await getFingerprint()
  return fp ? { 'X-SB-Fingerprint': fp } : {}
}
