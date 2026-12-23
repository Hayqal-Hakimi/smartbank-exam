'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, LogOut, Smartphone, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LockNote, SectionHeading } from '@/components/shared'
import { cn } from '@/lib/utils'
import { signInWithGoogle, signOutAction } from '@/app/akaun/actions'

export type AccountClientProps = {
  authenticated: boolean
  googleConfigured: boolean
  localTest?: boolean
  paymentQrPath: string
  paymentRecipient: string
  paymentHint: string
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
    status: 'PENDING' | 'APPROVED' | 'REJECTED'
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
  paymentQrPath,
  paymentRecipient,
  paymentHint,
  user,
  quota,
  devices: initialDevices,
  maxDevices,
  savedSets: initialSavedSets,
  payments: initialPayments,
  plans,
}: AccountClientProps) {
  const [selectedPlan, setSelectedPlan] = useState<'PRO' | 'MAX'>('MAX')
  const [transactionRef, setTransactionRef] = useState('')
  const [nota, setNota] = useState('')
  const [payBusy, setPayBusy] = useState(false)
  const [payMsg, setPayMsg] = useState<string | null>(null)
  const [payErr, setPayErr] = useState<string | null>(null)
  const [payments, setPayments] = useState(initialPayments)
  const [devices, setDevices] = useState(initialDevices)
  const [savedSets, setSavedSets] = useState(initialSavedSets)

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
          nota: nota.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setPayErr(data.error || 'Gagal menghantar rekod bayaran.')
        return
      }
      setPayments([
        {
          id: data.payment.id,
          plan: data.payment.plan,
          transactionRef: data.payment.transactionRef,
          status: data.payment.status,
          createdAt: data.payment.createdAt,
        },
        ...payments,
      ])
      setTransactionRef('')
      setNota('')
      setPayMsg('ID transaksi dihantar. Pentadbir akan mengaktifkan pelan selepas semakan.')
    } catch {
      setPayErr('Ralat rangkaian semasa menghantar borang.')
    } finally {
      setPayBusy(false)
    }
  }

  async function handleDeleteDevice(id: string) {
    const res = await fetch(`/api/devices?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) {
      setDevices(devices.filter((d) => d.id !== id))
    }
  }

  async function handleDeleteSavedSet(id: string) {
    const res = await fetch(`/api/saved-sets/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) {
      setSavedSets(savedSets.filter((s) => s.id !== id))
    }
  }

  return (
    <div className="flex flex-col gap-4 md:mx-auto md:w-full md:max-w-2xl">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">{`Pelan: ${quota.policy.nama}`}</h1>
          {user?.role === 'ADMIN' && (
            <Link href="/admin" className="text-xs font-semibold text-primary underline">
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
            ? 'Mod ujian tempatan — jana tanpa had'
            : `Pantas ${quota.pantasUsed}/${quota.pantasLimit} · Set ${quota.setUsed}/${quota.setLimit} · PDF ${quota.pdfLimit === null ? 'tanpa had' : `${quota.pdfUsed}/${quota.pdfLimit}`} (${quota.policy.windowLabel})`}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {localTest ? (
          <div className="rounded-lg border border-dashed bg-surface p-3 text-xs text-muted">
            Mod ujian tempatan aktif (localhost sahaja) — pengguna ujian tempatan digunakan, log masuk Google
            tidak diperlukan dan kuota dikecualikan.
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
            Kuota tidak dikuatkuasakan dalam mod ujian tempatan. Pelan MAX membuka semua ciri untuk ujian.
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
        <ul className="grid auto-rows-fr gap-2">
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
                  href={`/set/hasil?id=${encodeURIComponent(s.generatedSetId)}`}
                  className="inline-flex min-h-9 items-center rounded-md border px-3 text-xs font-semibold hover:border-primary"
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

      <section id="langgan" aria-labelledby="langgan-tajuk" className="flex flex-col gap-3 rounded-lg border bg-surface p-3">
        <SectionHeading>
          <span id="langgan-tajuk">Langgan (Bayaran Manual)</span>
        </SectionHeading>
        <p className="text-sm leading-relaxed text-muted">{paymentHint}</p>
        <p className="text-xs font-semibold text-center">{paymentRecipient}</p>
        <img
          src={paymentQrPath}
          alt="Kod QR bayaran DuitNow / TNG"
          className="aspect-square w-44 self-center rounded-md border bg-surface p-2"
        />
        <form onSubmit={handlePaymentSubmit} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {plans.filter((p) => p.id !== 'PERCUMA').map((p) => {
              const tier = p.id as 'PRO' | 'MAX'
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlan(tier)}
                  className={cn(
                    'min-h-11 rounded-md border px-3 text-sm font-semibold transition-colors',
                    selectedPlan === tier
                      ? 'border-primary bg-accent text-primary'
                      : 'border-border bg-surface text-text hover:border-primary',
                  )}
                >
                  {`${p.nama} (${p.harga})`}
                </button>
              )
            })}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="id-transaksi" className="text-sm font-semibold">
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
              placeholder="cth 2612131045XXXX"
              className="min-h-11 rounded-md border bg-surface px-3 text-sm placeholder:text-muted focus-visible:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="nota-bayaran" className="text-xs font-semibold text-muted">
              Nota tambahan (pilihan)
            </label>
            <input
              id="nota-bayaran"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Masa bayaran / nama akaun TNG"
              className="min-h-10 rounded-md border bg-surface px-3 text-sm placeholder:text-muted"
            />
          </div>

          <Button type="submit" disabled={payBusy || !authenticated} className="w-full">
            {payBusy ? 'Menghantar...' : `Hantar ID Transaksi (${selectedPlan})`}
          </Button>
          {payMsg && <p className="text-xs font-medium text-ok">{payMsg}</p>}
          {payErr && <p className="text-xs font-medium text-warn">{payErr}</p>}
        </form>

        {payments.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="text-xs font-semibold text-muted">Sejarah penghantaran bayaran</p>
            <ul className="flex flex-col gap-1 text-xs">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1.5">
                  <span className="truncate font-mono">{`${p.plan} · ${p.transactionRef}`}</span>
                  <span
                    className={cn(
                      'font-semibold',
                      p.status === 'APPROVED' ? 'text-ok' : p.status === 'REJECTED' ? 'text-warn' : 'text-muted',
                    )}
                  >
                    {p.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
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
        className="h-2 overflow-hidden rounded-sm bg-surface-2"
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
