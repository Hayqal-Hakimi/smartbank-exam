const MONTHS_MY = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis']

/** Waktu Malaysia (Asia/Kuala_Lumpur), cth "24 Dis 2026, 2:15 petang". */
export function formatWaktuMY(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0)

  const day = get('day')
  const month = MONTHS_MY[get('month') - 1]
  const year = get('year')
  const hour = get('hour')
  const minute = String(get('minute')).padStart(2, '0')
  const hour12 = hour % 12 || 12
  const waktu = hour < 12 ? 'pagi' : 'petang'
  return `${day} ${month} ${year}, ${hour12}:${minute} ${waktu}`
}

export function formatRM(amountSen: number): string {
  const ringgit = amountSen / 100
  return `RM${Number.isInteger(ringgit) ? ringgit : ringgit.toFixed(2)}`
}
