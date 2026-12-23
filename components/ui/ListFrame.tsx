'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { usePageShortcuts } from '@/components/shell/ShellContext'
import { activeFilters, filterParam, matchesFilters, readFilters, type FilterSpec } from '@/lib/ui/filters'
import { CURSOR_PARAM, OFFSET_PARAM, readOffset } from '@/lib/ui/pagination'
import { isPlainShortcut } from '@/lib/ui/keyboard'
import { isMissing } from '@/lib/ui/missing'
import { SORT_PARAM, readSort, sortRows, writeSort, type Sort, type TableGroup } from '@/lib/ui/table'
import type { ParamChanges } from '@/lib/ui/url'
import { useUrlParams, type ListMode } from '@/lib/ui/use-url-params'
import Button from './Button'
import DataTableView, { type SelectReason } from './DataTableView'
import FilterToolbar from './FilterToolbar'
import { ListStepsContext, PanelContext, type ListSteps } from './panel-context'
import PromptPanel from './PromptPanel'
import SidePanel from './SidePanel'
import type { ColumnView, RowView } from './table-view'
import VisuallyHidden from './VisuallyHidden'
import styles from './ListPage.module.css'

const SELECTED_PARAM = 'selected'
const VIEW_PARAM = 'view'
const NO_FILTERS: FilterSpec = {}

/** Long enough for a held arrow key, short enough not to be seen. */
const ARROW_WAIT = 150
const TYPING_WAIT = 300

const WIDE = '(min-width: 1440px)'
const PHONE = '(max-width: 767px)'

type Width = 'wide' | 'middle' | 'phone'

const readWidth = (): Width => (window.matchMedia(WIDE).matches ? 'wide' : window.matchMedia(PHONE).matches ? 'phone' : 'middle')

function watchWidth(onChange: () => void) {
  const queries = [WIDE, PHONE].map(query => window.matchMedia(query))
  for (const query of queries) query.addEventListener('change', onChange)
  return () => {
    for (const query of queries) query.removeEventListener('change', onChange)
  }
}

export type ListFrameProps = {
  mode?: ListMode
  caption: string
  columns: readonly ColumnView[]
  rows: readonly RowView[]
  groups?: readonly TableGroup[]
  density?: 32 | 28
  state?: 'ready' | 'loading'
  filters?: FilterSpec
  toolbarActions?: ReactNode
  /** PromptPanels of size "line". */
  notices?: ReactNode
  /** Only for a list that was read and has nothing. Active filters and a page past the end have their own message. */
  empty: ReactNode
  /** What active filters without a match say, when the list needs its own words. */
  noMatch?: { title: string; description?: string }
  /** A PromptPanel that says the list could not be read. It takes the place of the rows, of `empty` and of the pages. */
  failed?: ReactNode
  footer?: ReactNode
  panels?: Record<string, ReactNode>
  views?: Record<string, ReactNode>
  openFirst?: string | null
}

export default function ListFrame({
  mode = 'browser', caption, columns, rows, groups, density, state, filters: spec = NO_FILTERS, toolbarActions, notices, empty, noMatch, failed,
  footer, panels, views, openFirst = null,
}: ListFrameProps) {
  const url = useUrlParams()
  const { get, written, change, flush } = url
  const root = useRef<HTMLDivElement>(null)
  const width = useSyncExternalStore<Width>(watchWidth, readWidth, () => 'wide')
  const [dismissed, setDismissed] = useState(false)
  // What to focus once the panel has opened or closed.
  const focusNext = useRef<{ to: 'panel' } | { to: 'row'; key: string | null; opener: Element | null } | { to: 'list' } | null>(null)
  const opener = useRef<Element | null>(null)

  const hasToolbar = Boolean(spec.search || spec.selects?.length || spec.checks?.length || spec.segments || toolbarActions)
  const values = readFilters(spec, { get })
  const filtered = activeFilters(spec, values).length > 0
  // Rows from the server belong to the address, not to a change still on its way.
  const readWith = mode === 'server' ? { get: written } : { get }
  const readFiltered = activeFilters(spec, readFilters(spec, readWith)).length > 0
  const pastEnd = mode === 'server' && (readOffset(written(OFFSET_PARAM)) > 0 || Boolean(written(CURSOR_PARAM)))
  const sortable = columns.filter(column => column.sortable).map(column => column.key)
  const sort = readSort({ get }, sortable)
  const unread = !isMissing(failed)
  const visible = unread ? [] : mode === 'server' ? rows
    : sortRows(rows.filter(row => matchesFilters(spec, values, row.facets ?? {})), sort, (row, column) => row.sortValues?.[column])

  const view = views && Object.hasOwn(views, get(VIEW_PARAM) ?? '') ? get(VIEW_PARAM) : null
  // Without the list nobody knows if the row is in it.
  const asked = panels && !unread ? get(SELECTED_PARAM) || null : null
  // Opened by the page, not by the person: only where the panel does not cover the table.
  const offered = panels && !asked && !view && !dismissed && width === 'wide' && openFirst !== null && visible.some(row => row.key === openFirst) ? openFirst : null
  const selected = asked ?? offered
  const open = view !== null || selected !== null

  const pinned = useRef<readonly string[]>([])
  /** A filter or an order starts again at the first page. */
  const fromFirstPage = (changes: ParamChanges): ParamChanges => ({
    ...Object.fromEntries([OFFSET_PARAM, CURSOR_PARAM, ...pinned.current, ...(mode === 'server' ? [SELECTED_PARAM] : [])].map(name => [name, null])),
    ...changes,
  })

  const { changing } = url
  const steps = useMemo<ListSteps>(() => ({
    changing,
    go: changes => change(changes, { mode: 'server', history: 'push', top: true }),
    pin: names => {
      pinned.current = names
      return () => { pinned.current = [] }
    },
  }), [change, changing])

  const close = useCallback(() => {
    if (view) {
      focusNext.current = selected ? { to: 'panel' } : { to: 'row', key: null, opener: opener.current }
      change({ [VIEW_PARAM]: null }, { mode: 'browser' })
      return
    }
    focusNext.current = { to: 'row', key: selected, opener: null }
    setDismissed(true)
    if (asked) change({ [SELECTED_PARAM]: null }, { mode: 'browser' })
  }, [asked, change, selected, view])

  const openView = useCallback((name: string) => {
    opener.current = document.activeElement
    focusNext.current = { to: 'panel' }
    // The row it was opened from goes along, so the panel can speak of it.
    change({ [VIEW_PARAM]: name, [SELECTED_PARAM]: selected }, { mode: 'browser', history: 'push' })
  }, [change, selected])

  const controls = useMemo(() => ({ close, openView }), [close, openView])

  function select(key: string, reason: SelectReason) {
    if (reason === 'open' && width === 'phone') focusNext.current = { to: 'panel' }
    // A filter of the page may have the same name: only an open form leaves with the choice.
    change({ [SELECTED_PARAM]: key, ...(view === null ? {} : { [VIEW_PARAM]: null }) }, reason === 'move'
      ? { mode: 'browser', wait: ARROW_WAIT }
      // Back closes what a tap opened, instead of leaving the list.
      : { mode: 'browser', history: open ? 'replace' : 'push' })
  }

  useEffect(() => {
    const next = focusNext.current
    if (next === null) return
    if (next.to === 'list') {
      const active = document.activeElement
      if (active !== document.body) {
        // The message stays until the server answers. Someone who went elsewhere is not brought back.
        if (!active?.closest('[data-prompt]')) focusNext.current = null
        return
      }
      const target = root.current?.querySelector<HTMLElement>('[role="search"] input[type="text"]')
        ?? root.current?.querySelector<HTMLElement>('[data-row-key][tabindex="0"]')
      if (!target) return
      target.focus({ preventScroll: true })
      focusNext.current = null
      return
    }
    focusNext.current = null
    if (next.to === 'panel') {
      root.current?.querySelector<HTMLElement>('[data-panel-title]')?.focus()
      return
    }
    if (next.opener instanceof HTMLElement && next.opener.isConnected) {
      next.opener.focus()
      return
    }
    const nodes = [...root.current?.querySelectorAll<HTMLElement>('[data-row-key]') ?? []]
    const target = nodes.find(node => node.dataset.rowKey === next.key) ?? nodes.find(node => node.tabIndex === 0)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest' })
  })

  // The filters take a second line where they do not fit, and the header of the table stays below them.
  useEffect(() => {
    const list = root.current, toolbar = list?.querySelector<HTMLElement>('[data-work] > [role="search"]')
    if (!list || !toolbar || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => list.style.setProperty('--toolbar-size', `${toolbar.offsetHeight}px`))
    observer.observe(toolbar)
    return () => observer.disconnect()
  }, [hasToolbar])

  // Over the table, the panel hides controls that Tab would still reach. It hides others after each
  // change of the list, so they are measured again.
  useEffect(() => {
    if (!open || width !== 'middle') return
    let covered: Element[] = []
    const free = () => { for (const control of covered) control.removeAttribute('inert') }
    const cover = () => {
      free()
      const over = root.current?.querySelector('aside')?.getBoundingClientRect()
      covered = !over ? [] : [...root.current?.querySelectorAll('[data-work] :is(a, button, input, select, textarea)') ?? []]
        .filter(control => control.getBoundingClientRect().left >= over.left)
      for (const control of covered) control.setAttribute('inert', '')
    }
    cover()
    window.addEventListener('resize', cover)
    return () => {
      window.removeEventListener('resize', cover)
      free()
    }
  })

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      // Under the open menu of the shell the page is inert, and Esc belongs to the menu.
      if (event.key !== 'Escape' || !isPlainShortcut(event) || root.current?.closest('[inert]')) return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [close, open])

  // Only what works now: the status bar of the shell shows them.
  usePageShortcuts([
    ...(panels && visible.length > 1 ? [{ keys: ['ArrowUp', 'ArrowDown'], label: 'move' }] : []),
    ...(spec.search ? [{ keys: ['/'], label: 'filter' }] : []),
    ...(open ? [{ keys: ['Escape'], label: 'close detail' }] : []),
  ])

  const shownValues = spec.search ? { ...values, [spec.search.param]: get(spec.search.param) ?? '' } : values

  // The button that was pressed leaves with the message.
  const readAgain = (params: readonly string[]) => {
    focusNext.current = { to: 'list' }
    change(fromFirstPage(Object.fromEntries(params.map(param => [param, null]))), { mode })
  }
  const clear = () => readAgain(Object.keys(values))

  const noRows = unread ? failed : pastEnd ? (
    <PromptPanel
      tone="empty"
      label="No rows"
      title="This page is past the end"
      action={<Button onClick={() => readAgain([])}>First page</Button>}
    />
  ) : readFiltered ? (
    <PromptPanel
      tone="empty"
      label="No match"
      title={noMatch?.title ?? 'Nothing matches these filters'}
      description={noMatch?.description}
      action={<Button onClick={clear}>Clear filters</Button>}
    />
  ) : empty

  let panel: ReactNode = null
  if (view !== null) panel = views?.[view]
  else if (selected !== null) {
    panel = panels && Object.hasOwn(panels, selected) ? panels[selected] : (
      <SidePanel title="Not in this list" meta={selected}>
        <p className={styles.absent}>It may be on another page, or it may no longer exist.</p>
      </SidePanel>
    )
  }

  return (
    <PanelContext value={controls}>
      <div ref={root} className={styles.list} data-panel={open || undefined} data-offered={offered !== null || undefined}>
        <div className={styles.work} data-work data-toolbar={hasToolbar || undefined} data-footer={footer && !unread ? '' : undefined} aria-busy={url.pending || undefined} inert={open && width === 'phone'}>
          {hasToolbar ? (
            <FilterToolbar
              spec={spec}
              values={shownValues}
              actions={toolbarActions}
              onChange={(param, value, typing) => change(
                fromFirstPage({ [param]: filterParam(spec, param, value) }),
                { mode, wait: typing ? TYPING_WAIT : 0 },
              )}
            />
          ) : null}
          {notices ? <div data-notices>{notices}</div> : null}
          <DataTableView
            caption={caption}
            columns={columns}
            rows={visible}
            allRows={rows}
            groups={groups}
            density={density}
            state={state}
            empty={noRows}
            selectedKey={selected}
            onSelect={panels ? select : undefined}
            onLeave={flush}
            sort={sort}
            onSort={(next: Sort | null) => change(fromFirstPage({ [SORT_PARAM]: writeSort(next) }), { mode })}
          />
          {/* Hidden, it still says which parameters leave with the cursor. */}
          <ListStepsContext value={steps}>{unread && footer ? <div hidden>{footer}</div> : footer}</ListStepsContext>
          <VisuallyHidden live>{state === 'loading' ? '' : url.pending ? 'Reading the list' : filtered && !unread ? `${visible.length} shown` : ''}</VisuallyHidden>
        </div>
        {/* A new key starts the panel at its top. */}
        {open ? <div key={view ?? `row ${selected}`} className={styles.side}>{panel}</div> : null}
      </div>
    </PanelContext>
  )
}
