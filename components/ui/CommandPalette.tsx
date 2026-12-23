'use client'

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  identifierFromRoute, isPaletteItem, mayBeRemembered, readRecent, rememberRecent, searchPalette, type PaletteItem,
} from '@/lib/ui/palette'
import Button from './Button'
import Icon from './Icon'
import Kbd from './Kbd'
import { useModalDialog } from './useModalDialog'
import VisuallyHidden from './VisuallyHidden'
import styles from './CommandPalette.module.css'

export type LoadPaletteIndex = () => Promise<readonly PaletteItem[]>

type CommandPaletteProps = {
  open: boolean
  onClose: () => void
  /** Only pages: nothing here writes. */
  onNavigate: (href: string) => void
  /** Known without a request: the pages this person can open. */
  pages: readonly PaletteItem[]
  /**
   * Everything else. Called once, the first time the palette opens, and never per key.
   * After a failure only the person asks again.
   */
  loadIndex?: LoadPaletteIndex
  placeholder?: string
}

type Index = { state: 'idle' | 'loading' | 'failed' } | { state: 'ready'; items: PaletteItem[]; /** Some entries could not be read. */ partial: boolean }

export default function CommandPalette({ open, loadIndex, ...props }: CommandPaletteProps) {
  // Kept here, outside the dialog, so closing it does not lose what was read.
  const [index, setIndex] = useState<Index>({ state: 'idle' })
  const asked = useRef(false)
  const load = useCallback(async () => {
    if (!loadIndex || asked.current) return
    asked.current = true
    setIndex({ state: 'loading' })
    try {
      const items: unknown = await loadIndex()
      if (!Array.isArray(items)) throw new TypeError('The index is not a list.')
      const known = items.filter(isPaletteItem)
      if (items.length > 0 && known.length === 0) throw new TypeError('No entry of the index can be read.')
      // The person can ask again for the rest.
      asked.current = known.length === items.length
      setIndex({ state: 'ready', items: known, partial: known.length < items.length })
    } catch {
      asked.current = false
      setIndex({ state: 'failed' })
    }
  }, [loadIndex])
  return open ? <OpenPalette {...props} index={index} load={load} hasIndex={loadIndex !== undefined} /> : null
}

function OpenPalette({ onClose, onNavigate, pages, placeholder = 'Ticker, job, run or account', index, load, hasIndex }:
  Omit<CommandPaletteProps, 'open' | 'loadIndex'> & { index: Index; load: () => void; hasIndex: boolean }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  // The dialog only opens in the browser, so the storage can be read while rendering.
  const [recent] = useState(readRecent)
  const { ref, onKeyDown: closeOnEscape } = useModalDialog({ onDismiss: onClose, initialFocus: input })

  const firstLoad = useRef(load)
  useEffect(() => { firstLoad.current() }, [])

  const searching = query.trim() !== ''
  const found = searchPalette(index.state === 'ready' ? [...pages, ...index.items] : pages, query)
  const items: readonly PaletteItem[] = searching ? found.items
    // A page this person can no longer open is not offered again.
    : recent.filter(item => item.type !== 'Page' || pages.some(page => page.href === item.href))
      .map(item => ({ ...item, identifier: identifierFromRoute(item.href) ?? pages.find(page => page.href === item.href)?.identifier }))
  const current = Math.min(active, items.length - 1)
  const onlyPages = hasIndex && index.state !== 'ready'
  const cut = index.state === 'ready' && index.partial
  const heading = !searching ? (items.length > 0 ? 'Recently opened' : 'Type to search')
    : items.length === 0 ? (onlyPages ? 'No match in pages' : cut ? 'No match in what was read' : 'No match')
    : found.total > items.length ? `First ${items.length} of ${found.total} results` : 'Results'

  useEffect(() => {
    list.current?.children[current]?.scrollIntoView?.({ block: 'nearest' })
  }, [current])

  function choose(item: PaletteItem | undefined) {
    if (!item) return
    if (mayBeRemembered(item)) rememberRecent(item)
    onClose()
    onNavigate(item.href)
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Enter') {
      event.preventDefault()
      choose(items[current])
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && items.length > 0) {
      event.preventDefault()
      setActive((current + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length)
    }
  }

  return (
    <dialog
      ref={ref} className={styles.dialog} aria-label="Search" onKeyDown={closeOnEscape}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
    >
      <div className={styles.panel}>
        <div className={styles.search}>
          <Icon name="search" />
          <input
            ref={input} className={styles.input} type="text" role="combobox" aria-label="Search" aria-autocomplete="list"
            aria-expanded={items.length > 0} aria-controls={`${id}-list`} aria-activedescendant={items.length > 0 ? `${id}-${current}` : undefined}
            placeholder={placeholder} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go"
            value={query} onChange={event => { setQuery(event.target.value); setActive(0) }} onKeyDown={handleKeyDown}
          />
          <button type="button" className={styles.escape} aria-label="Close search" onClick={onClose}><Kbd>Esc</Kbd></button>
        </div>
        <p className={styles.heading} id={`${id}-heading`}>{heading}</p>
        <VisuallyHidden live>{searching ? `${found.total} ${found.total === 1 ? 'result' : 'results'}` : ''}</VisuallyHidden>
        <ul ref={list} id={`${id}-list`} className={styles.list} role="listbox" aria-labelledby={`${id}-heading`}>
          {items.map((item, position) => (
            <li
              key={`${item.type} ${item.href}`} id={`${id}-${position}`} role="option" aria-selected={position === current} className={styles.item}
              // The field keeps the focus, so the arrows still work after a press.
              onMouseDown={event => event.preventDefault()}
              onClick={() => choose(item)}
            >
              <span className={styles.type}>{item.type}</span>
              <span className={styles.name}>{item.name}</span>
              {item.identifier ? <span className={styles.identifier}>{item.identifier}</span> : null}
            </li>
          ))}
        </ul>
        {onlyPages || cut ? (
          <div className={styles.notice} role="status">
            <p>{cut ? 'Part of the search index could not be read.' : index.state === 'failed' ? 'The search index could not be read. Only pages are listed.' : 'Reading the search index. Only pages are listed.'}</p>
            {cut || index.state === 'failed' ? <Button onClick={() => { input.current?.focus(); load() }}>Try again</Button> : null}
          </div>
        ) : null}
      </div>
    </dialog>
  )
}
