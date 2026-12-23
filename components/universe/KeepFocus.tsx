'use client'

import { useLayoutEffect, useRef } from 'react'

// What is next to a part that leaves: the title of the detail, the bar of the selection, or the list.
const NEAR = [['aside', '[data-panel-title]'], ['[data-keeps-focus]', null], ['[data-work]', '[data-row-key][tabindex="0"], [role="search"] input']] as const

const around = (node: Element | null) => NEAR.flatMap(([place, inside]) => {
  const found = node?.closest<HTMLElement>(place), target = inside ? found?.querySelector<HTMLElement>(inside) : found
  return target ? [target] : []
})
export const nearest = (node: Element | null): HTMLElement | null => around(node)[0] ?? null

// The whole detail left: the request goes on in the list, or else there is only the list.
const inList = () => ['[data-followed] button:enabled', '[data-row-key][tabindex="0"]', '[role="search"] input'].map(inside => document.querySelector<HTMLElement>(`[data-work] ${inside}`)).find(Boolean)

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
      const targets = around(part)
      queueMicrotask(() => { if (!part.isConnected) (targets.find(target => target.isConnected) ?? inList())?.focus({ preventScroll: true }) })
    }
  }, [])
  return <span ref={mark} hidden />
}
