'use client'

import { useId, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { groupRows, nextSort, rowAfterKey, tabStop, type Sort, type TableGroup } from '@/lib/ui/table'
import Icon from './Icon'
import Skeleton from './Skeleton'
import { widthVariables, type ColumnView, type RowView } from './table-view'
import VisuallyHidden from './VisuallyHidden'
import styles from './DataTable.module.css'

/** `open`: the person asked for the row. `move`: an arrow key passed to it. */
export type SelectReason = 'open' | 'move'

export type DataTableViewProps = {
  /** What the table holds and its order, for screen readers. */
  caption: string
  columns: readonly ColumnView[]
  /** The rows to show, in order. */
  rows: readonly RowView[]
  /** Every row read, when `rows` is a filtered part of them. */
  allRows?: readonly RowView[]
  groups?: readonly TableGroup[]
  /** Height of a row. */
  density?: 32 | 28
  /** Inside a page section or a panel: no side margins and a header that scrolls. */
  embedded?: boolean
  state?: 'ready' | 'loading'
  /** In the place of the rows when there are none. */
  empty?: ReactNode
  /** With `onSelect`, a row opens its detail: click, Enter, then the arrows. */
  selectedKey?: string | null
  onSelect?: (key: string, reason: SelectReason) => void
  sort?: Sort | null
  onSort?: (sort: Sort | null) => void
  /** Before a row opens its page. */
  onLeave?: () => void
}

const SKELETON_ROWS = 8
const SKELETON_WIDTHS = ['medium', 'long', 'short'] as const
const CONTROLS = 'a, button, input, select, textarea, label, summary'

function phoneLayout(columns: readonly ColumnView[]): 'card' | 'rail' | 'strip' | 'table' {
  const has = (slot: ColumnView['phone']) => columns.some(column => column.phone === slot)
  if (has('rail')) return 'rail'
  if (has('strip')) return 'strip'
  return has('title') ? 'card' : 'table'
}

/**
 * On a card the columns without an end stay on the left, one per line, and those at the end fill
 * the right from the top. The ones left without a neighbour take the whole line.
 */
function aloneOnCard(columns: readonly ColumnView[]): ReadonlySet<string> {
  const right = columns.filter(({ phone }) => phone === 'badge' || phone === 'end').length
  const left = columns.filter(({ phone }) => phone === undefined || phone === 'start')
  // The first line on the left is the title.
  return new Set(left.filter((_, index) => index + 1 >= right).map(({ key }) => key))
}

export default function DataTableView({
  caption, columns, rows, allRows = rows, groups, density = 32, embedded = false, state = 'ready', empty,
  selectedKey = null, onSelect, sort = null, onSort, onLeave,
}: DataTableViewProps) {
  const router = useRouter()
  const id = useId()
  const [active, setActive] = useState<string | null>(null)
  const loading = state === 'loading'
  const sections = groupRows(groups, rows, allRows)
  const shown = sections.flatMap(section => section.rows)
  const keys = shown.map(row => row.key)
  const interactive = !loading && (onSelect !== undefined || shown.some(row => row.href))
  const stop = interactive ? tabStop(keys, active, selectedKey) : null
  const layout = phoneLayout(columns)
  const strip = columns.filter(column => column.phone === 'strip').length
  const headerIndex = Math.max(0, columns.findIndex(column => column.rowHeader))
  const alone = layout === 'card' ? aloneOnCard(columns) : null
  const leaving = columns.filter(column => column.hideBelow !== undefined)

  function openRow(row: RowView) {
    if (onSelect && row.key !== selectedKey) onSelect(row.key, 'open')
    else if (row.href) {
      onLeave?.()
      router.push(row.href)
    }
  }

  function handleClick(event: MouseEvent<HTMLTableRowElement>, row: RowView) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.target instanceof Element && event.target.closest(CONTROLS)) return
    // The end of a drag over the text is a copy, not a choice.
    if (window.getSelection()?.isCollapsed === false) return
    setActive(row.key)
    event.currentTarget.focus({ preventScroll: true })
    if (!onSelect) openRow(row)
    else if (row.key !== selectedKey) onSelect(row.key, 'open')
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTableRowElement>, row: RowView) {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    if (event.key === 'Enter') {
      event.preventDefault()
      openRow(row)
      return
    }
    const next = rowAfterKey(keys, row.key, event.key)
    if (next === null) return
    event.preventDefault()
    const target = [...event.currentTarget.closest('table')?.querySelectorAll<HTMLElement>('[data-row-key]') ?? []]
      .find(node => node.dataset.rowKey === next)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest' })
    setActive(next)
    if (selectedKey !== null) onSelect?.(next, 'move')
  }

  const cellProps = (column: ColumnView) => ({
    'data-hide': column.hideBelow,
    'data-phone': column.phone,
    'data-align': column.align,
    'data-wrap': column.wrap || undefined,
  })

  const header = (column: ColumnView) => {
    const direction = sort?.column === column.key ? sort.direction : null
    return (
      <th
        key={column.key}
        scope="col"
        role="columnheader"
        aria-sort={direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
        {...cellProps(column)}
      >
        {column.sortable && onSort && !loading ? (
          <button type="button" className={styles.sort} data-on={direction ? '' : undefined} onClick={() => onSort(nextSort(sort, column.key))}>
            {column.label}
            {direction ? <Icon name={direction === 'asc' ? 'arrow-up' : 'arrow-down'} size={12} /> : null}
          </button>
        ) : column.label}
        {column.note ? <span className={styles.note}>{column.note}</span> : null}
      </th>
    )
  }

  const line = (row: RowView) => (
    <tr
      key={row.key}
      role="row"
      className={styles.row}
      data-row-key={row.key}
      data-interactive={onSelect || row.href ? '' : undefined}
      aria-selected={onSelect ? row.key === selectedKey : undefined}
      tabIndex={interactive ? (row.key === stop ? 0 : -1) : undefined}
      onClick={onSelect || row.href ? event => handleClick(event, row) : undefined}
      onKeyDown={interactive ? event => handleKeyDown(event, row) : undefined}
      onFocus={interactive ? () => setActive(row.key) : undefined}
    >
      {columns.map((column, index) => {
        const Cell = index === headerIndex ? 'th' : 'td'
        const label = column.phoneLabel ?? (column.phone === undefined && (layout === 'card' || layout === 'rail') ? column.label : null)
        const linked = index === headerIndex && row.href && !onSelect
        return (
          <Cell
            key={column.key}
            role={index === headerIndex ? 'rowheader' : interactive ? 'gridcell' : 'cell'}
            scope={index === headerIndex ? 'row' : undefined}
            data-mono={column.mono || undefined}
            data-muted={column.muted || undefined}
            data-strong={column.strong || undefined}
            data-alone={alone?.has(column.key) || undefined}
            {...cellProps(column)}
          >
            {label ? <span className={styles.phoneLabel}>{label} </span> : null}
            {linked ? <Link href={row.href as string} prefetch={false} tabIndex={-1} className={styles.rowLink}>{row.cells[index]}</Link> : row.cells[index]}
          </Cell>
        )
      })}
    </tr>
  )

  return (
    <div className={styles.frame} data-embedded={embedded || undefined} data-selectable={(embedded && onSelect !== undefined) || undefined}>
      <table
        className={styles.table}
        role={interactive ? 'grid' : 'table'}
        aria-busy={loading || undefined}
        data-density={density}
        data-embedded={embedded || undefined}
        data-layout={layout}
        data-strip={strip || undefined}
        data-tall={columns.some(column => column.note) || undefined}
        style={widthVariables(columns, headerIndex) as CSSProperties}
      >
        <caption><VisuallyHidden>{caption}</VisuallyHidden></caption>
        <colgroup>
          {columns.map((column, index) => (
            <col
              key={column.key}
              data-hide={column.hideBelow}
              data-phone={column.phone}
              data-shrinks={(column.width && index !== headerIndex) || undefined}
              style={column.width ? (index === headerIndex ? { width: column.width } : { '--width': column.width } as CSSProperties) : undefined}
            />
          ))}
        </colgroup>
        <thead role="rowgroup"><tr role="row">{columns.map(header)}</tr></thead>
        {loading ? (
          <tbody role="rowgroup">
            {Array.from({ length: SKELETON_ROWS }, (_, row) => (
              <tr key={row} role="row" className={styles.row}>
                {columns.map((column, index) => (
                  <td key={column.key} role="cell" {...cellProps(column)}><Skeleton width={SKELETON_WIDTHS[(row + index) % SKELETON_WIDTHS.length]} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        ) : sections.map(({ group, rows: groupedRows, total }, index) => (
          <tbody key={group?.key ?? ''} role="rowgroup" aria-labelledby={group ? `${id}-${index}` : undefined}>
            {group ? (
              <tr role="row" className={styles.group}>
                {/* Spans only the columns that never leave: a wider span would add an empty one. */}
                <th id={`${id}-${index}`} role="rowheader" scope="rowgroup" colSpan={columns.length - leaving.length}>
                  <span className={styles.groupName}>{group.label}</span>
                  {group.count === false ? null : <> <span className={styles.groupCount}>{groupedRows.length === total ? total : `${groupedRows.length} of ${total}`}</span></>}
                  {/* The spaces keep the name of the group in words. The note speaks of the whole group. */}
                  {group.note && groupedRows.length === total ? <> <span className={styles.groupNote}>{group.note}</span></> : null}
                </th>
                {leaving.map(column => <td key={column.key} role={interactive ? 'gridcell' : 'cell'} data-hide={column.hideBelow} />)}
              </tr>
            ) : null}
            {groupedRows.map(line)}
          </tbody>
        ))}
      </table>
      {!loading && shown.length === 0 && empty ? <div className={styles.empty}>{empty}</div> : null}
    </div>
  )
}
