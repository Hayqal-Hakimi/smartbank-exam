const allowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  allowedDevOrigins,
  env: {
    PDF_DOWNLOAD_CONCURRENCY: process.env.PDF_DOWNLOAD_CONCURRENCY ?? '4',
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
