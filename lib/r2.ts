import { createHash, createHmac } from 'node:crypto'

const R2_REGION = 'auto'
const R2_SERVICE = 's3'
const R2_SIGNED_EXPIRY_SECONDS = 120
// TTL URL R2 dalam manifest PDF — cukup untuk jana 2 PDF dalam pelayar.
export const R2_PDF_MANIFEST_EXPIRY_SECONDS = 600
// R2 private: route /api/imej menyuntik setId untuk semakan pemilikan set.
const IMEJ_QUERY_SKEMA = 'skema'

export type PdfManifestEntry = { soalan?: string; skema?: string }
export type PdfManifest = Record<string, PdfManifestEntry>

/** URL proxy aplikasi (bukan URL R2 awam) untuk imej soalan/skema. */
export function buildImejUrl(
  questionId: string,
  jenis: 'soalan' | 'skema',
  setId?: string | null,
): string {
  const query = new URLSearchParams({ jenis: jenis === IMEJ_QUERY_SKEMA ? IMEJ_QUERY_SKEMA : 'soalan' })
  if (setId) query.set('setId', setId)
  return `/api/imej/${encodeURIComponent(questionId)}?${query.toString()}`
}

function r2Config() {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim()
  const endpoint = (process.env.R2_S3_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')).replace(/\/+$/, '')
  const bucket = (process.env.R2_BUCKET || '').trim()
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim()
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null
  return { host: new URL(endpoint).host, bucket, accessKeyId, secretAccessKey }
}

function encodeKey(objectKey: string): string {
  return objectKey
    .replace(/^\/+/, '')
    .trim()
    .split('/')
    .map((segment) => encodeQuery(segment))
    .join('/')
}

function sha256Hex(data: string): string {
  return createHash('sha256').update(data).digest('hex')
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

function encodeQuery(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

/**
 * Presign GET (SigV4, query string) untuk bucket R2 peribadi.
 * Pulangkan null bila kredensial R2 belum dikonfigurasi.
 */
export function signedR2GetUrl(
  objectKey: string | null | undefined,
  now: Date = new Date(),
  expiresSeconds: number = R2_SIGNED_EXPIRY_SECONDS,
): string | null {
  const cfg = r2Config()
  const cleanKey = objectKey?.replace(/^\/+/, '').trim()
  if (!cfg || !cleanKey) return null

  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeKey(cleanKey)}`
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  const dateStamp = amzDate.slice(0, 8)
  const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`
  const params: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ]
  params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const canonicalQuery = params
    .map(([k, v]) => `${encodeQuery(k)}=${encodeQuery(v)}`)
    .join('&')

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuery,
    `host:${cfg.host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n')
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')
  const kDate = hmac(`AWS4${cfg.secretAccessKey}`, dateStamp)
  const kRegion = hmac(kDate, R2_REGION)
  const kService = hmac(kRegion, R2_SERVICE)
  const kSigning = hmac(kService, 'aws4_request')
  const signature = hmac(kSigning, stringToSign).toString('hex')

  return `https://${cfg.host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

/** Manifest URL R2 presigned untuk imej soalan/skema satu set (jana PDF terus dari R2). */
export function buildPdfManifest(
  items: Array<{ questionId: string; imejKey: string | null; skemaKey: string | null }>,
  now: Date = new Date(),
): PdfManifest {
  const manifest: PdfManifest = {}
  for (const item of items) {
    const entry: PdfManifestEntry = {}
    const soalan = signedR2GetUrl(item.imejKey, now, R2_PDF_MANIFEST_EXPIRY_SECONDS)
    if (soalan) entry.soalan = soalan
    const skema = signedR2GetUrl(item.skemaKey, now, R2_PDF_MANIFEST_EXPIRY_SECONDS)
    if (skema) entry.skema = skema
    if (entry.soalan || entry.skema) manifest[item.questionId] = entry
  }
  return manifest
}
