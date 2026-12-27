'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { MorphLink } from '@/components/morph-link'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  KUKI_PENGENALAN,
  NILAI_KUKI_PENGENALAN,
  SUBJEK,
  normalisasiSubjek,
  sudahLihatPengenalan,
  subjekById,
  susunanSenarai,
  type SubjekId,
} from '@/lib/subjek'
import { cn } from '@/lib/utils'

const DURASI_KELUAR = 240
const JEDA_MASUK = 130
const DURASI_MASUK = 330
const DURASI_SENARAI = 420
const EASING_KAD = 'cubic-bezier(0.22, 1, 0.36, 1)'
const EASING_SENARAI = 'cubic-bezier(0.22, 1, 0.36, 1)'

function kotakMorf(dari: DOMRect): HTMLDivElement {
  const kotak = document.createElement('div')
  kotak.setAttribute('aria-hidden', 'true')
  kotak.inert = true
  Object.assign(kotak.style, {
    position: 'fixed',
    left: `${dari.left}px`,
    top: `${dari.top}px`,
    width: `${dari.width}px`,
    height: `${dari.height}px`,
    boxSizing: 'border-box',
    overflow: 'hidden',
    background: 'var(--surface)',
    border: '1px solid var(--border)',
    borderRadius: '12px',
    pointerEvents: 'none',
    zIndex: '60',
  })
  return kotak
}

function klonKad(kad: HTMLElement, rect: DOMRect): HTMLElement {
  const klon = kad.cloneNode(true) as HTMLElement
  klon.classList.remove('vt-matematik-kad')
  Object.assign(klon.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${rect.width - 2}px`,
    height: `${rect.height - 2}px`,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    margin: '0',
    pointerEvents: 'none',
  })
  return klon
}

function klonBaris(baris: HTMLElement, rect: DOMRect): HTMLElement {
  const klon = baris.cloneNode(true) as HTMLElement
  Object.assign(klon.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    width: `${rect.width - 2}px`,
    height: `${rect.height}px`,
    borderBottomColor: 'transparent',
    backgroundColor: 'transparent',
    pointerEvents: 'none',
  })
  return klon
}

function KotakPengenalan() {
  return (
    <>
      <div
        aria-hidden="true"
        className="absolute left-[380px] top-6 hidden h-36 w-px bg-border lg:block"
      />
      <div className="flex h-full flex-col pt-3 pl-9 pr-7 lg:block lg:pt-[22px] lg:pl-16 lg:pr-6">
        <div className="order-1 flex h-6 items-center justify-between lg:w-[292px] lg:items-start">
          <p className="text-[11px] font-bold leading-[1.4] tracking-[0.06em] text-primary lg:mt-0.5">
            SELAMAT DATANG
          </p>
          <span className="inline-flex h-6 w-[100px] items-center justify-center rounded-md bg-accent text-[11px] font-bold leading-[1.2] tracking-[0.04em] text-primary lg:w-24">
            VERSI BETA
          </span>
        </div>

        <p className="order-2 mt-[3px] text-[22px] font-bold leading-[1.18] lg:mt-1 lg:text-[26px]">
          SmartBank Study
        </p>
        <p className="order-3 mt-1 text-xs leading-[1.45] text-muted lg:mt-1.5 lg:w-[292px] lg:text-[13px]">
          Bank soalan Peperiksaan sebenar untuk praktik ikut subjek dan bab. Mulakan dengan
          Matematik; subjek lain akan ditambah berperingkat.
        </p>

        <div aria-hidden="true" className="order-4 mt-0.5 h-px w-full bg-border lg:hidden" />

        <p className="order-7 mt-[7px] flex h-10 w-full items-center justify-center rounded-md border border-primary bg-accent px-3 text-center text-xs font-bold leading-[1.4] text-primary lg:mt-3.5 lg:w-[292px] lg:text-[13px]">
          Sila pilih bab yang di listkan
        </p>

        <div className="order-5 mt-[5px] grid grid-cols-2 gap-x-2 lg:absolute lg:left-[404px] lg:top-6 lg:mt-0 lg:block lg:w-[152px]">
          <p className="hidden text-[11px] font-bold leading-[1.4] tracking-[0.06em] text-primary lg:block">
            CARA PRAKTIK
          </p>
          <div className="lg:mt-1.5">
            <p className="text-[13px] font-semibold leading-[1.25] lg:text-[15px] lg:leading-[1.3]">
              Soalan Pantas
            </p>
            <p className="mt-0.5 text-[11.5px] leading-[1.4] text-muted lg:text-xs lg:leading-[1.45]">
              Satu soalan sepintas lalu, jawapan serta-merta.
            </p>
          </div>
          <div className="lg:mt-2.5">
            <p className="text-[13px] font-semibold leading-[1.25] lg:text-[15px] lg:leading-[1.3]">
              Set Soalan
            </p>
            <p className="mt-0.5 text-[11.5px] leading-[1.4] text-muted lg:text-xs lg:leading-[1.45]">
              Ikut bab atau kertas tahun lepas, masa sebenar.
            </p>
          </div>
        </div>

        <div className="order-6 mt-[5px] rounded-md bg-warn-bg px-2.5 py-2 text-warn lg:mt-4 lg:px-[14px] lg:pt-[11px] lg:pb-[10px]">
          <p className="text-[11px] font-bold leading-[1.4] tracking-[0.06em]">NOTA PEMBANGUNAN</p>
          <p className="mt-[3px] text-[11px] leading-[1.4] lg:text-xs lg:leading-[1.45]">
            SmartBank Study masih dalam fasa pembangunan. Jika terjumpa kerosakan pada soalan atau
            laman web? Maklumkan kepada kami melalui WhatsApp di halaman Akaun.
          </p>
        </div>
      </div>
    </>
  )
}

type Props = {
  jumlahSoalan: number
  bilanganBab: number
}

export function PilihSubjek({ jumlahSoalan, bilanganBab }: Props) {
  const [aktif, setAktif] = useState<SubjekId>(() => normalisasiSubjek(undefined))
  const [intro, setIntro] = useState(false)
  const [umum, setUmum] = useState('')
  const heroRef = useRef<HTMLElement>(null)
  const senaraiRef = useRef<HTMLElement>(null)
  const barisRef = useRef(new Map<SubjekId, HTMLLIElement>())
  const bersihkanRef = useRef<(() => void) | null>(null)

  const hero = subjekById(aktif)
  const senarai = intro ? SUBJEK : susunanSenarai(aktif)
  const labelSenarai = intro ? 'SENARAI SUBJEK' : 'SUBJEK LAIN'

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('subjek') ?? undefined
    setAktif(normalisasiSubjek(param))
    const cookie = document.cookie
      .split('; ')
      .find((c) => c.startsWith(`${KUKI_PENGENALAN}=`))
      ?.split('=')[1]
    setIntro(!param && !sudahLihatPengenalan(cookie))
  }, [])

  useEffect(() => {
    function padaPopstate() {
      const param = new URLSearchParams(window.location.search).get('subjek') ?? undefined
      setAktif(normalisasiSubjek(param))
    }
    window.addEventListener('popstate', padaPopstate)
    return () => window.removeEventListener('popstate', padaPopstate)
  }, [])

  useEffect(() => () => bersihkanRef.current?.(), [])

  function tulisUrl(id: SubjekId) {
    const url = new URL(window.location.href)
    if (id === 'matematik') url.searchParams.delete('subjek')
    else url.searchParams.set('subjek', id)
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`,
    )
  }

  function tandakanPengenalanSelesai() {
    const selamat = window.location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${KUKI_PENGENALAN}=${NILAI_KUKI_PENGENALAN}; Path=/; SameSite=Lax${selamat}`
  }

  function pilih(baru: SubjekId, pindahFokus: boolean) {
    const dariPengenalan = intro
    if (!dariPengenalan && baru === aktif) return
    const lama = aktif
    const heroLama = heroRef.current
    const barisDiklik = barisRef.current.get(baru)
    const tujuan = subjekById(baru)

    const ganti = () => {
      flushSync(() => {
        if (dariPengenalan) {
          setIntro(false)
          tandakanPengenalanSelesai()
        }
        setAktif(baru)
      })
      tulisUrl(baru)
      setUmum(`${tujuan.nama} dipilih`)
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!heroLama || !barisDiklik || reduced) {
      ganti()
      if (pindahFokus) heroRef.current?.focus({ preventScroll: true })
      return
    }

    bersihkanRef.current?.()

    if (dariPengenalan) {
      const rectHeroLama = heroLama.getBoundingClientRect()
      const klonHeroLama = heroLama.cloneNode(true) as HTMLElement
      const rectSenaraiLama = senaraiRef.current?.getBoundingClientRect()
      const rectBarisLama = new Map<SubjekId, DOMRect>()
      for (const [id, el] of barisRef.current) rectBarisLama.set(id, el.getBoundingClientRect())

      ganti()

      const heroBaru = heroRef.current
      if (!heroBaru) {
        if (pindahFokus) heroRef.current?.focus({ preventScroll: true })
        return
      }
      const rectHeroBaru = heroBaru.getBoundingClientRect()
      const klonHeroBaru = heroBaru.cloneNode(true) as HTMLElement
      heroBaru.style.opacity = '0'
      if (pindahFokus) heroBaru.focus({ preventScroll: true })

      const senaraiBaru = senaraiRef.current
      const rectSenaraiBaru = senaraiBaru?.getBoundingClientRect()
      const gerakBaris: Array<{ el: HTMLElement; dy: number }> = []
      if (senaraiBaru && rectSenaraiLama && rectSenaraiBaru) {
        for (const [id, el] of barisRef.current) {
          const lamaRect = rectBarisLama.get(id)
          if (!lamaRect) continue
          const baruRect = el.getBoundingClientRect()
          const dy = lamaRect.top - rectSenaraiLama.top - (baruRect.top - rectSenaraiBaru.top)
          if (dy !== 0) gerakBaris.push({ el, dy })
        }
      }

      const kotak = kotakMorf(rectHeroLama)
      const isiLama = klonKad(klonHeroLama, rectHeroLama)
      const isiBaru = klonKad(klonHeroBaru, rectHeroBaru)
      isiBaru.style.opacity = '0'
      kotak.append(isiLama, isiBaru)
      document.body.append(kotak)

      const animasi: Animation[] = [
        kotak.animate(
          [
            {
              left: `${rectHeroLama.left}px`,
              top: `${rectHeroLama.top}px`,
              width: `${rectHeroLama.width}px`,
              height: `${rectHeroLama.height}px`,
              borderRadius: '12px',
            },
            {
              left: `${rectHeroBaru.left}px`,
              top: `${rectHeroBaru.top}px`,
              width: `${rectHeroBaru.width}px`,
              height: `${rectHeroBaru.height}px`,
              borderRadius: '12px',
            },
          ],
          { duration: DURASI_MASUK, easing: EASING_KAD, fill: 'both' },
        ),
        isiLama.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: DURASI_MASUK * 0.4,
          easing: EASING_KAD,
          fill: 'both',
        }),
        isiBaru.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: DURASI_MASUK * 0.6,
          delay: DURASI_MASUK * 0.3,
          easing: EASING_KAD,
          fill: 'both',
        }),
      ]

      if (senaraiBaru && rectSenaraiLama && rectSenaraiBaru) {
        const dySenarai = rectSenaraiLama.top - rectSenaraiBaru.top
        if (dySenarai !== 0) {
          animasi.push(
            senaraiBaru.animate(
              [{ transform: `translateY(${dySenarai}px)` }, { transform: 'translateY(0)' }],
              { duration: DURASI_SENARAI, easing: EASING_SENARAI },
            ),
          )
        }
        for (const { el, dy } of gerakBaris) {
          animasi.push(
            el.animate(
              [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
              { duration: DURASI_SENARAI, easing: EASING_SENARAI },
            ),
          )
        }
      }

      let selesai = false
      const bersihkan = () => {
        if (selesai) return
        selesai = true
        for (const a of animasi) a.cancel()
        kotak.remove()
        heroBaru.style.opacity = ''
        if (bersihkanRef.current === bersihkan) bersihkanRef.current = null
      }
      bersihkanRef.current = bersihkan
      void Promise.allSettled(animasi.map((a) => a.finished)).then(bersihkan)
      return
    }

    const rectHeroLama = heroLama.getBoundingClientRect()
    const rectBarisDiklik = barisDiklik.getBoundingClientRect()
    const rectLama = new Map<SubjekId, DOMRect>()
    for (const [id, el] of barisRef.current) rectLama.set(id, el.getBoundingClientRect())
    const klonHeroLama = heroLama.cloneNode(true) as HTMLElement
    const klonBarisDiklik = barisDiklik.cloneNode(true) as HTMLElement

    ganti()

    const heroBaru = heroRef.current
    const barisLama = barisRef.current.get(lama)
    if (!heroBaru || !barisLama) {
      if (pindahFokus) heroRef.current?.focus({ preventScroll: true })
      return
    }

    const rectHeroBaru = heroBaru.getBoundingClientRect()
    const rectBarisLama = barisLama.getBoundingClientRect()
    const klonHeroBaru = heroBaru.cloneNode(true) as HTMLElement
    const klonBarisLama = barisLama.cloneNode(true) as HTMLElement

    heroBaru.style.opacity = '0'
    barisLama.style.opacity = '0'
    if (pindahFokus) heroBaru.focus({ preventScroll: true })

    // Masuk: baris yang diklik membesar menjadi kad hero.
    const kotakMasuk = kotakMorf(rectBarisDiklik)
    const isiBarisDiklik = klonBaris(klonBarisDiklik, rectBarisDiklik)
    const isiHeroBaru = klonKad(klonHeroBaru, rectHeroBaru)
    isiHeroBaru.style.opacity = '0'
    kotakMasuk.append(isiBarisDiklik, isiHeroBaru)

    // Keluar: kad hero lama mengecil menjadi baris baharu (Matematik di bawah Sains).
    const kotakKeluar = kotakMorf(rectHeroLama)
    const isiHeroLama = klonKad(klonHeroLama, rectHeroLama)
    const isiBarisLama = klonBaris(klonBarisLama, rectBarisLama)
    isiBarisLama.style.opacity = '0'
    kotakKeluar.append(isiHeroLama, isiBarisLama)

    document.body.append(kotakMasuk, kotakKeluar)

    const animasi: Animation[] = []

    animasi.push(
      kotakKeluar.animate(
        [
          {
            left: `${rectHeroLama.left}px`,
            top: `${rectHeroLama.top}px`,
            width: `${rectHeroLama.width}px`,
            height: `${rectHeroLama.height}px`,
            borderRadius: '12px',
          },
          {
            left: `${rectBarisLama.left}px`,
            top: `${rectBarisLama.top}px`,
            width: `${rectBarisLama.width}px`,
            height: `${rectBarisLama.height}px`,
            borderRadius: '8px',
          },
        ],
        { duration: DURASI_KELUAR, easing: EASING_KAD, fill: 'both' },
      ),
      isiHeroLama.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: DURASI_KELUAR * 0.5,
        easing: EASING_KAD,
        fill: 'forwards',
      }),
      isiBarisLama.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: DURASI_KELUAR * 0.6,
        delay: DURASI_KELUAR * 0.35,
        easing: EASING_KAD,
        fill: 'both',
      }),
      kotakMasuk.animate(
        [
          {
            left: `${rectBarisDiklik.left}px`,
            top: `${rectBarisDiklik.top}px`,
            width: `${rectBarisDiklik.width}px`,
            height: `${rectBarisDiklik.height}px`,
            borderRadius: '8px',
          },
          {
            left: `${rectHeroBaru.left}px`,
            top: `${rectHeroBaru.top}px`,
            width: `${rectHeroBaru.width}px`,
            height: `${rectHeroBaru.height}px`,
            borderRadius: '12px',
          },
        ],
        { duration: DURASI_MASUK, delay: JEDA_MASUK, easing: EASING_KAD, fill: 'both' },
      ),
      isiBarisDiklik.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: JEDA_MASUK + DURASI_MASUK * 0.2,
        easing: EASING_KAD,
        fill: 'both',
      }),
      isiHeroBaru.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: DURASI_MASUK * 0.6,
        delay: JEDA_MASUK + DURASI_MASUK * 0.2,
        easing: EASING_KAD,
        fill: 'both',
      }),
    )

    for (const [id, el] of barisRef.current) {
      if (id === baru || id === lama) continue
      const lamaRect = rectLama.get(id)
      if (!lamaRect) continue
      const baruRect = el.getBoundingClientRect()
      const dx = lamaRect.left - baruRect.left
      const dy = lamaRect.top - baruRect.top
      if (dx === 0 && dy === 0) continue
      animasi.push(
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
          { duration: DURASI_SENARAI, easing: EASING_SENARAI },
        ),
      )
    }

    let selesai = false
    const bersihkan = () => {
      if (selesai) return
      selesai = true
      for (const a of animasi) a.cancel()
      kotakMasuk.remove()
      kotakKeluar.remove()
      heroBaru.style.opacity = ''
      barisLama.style.opacity = ''
      if (bersihkanRef.current === bersihkan) bersihkanRef.current = null
    }
    bersihkanRef.current = bersihkan
    void Promise.allSettled(animasi.map((a) => a.finished)).then(bersihkan)
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="pt-2 lg:pt-7">
        <p className="text-[11px] font-bold leading-[1.4] tracking-[0.06em] text-primary lg:-ml-6">
          BANK SOALAN SEBENAR
        </p>
        <h1 className="mt-1 text-[30px] font-bold leading-[1.18] lg:mt-2 lg:text-[40px]">
          Pilih subjek
        </h1>
        <p className="mt-[7px] text-sm leading-[1.5] text-muted lg:mt-[11px]">
          Praktik soalan ikut subjek.
        </p>
      </div>

      <div className="mt-[37px] flex flex-col lg:mt-[35px] lg:flex-row lg:gap-10">
        <div className="lg:w-[580px] lg:shrink-0">
          <section
            ref={heroRef}
            tabIndex={-1}
            aria-label={intro ? 'Pengenalan SmartBank Study' : `Subjek aktif: ${hero.nama}`}
            className={cn(
              'relative overflow-hidden rounded-lg border bg-surface',
              intro ? 'h-[344px] lg:h-[320px]' : 'h-[316px] lg:h-[320px]',
              !intro && hero.tersedia && 'vt-matematik-kad',
            )}
          >
            <div aria-hidden="true" className="absolute inset-y-0 left-5 w-px bg-border lg:left-10" />

            {intro ? (
              <KotakPengenalan />
            ) : (
              <>
                <div className="pt-[22px] pl-9 pr-7 lg:pt-7 lg:pl-16 lg:pr-0">
                  <p className="text-[11px] font-bold leading-[1.4] tracking-[0.06em] text-primary">
                    {`KOD ${hero.kertas} · ${hero.nama.toUpperCase()}`}
                  </p>
                  <div className="mt-1 h-14 lg:mt-[7px] lg:h-[72px]">
                    {hero.tersedia ? (
                      <span className="block text-[56px] font-bold leading-none lg:text-[64px]">
                        {jumlahSoalan.toLocaleString('ms-MY')}
                      </span>
                    ) : (
                      <span className="block text-[36px] font-bold leading-[1.12] lg:text-[44px]">
                        Akan datang
                      </span>
                    )}
                  </div>
                  <p className="mt-[11px] text-[13px] leading-[1.4] text-muted lg:mt-0">
                    {hero.tersedia
                      ? `soalan sebenar · ${bilanganBab} bab`
                      : 'Bank soalan sedang disusun · belum dibuka'}
                  </p>
                </div>

                <div
                  aria-hidden="true"
                  className="ml-9 mr-7 mt-[11px] h-px bg-border lg:hidden"
                />

                <div className="mt-3 pl-9 pr-7 lg:absolute lg:left-[404px] lg:top-7 lg:mt-0 lg:w-[152px] lg:pl-0 lg:pr-0">
                  <p className="hidden text-[11px] font-bold leading-[1.4] tracking-[0.06em] text-primary lg:block">
                    DUA CARA PRAKTIK
                  </p>
                  <p className="text-[15px] font-semibold leading-[1.3] lg:mt-3">Soalan Pantas</p>
                  <p className="mt-0.5 text-xs leading-[1.5] text-muted">
                    Satu soalan sepintas lalu, jawapan serta-merta.
                  </p>
                  <p className="mt-2 text-[15px] font-semibold leading-[1.3] lg:mt-4">Set Soalan</p>
                  <p className="mt-0.5 text-xs leading-[1.5] text-muted">
                    Ikut bab atau kertas tahun lepas, masa sebenar.
                  </p>
                </div>

                <div
                  aria-hidden="true"
                  className="absolute left-[380px] top-7 hidden h-[264px] w-px bg-border lg:block"
                />

                {hero.tersedia && hero.href ? (
                  <MorphLink
                    href={hero.href}
                    morph="matematik"
                    className={cn(
                      buttonVariants(),
                      'absolute left-9 top-[258px] h-11 w-[168px] px-0 lg:left-16 lg:top-[244px]',
                    )}
                  >
                    Mula praktik <span aria-hidden="true">→</span>
                  </MorphLink>
                ) : (
                  <Button
                    disabled
                    className="absolute left-9 top-[258px] h-11 w-[168px] px-0 lg:left-16 lg:top-[244px]"
                  >
                    Belum dibuka
                  </Button>
                )}
              </>
            )}
          </section>
        </div>

        <section
          ref={senaraiRef}
          aria-labelledby="subjek-lain"
          className="mt-4 lg:mt-0 lg:w-[356px] lg:shrink-0 lg:pt-0.5"
        >
          <h2
            id="subjek-lain"
            className="text-[11px] font-bold leading-[1.4] tracking-[0.06em] text-muted"
          >
            {`${labelSenarai} · ${senarai.length} SUBJEK`}
          </h2>
          <ul className="mt-4 border-t border-text lg:mt-2">
            {senarai.map((s) => (
              <li
                key={s.id}
                ref={(el) => {
                  if (el) barisRef.current.set(s.id, el)
                  else barisRef.current.delete(s.id)
                }}
                className="h-11 border-b border-border"
              >
                <button
                  type="button"
                  onClick={(e) => pilih(s.id, e.detail === 0)}
                  aria-label={`Pilih ${s.nama}${s.tersedia ? ', tersedia' : ', akan datang'}`}
                  className="-mx-2 flex h-full w-[calc(100%+1rem)] items-center rounded-md px-2 text-left transition-colors duration-150 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <span className="w-12 shrink-0 text-[11px] font-bold leading-[1.4] tracking-[0.04em] text-primary lg:w-14">
                    {s.kod}
                  </span>
                  <span className="flex-1 text-[15px] font-semibold leading-[1.3]">{s.nama}</span>
                  <span
                    className={cn(
                      'w-[90px] shrink-0 text-right text-xs leading-[1.4] lg:w-28',
                      s.tersedia ? 'font-bold text-primary' : 'text-muted',
                    )}
                  >
                    {s.tersedia ? 'Tersedia' : 'Akan datang'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="mt-4 text-xs leading-[1.5] text-muted lg:mt-[82px]">
        Subjek baharu akan ditambah berperingkat.
      </p>

      <p className="sr-only" role="status" aria-live="polite">
        {umum}
      </p>
    </div>
  )
}
