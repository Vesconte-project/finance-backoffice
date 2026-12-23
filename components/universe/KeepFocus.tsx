'use client'

import { useLayoutEffect, useRef } from 'react'

// What is next to a part that leaves: the title of the detail, the bar of the selection, or the list.
const NEAR = [['aside', '[data-panel-title]'], ['[data-keeps-focus]', null], ['[data-work]', '[data-row-key][tabindex="0"], [role="search"] input']] as const

export function nearest(node: Element | null): HTMLElement | null {
  for (const [around, inside] of NEAR) {
    const found = node?.closest<HTMLElement>(around), target = inside ? found?.querySelector<HTMLElement>(inside) : found
    if (target) return target
  }
  return null
}

/**
 * Inside a part that can leave the page: when it leaves with the focus, the focus goes to what
 * is next to it and not to the top of the page. The part has to leave together with this.
 */
export default function KeepFocus() {
  const mark = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const part = mark.current?.parentElement
    return () => {
      if (!part?.contains(document.activeElement)) return
      const target = nearest(part)
      queueMicrotask(() => { if (!part.isConnected) target?.focus({ preventScroll: true }) })
    }
  }, [])
  return <span ref={mark} hidden />
}
