import { APP_CONFIG } from '@/lib/config'

/**
 * Bina URL awam Cloudflare R2 dengan encode setiap segmen laluan
 * supaya aksara `#` (cth. `#10.jpg` -> `%2310.jpg`) dan ruang tidak ditafsir sebagai fragmen URL.
 */
export function buildR2Url(objectKey: string | null | undefined): string | null {
  if (!objectKey) return null
  const cleanKey = objectKey.replace(/^\/+/, '').trim()
  if (!cleanKey) return null
  const encodedPath = cleanKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  return `${APP_CONFIG.r2BaseUrl}/${encodedPath}`
}
