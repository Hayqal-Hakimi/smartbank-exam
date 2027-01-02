'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { formatRM, formatWaktuMY } from '@/lib/format'
import { cn } from '@/lib/utils'

type PaymentStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

type PaymentItem = {
  id: string
  plan: 'PERCUMA' | 'PRO' | 'MAX'
  amountSen: number
  transactionRef: string
  tempat: string | null
  reviewNote: string | null
  status: PaymentStatus
  createdAt: string
  user: {
    id: string
    name: string | null
    email: string | null
    plan: string
  }
}

type FlagAccount = { id: string; label: string; plan: string }

export type DeviceFlag = {
  key: string
  jumlahAkaun: number
  jumlahToken: number
  terakhir: string
  overLimit: boolean
  accounts: FlagAccount[]
}

export type IpFlag = {
  ip: string
  jumlahAkaun: number
  terakhir: string
  accounts: FlagAccount[]
}

export type AdminStats = {
  pending: number
  approved30: number
  rejected30: number
}

type Props = {
  initialItems: PaymentItem[]
  stats: AdminStats
  deviceFlags: DeviceFlag[]
  ipFlags: IpFlag[]
  maxAkaun: number
  statsWindowDays: number
  paidPlanDurationDays: number
  telegramPreview: string | null
}

type Filter = 'ALL' | PaymentStatus
const FILTERS: Filter[] = ['ALL', 'PENDING', 'APPROVED', 'REJECTED']
const FILTER_LABEL: Record<Filter, string> = {
  ALL: 'Semua',
  PENDING: 'Menunggu',
  APPROVED: 'Diluluskan',
  REJECTED: 'Ditolak',
}

const DEFAULT_REJECT_NOTE = 'ID tiada dalam penyata'

function shortKey(key: string): string {
  const sep = key.indexOf(':')
  if (sep < 0) return key.slice(0, 10)
  const label = key.slice(0, sep)
  const value = key.slice(sep + 1)
  if (value.length <= 8) return `${label}:${value}`
  return `${label}:${value.slice(0, 4)}…${value.slice(-3)}`
}

function StatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold',
        status === 'APPROVED'
          ? 'bg-ok-bg text-ok'
          : status === 'REJECTED'
            ? 'bg-danger-bg text-danger'
            : 'bg-warn-bg text-warn',
      )}
    >
      {FILTER_LABEL[status]}
    </span>
  )
}

export function AdminPaymentsClient({
  initialItems,
  stats,
  deviceFlags,
  ipFlags,
  maxAkaun,
  statsWindowDays,
  paidPlanDurationDays,
  telegramPreview,
}: Props) {
  const [items, setItems] = useState(initialItems)
  const [liveStats, setLiveStats] = useState(stats)
  const [filter, setFilter] = useState<Filter>('ALL')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null)

  const counts: Record<Filter, number> = {
    ALL: items.length,
    PENDING: items.filter((i) => i.status === 'PENDING').length,
    APPROVED: items.filter((i) => i.status === 'APPROVED').length,
    REJECTED: items.filter((i) => i.status === 'REJECTED').length,
  }
  const visible = filter === 'ALL' ? items : items.filter((i) => i.status === filter)

  async function decide(id: string, decision: 'APPROVE' | 'REJECT') {
    setBusyId(id)
    setMessage(null)
    const reason = decision === 'REJECT' ? reasons[id]?.trim() : undefined
    try {
      const res = await fetch(`/api/admin/payments/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reason ? { decision, reason } : { decision }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setMessage({ text: data?.error || 'Gagal memproses permohonan.', isError: true })
        return
      }
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
                reviewNote: decision === 'REJECT' ? (data?.payment?.reviewNote ?? null) : null,
              }
            : item,
        ),
      )
      setLiveStats((prev) => ({
        pending: Math.max(0, prev.pending - 1),
        approved30: prev.approved30 + (decision === 'APPROVE' ? 1 : 0),
        rejected30: prev.rejected30 + (decision === 'REJECT' ? 1 : 0),
      }))
      setMessage({
        text: `Permohonan ${decision === 'APPROVE' ? 'diluluskan' : 'ditolak'}.`,
        isError: false,
      })
    } catch {
      setMessage({ text: 'Ralat rangkaian. Cuba semula.', isError: true })
    } finally {
      setBusyId(null)
    }
  }

  const statCards = [
    { label: 'Menunggu semakan', value: liveStats.pending, warna: 'text-warn' },
    { label: `Diluluskan (${statsWindowDays} hari)`, value: liveStats.approved30, warna: 'text-ok' },
    { label: `Ditolak (${statsWindowDays} hari)`, value: liveStats.rejected30, warna: 'text-danger' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {statCards.map((s) => (
          <div key={s.label} className="flex flex-col gap-1 rounded-lg border bg-surface p-3">
            <span className={cn('text-2xl font-bold leading-none', s.warna)}>{s.value}</span>
            <span className="text-[11px] leading-snug text-muted">{s.label}</span>
          </div>
        ))}
      </div>

      {message && (
        <p
          role={message.isError ? 'alert' : 'status'}
          className={cn(
            'rounded-md px-3 py-2 text-xs font-semibold',
            message.isError ? 'bg-danger-bg text-danger' : 'bg-ok-bg text-ok',
          )}
        >
          {message.text}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_356px] lg:items-start">
        <section aria-labelledby="permohonan-tajuk" className="flex min-w-0 flex-col gap-3 rounded-lg border bg-surface p-3">
          <div className="flex flex-col gap-2">
            <h2 id="permohonan-tajuk" className="text-base font-semibold">
              Permohonan Bayaran
            </h2>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Tapis status">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'flex min-h-11 shrink-0 items-center gap-1 rounded-md border px-3 text-xs font-semibold transition-colors',
                    filter === f
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-surface text-muted hover:border-primary hover:text-primary',
                  )}
                >
                  {FILTER_LABEL[f]}
                  <span>{counts[f]}</span>
                </button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted">
              Tiada rekod bayaran manual untuk tapisan ini.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {visible.map((item) => (
                <li key={item.id} className="flex flex-col gap-2 rounded-lg border bg-surface p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-semibold">{`${item.plan} (${formatRM(item.amountSen)})`}</span>
                      <span className="truncate text-xs text-muted">{`${item.user.name || '-'} · ${item.user.email || item.user.id}`}</span>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>

                  <div className="flex flex-col gap-0.5 text-xs">
                    <span className="break-all font-mono">{`Ref: ${item.transactionRef}`}</span>
                    <span>{`Tempat: ${item.tempat || '-'}`}</span>
                    <span className="text-muted">{`Dihantar ${formatWaktuMY(item.createdAt)}`}</span>
                  </div>

                  {item.status === 'PENDING' && (
                    <div className="flex flex-col gap-2 pt-1">
                      <input
                        type="text"
                        value={reasons[item.id] ?? ''}
                        onChange={(e) => setReasons((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        maxLength={200}
                        placeholder="Sebab tolak (pilihan)..."
                        aria-label={`Sebab tolak untuk ${item.transactionRef}`}
                        disabled={busyId === item.id}
                        className="min-h-11 rounded-md border bg-surface px-3 text-xs placeholder:text-muted"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Button size="sm" disabled={busyId === item.id} onClick={() => decide(item.id, 'APPROVE')}>
                          Luluskan
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === item.id}
                          onClick={() => decide(item.id, 'REJECT')}
                        >
                          Tolak
                        </Button>
                      </div>
                    </div>
                  )}

                  {item.status === 'APPROVED' && (
                    <p className="text-xs font-medium text-ok">{`Diluluskan: pelan aktif ${paidPlanDurationDays} hari`}</p>
                  )}
                  {item.status === 'REJECTED' && (
                    <p className="text-xs font-medium text-danger">{`Ditolak: ${item.reviewNote || DEFAULT_REJECT_NOTE}`}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="flex min-w-0 flex-col gap-3">
          <section aria-labelledby="notifikasi-tajuk" className="flex flex-col gap-2 rounded-lg border bg-accent p-3">
            <h2 id="notifikasi-tajuk" className="text-sm font-semibold text-primary">
              Notifikasi Telegram
            </h2>
            <p className="text-xs text-muted">Pratonton DM yang dihantar ke admin bila permohonan baharu masuk.</p>
            <pre className="whitespace-pre-wrap break-words rounded-md border bg-surface p-2 font-mono text-[11px] leading-relaxed text-text">
              {telegramPreview || 'Tiada permohonan buat masa ini.'}
            </pre>
          </section>

          <section aria-labelledby="peranti-tajuk" className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
            <h2 id="peranti-tajuk" className="text-sm font-semibold">
              Peranti sama, ramai akaun
            </h2>
            <p className="text-xs text-muted">
              {`Had ${maxAkaun} akaun per peranti. Flag untuk semakan manual sahaja (tiada blok automatik).`}
            </p>
            {deviceFlags.length === 0 ? (
              <p className="text-xs text-muted">Tiada peranti dengan lebih 1 akaun.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {deviceFlags.map((f) => {
                  const shown = f.accounts.slice(0, 3)
                  const lagi = f.accounts.length - shown.length
                  return (
                    <li key={f.key} className="flex flex-col gap-1 rounded-md bg-bg p-2 text-xs">
                      <p className={cn('font-semibold', f.overLimit && 'text-danger')}>
                        {`Peranti ${shortKey(f.key)} · ${f.jumlahAkaun} akaun · ${formatWaktuMY(f.terakhir)}`}
                      </p>
                      <ul className="flex flex-col gap-0.5 text-muted">
                        {shown.map((a) => (
                          <li key={a.id}>{`• ${a.label} · ${a.plan}`}</li>
                        ))}
                        {lagi > 0 && <li>{`• +${lagi} akaun lagi`}</li>}
                      </ul>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="ip-tajuk" className="flex flex-col gap-2 rounded-lg border bg-surface p-3">
            <h2 id="ip-tajuk" className="text-sm font-semibold">
              IP sama, ramai akaun
            </h2>
            <p className="text-xs text-muted">
              IP sekolah/kongsi lazimnya dikongsi ramai. Semak secara manual sahaja.
            </p>
            {ipFlags.length === 0 ? (
              <p className="text-xs text-muted">Tiada IP dengan lebih 1 akaun.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {ipFlags.map((f) => {
                  const shown = f.accounts.slice(0, 3)
                  const lagi = f.accounts.length - shown.length
                  return (
                    <li key={f.ip} className="flex flex-col gap-1 rounded-md bg-bg p-2 text-xs">
                      <p className="font-semibold">
                        {`IP ${f.ip} · ${f.jumlahAkaun} akaun · ${formatWaktuMY(f.terakhir)}`}
                      </p>
                      <ul className="flex flex-col gap-0.5 text-muted">
                        {shown.map((a) => (
                          <li key={a.id}>{`• ${a.label} · ${a.plan}`}</li>
                        ))}
                        {lagi > 0 && <li>{`• +${lagi} akaun lagi`}</li>}
                      </ul>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  )
}
