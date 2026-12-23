import { Fragment, createElement, type ReactNode } from 'react'
import type { RowFacets } from '@/lib/ui/filters'
import { isMissing } from '@/lib/ui/missing'
import type { SortValue, TableGroup } from '@/lib/ui/table'
import MissingValue from './MissingValue'

/**
 * Where a column goes below 768 px, when each row becomes two or three lines.
 * Card: `title` and `badge` on the first line, `start` and `end` on the next ones.
 * `rail`: this column stays on the left and the others stack beside it.
 * `strip`: these columns share the last line under their own headers.
 */
export type PhoneSlot = 'title' | 'badge' | 'start' | 'end' | 'rail' | 'strip' | 'hidden'

/** Container widths under which a column can leave. The two smallest are for a table inside a section or a panel. */
export const HIDE_STEPS = [400, 520, 640, 720, 840, 1000, 1200] as const
export type HideBelow = typeof HIDE_STEPS[number]

export type ColumnView = {
  key: string
  label: string
  /**
   * In pixels. A column without one shares what is left; every table needs at least one. When
   * less than 96 is left for it, the columns with a width shrink, each by the same share.
   */
  width?: number
  align?: 'start' | 'end'
  mono?: boolean
  muted?: boolean
  strong?: boolean
  /** A long value takes more lines. For a table without a panel that has it whole. */
  wrap?: boolean
  /** The column that names the row. The first one when none says so. */
  rowHeader?: boolean
  sortable?: boolean
  /** Under the label, as in "409 of 412". What is in a <small> leaves on the phone. */
  note?: ReactNode
  /** The least useful columns leave first, as soon as the table is narrower than this. */
  hideBelow?: HideBelow
  phone?: PhoneSlot
  /** Written before the value on the phone. Without a `phone` slot the label is used. */
  phoneLabel?: string
}

export type Column<Row> = ColumnView & {
  /** What would be a blank shows as not known. For another reason, return a MissingValue. */
  render: (row: Row) => ReactNode
  /** Null for a value we do not have. Needed to sort in the browser. */
  sortValue?: (row: Row) => SortValue
}

export type RowView = {
  key: string
  group?: string
  href?: string
  cells: ReactNode[]
  facets?: RowFacets
  sortValues?: Record<string, SortValue>
}

export type TableData<Row> = {
  columns: readonly Column<Row>[]
  rows: readonly Row[]
  rowKey: (row: Row) => string
  /** The row's own page. */
  rowHref?: (row: Row) => string | undefined
  groups?: readonly TableGroup[]
  groupOf?: (row: Row) => string
}

/** What the column that names the row, and any other without a width, always keeps. */
const FREE_MIN = 96

/**
 * For the CSS, which is the one that knows the width of the table. For each step, the columns
 * that still show below it: `--sum` is the width of those that can shrink, `--keep` the room of
 * the others.
 */
export function widthVariables(columns: readonly ColumnView[], headerIndex: number): Record<`--${string}`, number> {
  const steps: { name: string; shown: (column: ColumnView) => boolean }[] = [
    { name: 'full', shown: () => true },
    ...HIDE_STEPS.map(step => ({ name: String(step), shown: ({ hideBelow }: ColumnView) => hideBelow === undefined || hideBelow < step })),
  ]
  return Object.fromEntries(steps.flatMap(({ name, shown }) => {
    let sum = 0
    let keep = 0
    columns.forEach((column, index) => {
      if (!shown(column)) return
      if (column.width && index !== headerIndex) sum += column.width
      else keep += column.width || FREE_MIN
    })
    return [[`--sum-${name}`, sum], [`--keep-${name}`, keep]]
  }))
}

/** Functions cannot reach the browser from a server component, so the cells are drawn here. */
export function toColumnViews<Row>(columns: readonly Column<Row>[]): ColumnView[] {
  return columns.map(column => {
    const view: Partial<Column<Row>> = { ...column }
    delete view.render
    delete view.sortValue
    return view as ColumnView
  })
}

function drawCell(value: ReactNode): ReactNode {
  return isMissing(value) ? createElement(MissingValue, { reason: 'not_known' }) : value
}

export function toRowViews<Row>({ columns, rows, rowKey, rowHref, groupOf }: TableData<Row>, facetsOf?: (row: Row) => RowFacets): RowView[] {
  const sorted = columns.filter(column => column.sortable && column.sortValue)
  return rows.map(row => ({
    key: rowKey(row),
    group: groupOf?.(row),
    href: rowHref?.(row),
    // The keys are for React, which checks every list of elements a server component sends.
    cells: columns.map(column => createElement(Fragment, { key: column.key }, drawCell(column.render(row)))),
    facets: facetsOf?.(row),
    sortValues: sorted.length > 0 ? Object.fromEntries(sorted.map(column => [column.key, column.sortValue?.(row) ?? null])) : undefined,
  }))
}
