'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { usePageShortcuts } from '@/components/shell/ShellContext'
import type { SelectReason } from '@/components/ui/DataTableView'
import { PanelContext } from '@/components/ui/panel-context'
import { isPlainShortcut } from '@/lib/ui/keyboard'
import { useUrlParams } from '@/lib/ui/use-url-params'
import styles from './Data.module.css'

export const SELECTED_PARAM = 'selected'
const PHONE = '(max-width: 767px)'
const ARROW_WAIT = 150

type Selection = { selected: string | null; select: (key: string, reason: SelectReason) => void }
const SelectionContext = createContext<Selection | null>(null)
/** The open row of the page around a table. Null where no row opens. */
export const useSelection = () => useContext(SelectionContext)

const isPhone = () => window.matchMedia(PHONE).matches
function watchPhone(onChange: () => void) {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/**
 * A page of sections where the rows of one table open a SidePanel, as in a ListPage. The panel
 * is in the address, and a row that was not read opens nothing.
 */
export default function DataFrame({ panels, children }: { /** By row key. */ panels: Record<string, ReactNode>; children: ReactNode }) {
  const { get, change } = useUrlParams()
  const root = useRef<HTMLDivElement>(null)
  const focusNext = useRef<{ panel: true } | { row: string } | null>(null)
  const phone = useSyncExternalStore(watchPhone, isPhone, () => false)
  const asked = get(SELECTED_PARAM)
  const selected = asked !== null && Object.hasOwn(panels, asked) ? asked : null

  const select = useCallback((key: string, reason: SelectReason) => {
    if (reason === 'open' && phone) focusNext.current = { panel: true }
    change({ [SELECTED_PARAM]: key }, reason === 'move' ? { mode: 'browser', wait: ARROW_WAIT } : { mode: 'browser', history: selected ? 'replace' : 'push' })
  }, [change, phone, selected])
  const close = useCallback(() => {
    if (selected) focusNext.current = { row: selected }
    change({ [SELECTED_PARAM]: null }, { mode: 'browser' })
  }, [change, selected])

  const selection = useMemo(() => ({ selected, select }), [selected, select])
  const controls = useMemo(() => ({ close, openView: () => {} }), [close])

  useEffect(() => {
    const next = focusNext.current
    if (next === null) return
    focusNext.current = null
    if ('panel' in next) root.current?.querySelector<HTMLElement>('[data-panel-title]')?.focus()
    else {
      const rows = [...root.current?.querySelectorAll<HTMLElement>('[data-row-key]') ?? []]
      const row = rows.find(node => node.dataset.rowKey === next.row) ?? rows.find(node => node.tabIndex === 0)
      row?.focus({ preventScroll: true })
      row?.scrollIntoView?.({ block: 'nearest' })
    }
  })

  useEffect(() => {
    if (!selected) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !isPlainShortcut(event) || root.current?.closest('[inert]')) return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [close, selected])

  // Over the page, the panel hides controls that Tab would still reach. Docked, it covers none.
  useEffect(() => {
    if (!selected || phone) return
    let covered: Element[] = []
    const free = () => { for (const control of covered) control.removeAttribute('inert') }
    const cover = () => {
      free()
      const over = root.current?.querySelector('aside[aria-label="Detail"]')?.getBoundingClientRect()
      covered = !over ? [] : [...root.current?.querySelectorAll('[data-work] :is(a, button, select)') ?? []].filter(control => control.getBoundingClientRect().left >= over.left)
      for (const control of covered) control.setAttribute('inert', '')
    }
    cover()
    window.addEventListener('resize', cover)
    return () => {
      window.removeEventListener('resize', cover)
      free()
    }
  })

  usePageShortcuts([
    ...(Object.keys(panels).length > 1 ? [{ keys: ['ArrowUp', 'ArrowDown'], label: 'move' }] : []),
    ...(selected ? [{ keys: ['Escape'], label: 'close detail' }] : []),
  ])

  return (
    <PanelContext value={controls}>
      <SelectionContext value={selection}>
        <div ref={root} className={styles.frame} data-panel={selected ? '' : undefined}>
          <div className={styles.work} data-work inert={selected !== null && phone}>{children}</div>
          {selected ? <div key={selected} className={styles.side}>{panels[selected]}</div> : null}
        </div>
      </SelectionContext>
    </PanelContext>
  )
}
