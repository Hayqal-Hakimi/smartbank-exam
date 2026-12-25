'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ComponentProps, MouseEvent } from 'react'

type Props = ComponentProps<typeof Link> & { morph: string }

type DocWithViewTransition = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => { finished: Promise<void> }
}

/**
 * Pautan yang bermorf ke `.vt-<morph>-tajuk` pada halaman destinasi jika
 * browser menyokong View Transitions API. Tanpa sokongan / reduced-motion,
 * ia berfungsi sebagai pautan biasa.
 */
export function MorphLink({ morph, onClick, ...props }: Props) {
  const router = useRouter()
  const href = typeof props.href === 'string' ? props.href : null

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event)
    if (event.defaultPrevented || !href) return
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const doc = document as DocWithViewTransition
    if (typeof doc.startViewTransition !== 'function') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    event.preventDefault()
    void doc.startViewTransition(async () => {
      router.push(href)
      if (document.querySelector(`.vt-${morph}-tajuk`)) return
      await new Promise<void>((resolve) => {
        let timer = 0
        const observer = new MutationObserver(() => {
          if (!document.querySelector(`.vt-${morph}-tajuk`)) return
          observer.disconnect()
          window.clearTimeout(timer)
          resolve()
        })
        observer.observe(document.body, { childList: true, subtree: true })
        timer = window.setTimeout(() => {
          observer.disconnect()
          resolve()
        }, 800)
      })
    })
  }

  return <Link {...props} onClick={handleClick} />
}
