'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, LogOut, Smartphone, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LockNote, SectionHeading } from '@/components/shared'
import { fingerprintHeaders } from '@/lib/fingerprint'
import { cn } from '@/lib/utils'
import { formatWaktuMY } from '@/lib/format'
import { signInWithGoogle, signOutAction } from '@/app/akaun/actions'

export type AccountClientProps = {
  authenticated: boolean
  googleConfigured: boolean
  localTest?: boolean
  callbackUrl?: string
  telegramLinks: Record<'PRO' | 'MAX', string | null>
  transactionPlaces: readonly string[]
  paidPlanDurationDays: number
  whatsappUrl: string | null
  whatsappMaklumBalasUrl: string | null
  user: {
    id: string
    name: string | null
    email: string | null
    role: string
  } | null
  quota: {
    plan: 'PERCUMA' | 'PRO' | 'MAX'
    policy: {
      nama: string
      hargaLabel: string
      windowLabel: string
      allowSaveSet: boolean
    }
    pantasUsed: number
    pantasLimit: number
    setUsed: number
    setLimit: number
    pdfUsed: number
    pdfLimit: number | null
    unlimited?: boolean
  }
  devices: Array<{
    id: string
    userAgent: string | null
    lastIp: string | null
    lastSeenAt: string
  }>
  maxDevices: number
  savedSets: Array<{
    id: string
    generatedSetId: string
    nama: string
    jumlahMarkah: number
    createdAt: string
  }>
  payments: Array<{
    id: string
    plan: 'PERCUMA' | 'PRO' | 'MAX'
    transactionRef: string
    tempat?: string | null
    status: 'PENDING' | 'APPROVED' | 'REJECTED'
    reviewNote?: string | null
    createdAt: string
  }>
  plans: Array<{
    id: 'PERCUMA' | 'PRO' | 'MAX'
    nama: string
    harga: string
    ciri: string[]
  }>
}

export function AkaunClient({
  authenticated,
  googleConfigured,
  localTest = false,
  callbackUrl = '/akaun',
  telegramLinks,
  transactionPlaces,
  paidPlanDurationDays,
  whatsappUrl,
  whatsappMaklumBalasUrl,
  user,
  quota: initialQuota,
  devices: initialDevices,
  maxDevices,
  savedSets: initialSavedSets,
  payments: initialPayments,
  plans,
}: AccountClientProps) {
  const [quota, setQuota] = useState(initialQuota)
  const [selectedPlan, setSelectedPlan] = useState<'PRO' | 'MAX'>('MAX')
  const [transactionRef, setTransactionRef] = useState('')
  const [tempat, setTempat] = useState('')
  const [payBusy, setPayBusy] = useState(false)
  const [payMsg, setPayMsg] = useState<string | null>(null)
  const [payErr, setPayErr] = useState<string | null>(null)
  const [payments, setPayments] = useState(initialPayments)
  const [devices, setDevices] = useState(initialDevices)
  const [deviceErr, setDeviceErr] = useState<string | null>(null)
  const [savedSets, setSavedSets] = useState(initialSavedSets)
  const [savedSetErr, setSavedSetErr] = useState<string | null>(null)

  useEffect(() => {
    if (!authenticated) return
    let batal = false
    fingerprintHeaders()
      .then((headers) => fetch('/api/account', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!batal && data?.quota) setQuota(data.quota)
      })
      .catch(() => {})
    return () => {
      batal = true
    }
  }, [authenticated])

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!authenticated) {
      setPayErr('Sila log masuk dengan Google dahulu sebelum menghantar ID transaksi.')
      return
    }
    setPayBusy(true)
    setPayMsg(null)
    setPayErr(null)
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: selectedPlan,
          transactionRef: transactionRef.trim(),
          tempat,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setPayErr(data?.error || 'Gagal menghantar rekod bayaran.')
        return
      }
      if (!data?.payment) {
        setPayErr('Gagal menghantar rekod bayaran.')
        return
      }
      setPayments([
        {
          id: data.payment.id,
          plan: data.payment.plan,
          transactionRef: data.payment.transactionRef,
          tempat: data.payment.tempat ?? tempat,
          status: data.payment.status,
          reviewNote: null,
          createdAt: data.payment.createdAt,
        },
        ...payments,
      ])
      setTransactionRef('')
      setTempat('')
      setPayMsg('ID transaksi dihantar. Pentadbir akan mengaktifkan pelan selepas semakan.')
    } catch {
      setPayErr('Ralat rangkaian semasa menghantar borang.')
    } finally {
      setPayBusy(false)
    }
  }

  async function handleDeleteDevice(id: string) {
    setDeviceErr(null)
    const res = await fetch(`/api/devices?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) {
      setDevices(devices.filter((d) => d.id !== id))
      return
    }
    const data = await res.json().catch(() => null)
    setDeviceErr(data?.error || 'Gagal membuang peranti. Cuba lagi.')
  }

  async function handleDeleteSavedSet(id: string) {
    setSavedSetErr(null)
    try {
      const res = await fetch(`/api/saved-sets/${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setSavedSetErr(data?.error || 'Gagal memadam set. Cuba lagi.')
        return
      }
      setSavedSets(savedSets.filter((s) => s.id !== id))
    } catch {
      setSavedSetErr('Ralat rangkaian semasa memadam set.')
    }
  }

  return (
    <div className="flex flex-col gap-4 md:mx-auto md:w-full md:max-w-2xl">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border bg-surface px-3 text-sm font-semibold text-primary transition-[color,background-color,border-color,transform] duration-150 hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-safe:active:scale-[0.98] motion-reduce:transition-none"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Laman utama
            </Link>
            <h1 className="text-xl font-semibold">{`Pelan: ${quota.policy.nama}`}</h1>
          </div>
          {user?.role === 'ADMIN' && (
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center rounded-md px-2 text-xs font-semibold text-primary underline"
            >
              Panel Admin
            </Link>
          )}
        </div>
        {authenticated && user ? (
          <p className="text-xs text-muted">{`${user.name || user.email} · ${user.email}`}</p>
        ) : (
          <p className="text-xs text-muted">Belum log masuk. Log masuk untuk mula menjana set dan PDF.</p>
        )}
        <p className="text-sm text-muted tabular-nums">
          {quota.unlimited
            ? 'Tanpa had kuota'
            : `Pantas ${quota.pantasUsed}/${quota.pantasLimit} · Set ${quota.setUsed}/${quota.setLimit} · PDF ${quota.pdfLimit === null ? 'tanpa had' : `${quota.pdfUsed}/${quota.pdfLimit}`} (${quota.policy.windowLabel})`}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {localTest ? (
          <div className="rounded-lg border border-dashed bg-surface p-3 text-xs text-muted">
            Mod ujian tempatan aktif (localhost sahaja). Pengguna ujian tempatan digunakan; log masuk Google tidak
            diperlukan dan kuota dikecualikan.
          </div>
        ) : authenticated ? (
          <form action={signOutAction}>
            <Button type="submit" variant="outline" className="w-full">
              <LogOut className="size-4" aria-hidden="true" />
              Log keluar
            </Button>
          </form>
        ) : googleConfigured ? (
          <form action={signInWithGoogle} className="w-full">
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <Button type="submit" variant="outline" className="w-full">
              <GoogleMark />
              Masuk dengan Google
            </Button>
          </form>
        ) : (
          <div className="rounded-lg border border-dashed bg-surface p-3 text-xs text-muted">
            Log masuk Google belum dikonfigurasi pada pelayan ini (`AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` kosong).
          </div>
        )}
      </div>

      <section aria-labelledby="penggunaan" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <SectionHeading>
          <span id="penggunaan">Penggunaan</span>
        </SectionHeading>
        {quota.unlimited ? (
          <p className="text-sm text-muted">
            Kuota tidak dikuatkuasakan untuk akaun ini. Pelan MAX membuka semua ciri.
          </p>
        ) : (
          <>
            <Meter label="Soalan Pantas" guna={quota.pantasUsed} had={quota.pantasLimit} />
            <Meter label="Set dijana" guna={quota.setUsed} had={quota.setLimit} />
            {quota.pdfLimit === null ? (
              <div className="flex items-center justify-between text-sm">
                <span>PDF dijana</span>
                <span className="font-semibold">Tanpa had</span>
              </div>
            ) : (
              <Meter
                label="PDF dijana"
                guna={quota.pdfUsed}
                had={quota.pdfLimit}
                nota={quota.policy.windowLabel}
              />
            )}
          </>
        )}
      </section>

      <section aria-labelledby="pelan" className="flex flex-col gap-3">
        <SectionHeading>
          <span id="pelan">Pelan</span>
        </SectionHeading>
        <ul className="grid auto-rows-fr gap-2 md:grid-cols-3">
          {plans.map((p) => {
            const semasa = p.id === quota.plan
            return (
              <li
                key={p.id}
                className={cn('flex flex-col gap-2 rounded-lg border bg-surface p-3', semasa && 'border-primary')}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{p.nama}</span>
                  {semasa ? (
                    <span className="text-xs font-semibold text-primary">Pelan semasa</span>
                  ) : (
                    <span className="text-xs text-muted">{p.harga}</span>
                  )}
                </div>
                <ul className="flex flex-col gap-1">
                  {p.ciri.map((c) => (
                    <li key={c} className="flex items-center gap-2 text-sm">
                      <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      {c}
                    </li>
                  ))}
                </ul>
                {!semasa && p.id !== 'PERCUMA' && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSelectedPlan(p.id as 'PRO' | 'MAX')
                      document.getElementById('langgan')?.scrollIntoView({ behavior: 'smooth' })
                    }}
                    className="w-full"
                  >
                    {`Pilih ${p.nama}`}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <section aria-labelledby="set-saya" className="flex flex-col gap-3">
        <SectionHeading aside={!quota.policy.allowSaveSet ? <LockNote>MAX sahaja</LockNote> : undefined}>
          <span id="set-saya">Set saya</span>
        </SectionHeading>
        {savedSetErr && (
          <p role="alert" className="text-xs text-danger">
            {savedSetErr}
          </p>
        )}
        {savedSets.length === 0 ? (
          <p className="rounded-lg border border-dashed bg-surface p-3 text-xs text-muted">
            {quota.policy.allowSaveSet
              ? 'Belum ada set disimpan.'
              : 'Naik taraf ke pelan MAX untuk menyimpan dan membuka semula set latihan.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {savedSets.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-lg border bg-surface p-3">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{s.nama}</span>
                  <span className="text-xs text-muted tabular-nums">
                    {`${new Date(s.createdAt).toLocaleDateString('ms-MY')} · ${s.jumlahMarkah} markah`}
                  </span>
                </div>
                <Link
                  href={`/matematik/set/hasil?id=${encodeURIComponent(s.generatedSetId)}`}
                  className="inline-flex min-h-11 items-center rounded-md border px-3 text-xs font-semibold hover:border-primary"
                >
                  Buka
                </Link>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={`Padam ${s.nama}`}
                  onClick={() => handleDeleteSavedSet(s.id)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {authenticated && (
        <section aria-labelledby="peranti" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
          <SectionHeading aside={<span className="text-xs text-muted tabular-nums">{`${devices.length}/${maxDevices}`}</span>}>
            <span id="peranti">Peranti aktif</span>
          </SectionHeading>
          {deviceErr && (
            <p role="alert" className="text-xs text-danger">
              {deviceErr}
            </p>
          )}
          {devices.length === 0 ? (
            <p className="text-xs text-muted">Tiada rekod peranti lagi. Rekod dijana apabila anda mencipta set.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 rounded-md border p-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <Smartphone className="size-4 shrink-0 text-muted" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{d.userAgent || 'Pelayar Web'}</p>
                      <p className="text-muted">
                        {`Aktif: ${new Date(d.lastSeenAt).toLocaleDateString('ms-MY')}${d.lastIp ? ` · IP ${d.lastIp}` : ''}`}
                      </p>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => handleDeleteDevice(d.id)}>
                    Buang
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section
        id="langgan"
        aria-labelledby="langgan-tajuk"
        className="flex flex-col gap-4 rounded-lg border bg-surface p-3"
      >
        <div className="flex flex-col gap-1">
          <h2 id="langgan-tajuk" className="text-base font-semibold">
            Langgan
          </h2>
          <p className="text-xs leading-relaxed text-muted">Naik taraf pelan untuk lebih banyak kuota.</p>
        </div>

        <StepRow num={1} tajuk="Pilih pelan">
          <div className="grid grid-cols-2 gap-2">
            {plans
              .filter((p) => p.id !== 'PERCUMA')
              .map((p) => {
                const tier = p.id as 'PRO' | 'MAX'
                const active = selectedPlan === tier
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedPlan(tier)}
                    className={cn(
                      'flex min-h-16 flex-col items-start gap-0.5 rounded-md border p-2.5 text-left transition-colors',
                      active ? 'border-primary bg-accent' : 'border-border bg-surface hover:border-primary',
                    )}
                  >
                    <span className={cn('text-sm font-semibold', active ? 'text-primary' : 'text-text')}>
                      {p.nama}
                    </span>
                    <span className="text-xs text-muted">{`${p.harga} / ${paidPlanDurationDays} hari`}</span>
                    <span className="mt-1 whitespace-pre-line text-[11px] leading-snug text-muted">
                      {p.ciri.join('\n')}
                    </span>
                  </button>
                )
              })}
          </div>
        </StepRow>

        <StepRow num={2} tajuk="Buka Telegram & terima QR">
          {!authenticated ? (
            <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted">
              Log masuk dengan Google dahulu untuk buka Telegram dan terima QR.
            </p>
          ) : telegramLinks[selectedPlan] ? (
            <a
              href={telegramLinks[selectedPlan]!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center justify-center rounded-md bg-primary px-3 text-sm font-semibold text-white"
            >
              Buka Telegram
            </a>
          ) : (
            <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted">
              Bot Telegram belum dikonfigurasi pada pelayan ini.
            </p>
          )}
        </StepRow>

        <StepRow num={3} tajuk="Bayar dengan DuitNow / TNG">
          <p className="text-xs leading-relaxed text-muted">
            Imbas QR dalam Telegram dan bayar mengikut harga pelan. Simpan ID transaksi daripada resit.
          </p>
        </StepRow>

        <StepRow num={4} tajuk="Hantar ID transaksi">
          <form onSubmit={handlePaymentSubmit} className="flex flex-col gap-3">
            <fieldset disabled={!authenticated} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="id-transaksi" className="text-xs font-semibold">
                ID transaksi
              </label>
              <input
                id="id-transaksi"
                name="id-transaksi"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                inputMode="text"
                autoComplete="off"
                required
                minLength={4}
                maxLength={80}
                placeholder="cth 2612131045XXXX"
                className="min-h-11 rounded-md border bg-surface px-3 text-sm placeholder:text-muted focus-visible:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="tempat-transaksi" className="text-xs font-semibold">
                Tempat transaksi
              </label>
              <select
                id="tempat-transaksi"
                name="tempat-transaksi"
                value={tempat}
                onChange={(e) => setTempat(e.target.value)}
                required
                className="min-h-11 rounded-md border bg-surface px-3 text-sm focus-visible:border-primary"
              >
                <option value="" disabled>
                  Pilih tempat transaksi
                </option>
                {transactionPlaces.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <Button type="submit" disabled={payBusy || !authenticated} className="w-full">
              {payBusy ? 'Menghantar...' : 'Hantar ID Transaksi'}
            </Button>
            {payMsg && (
              <p role="status" className="text-xs font-medium text-ok">
                {payMsg}
              </p>
            )}
            {payErr && (
              <p role="alert" className="text-xs font-medium text-danger">
                {payErr}
              </p>
            )}
            </fieldset>
          </form>
        </StepRow>

        <StepRow num={5} tajuk="Tunggu pengesahan">
          <p className="text-xs leading-relaxed text-muted">Pelan aktif selepas admin sahkan pembayaran.</p>
          {payments[0] && (
            <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
              <span className="truncate font-mono">{`${payments[0].plan} · ${payments[0].transactionRef}`}</span>
              <StatusPill status={payments[0].status} />
            </div>
          )}
        </StepRow>

        {payments.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="text-xs font-semibold text-muted">Sejarah penghantaran bayaran</p>
            <ul className="flex flex-col gap-1 text-xs">
              {payments.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-2 rounded border px-2 py-1.5">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate font-mono">{`${p.plan} · ${p.transactionRef}`}</span>
                    <span className="text-muted">{`${p.tempat || '-'} · ${formatWaktuMY(p.createdAt)}`}</span>
                    {p.reviewNote && <span className="text-danger">{p.reviewNote}</span>}
                  </div>
                  <StatusPill status={p.status} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section
        aria-labelledby="sumbangan-tajuk"
        className="flex flex-col gap-2 rounded-lg border bg-surface p-3"
      >
        <h2 id="sumbangan-tajuk" className="text-base font-semibold">
          Sumbangan
        </h2>
        <p className="text-xs leading-relaxed text-muted">
          Ingin menyokong pembangunan SmartBank Study? Sumbangan anda membantu penambahbaikan laman.
        </p>
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-center rounded-md bg-whatsapp px-3 text-sm font-semibold text-white"
          >
            Hubungi WhatsApp
          </a>
        )}
      </section>

      <section
        id="maklum-balas"
        aria-labelledby="maklum-balas-tajuk"
        className="flex flex-col gap-2 rounded-lg border bg-surface p-3"
      >
        <h2 id="maklum-balas-tajuk" className="text-base font-semibold">
          Maklum balas
        </h2>
        <p className="text-xs leading-relaxed text-muted">
          Ada cadangan penambahbaikan atau terjumpa pepijat? Maklumkan kepada kami melalui WhatsApp.
        </p>
        {whatsappMaklumBalasUrl && (
          <a
            href={whatsappMaklumBalasUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center justify-center rounded-md bg-whatsapp px-3 text-sm font-semibold text-white"
          >
            Maklum balas melalui WhatsApp
          </a>
        )}
      </section>
    </div>
  )
}

function StepRow({ num, tajuk, children }: { num: number; tajuk: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white"
        >
          {num}
        </span>
        <h3 className="text-sm font-semibold">{tajuk}</h3>
      </div>
      <div className="flex flex-col gap-2 pl-8">{children}</div>
    </div>
  )
}

const STATUS_LABEL: Record<'PENDING' | 'APPROVED' | 'REJECTED', string> = {
  PENDING: 'Menunggu',
  APPROVED: 'Diluluskan',
  REJECTED: 'Ditolak',
}

function StatusPill({ status }: { status: 'PENDING' | 'APPROVED' | 'REJECTED' }) {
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
      {STATUS_LABEL[status]}
    </span>
  )
}

function Meter({ label, guna, had, nota }: { label: string; guna: number; had: number; nota?: string }) {
  const pct = had > 0 ? Math.min(100, (guna / had) * 100) : 0
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">
          {guna}/{had}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={had}
        aria-valuenow={guna}
        className="h-2 overflow-hidden rounded-sm bg-border/70"
      >
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      {nota && <span className="text-xs text-muted">{nota}</span>}
    </div>
  )
}

function GoogleMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-5 items-center justify-center rounded-sm border text-xs font-semibold"
    >
      G
    </span>
  )
}
