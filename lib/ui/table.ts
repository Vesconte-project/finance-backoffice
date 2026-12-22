import type { ParamReader } from './filters'

export type SortDirection = 'asc' | 'desc'
export type Sort = { column: string; direction: SortDirection }

export const SORT_PARAM = 'sort'

/** `symbol` or `-symbol`. Null when absent, or when the column cannot be sorted: the served order stays. */
export function readSort(params: ParamReader, sortable: readonly string[]): Sort | null {
  const value = params.get(SORT_PARAM) ?? ''
  const direction = value.startsWith('-') ? 'desc' : 'asc'
  const column = direction === 'desc' ? value.slice(1) : value
  return sortable.includes(column) ? { column, direction } : null
}

export function writeSort(sort: Sort | null): string | null {
  return sort && `${sort.direction === 'desc' ? '-' : ''}${sort.column}`
}

/** Up, down, then back to the order the list was served in. */
export function nextSort(current: Sort | null, column: string): Sort | null {
  if (current?.column !== column) return { column, direction: 'asc' }
  return current.direction === 'asc' ? { column, direction: 'desc' } : null
}

/** Null is a value we do not have. It stays at the end in both directions. */
export type SortValue = string | number | null

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

function isKnown(value: SortValue | undefined): value is string | number {
  return typeof value === 'string' ? value !== '' : typeof value === 'number' && Number.isFinite(value)
}

export function sortRows<Row>(rows: readonly Row[], sort: Sort | null, valueOf: (row: Row, column: string) => SortValue | undefined): Row[] {
  if (!sort) return [...rows]
  const sign = sort.direction === 'asc' ? 1 : -1
  return rows
    .map(row => ({ row, value: valueOf(row, sort.column) }))
    .sort((a, b) => {
      if (!isKnown(a.value) || !isKnown(b.value)) return Number(isKnown(b.value)) - Number(isKnown(a.value))
      return sign * (typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value : collator.compare(String(a.value), String(b.value)))
    })
    .map(({ row }) => row)
}

export type TableGroup = {
  key: string
  label: string
  /** One short fact about the whole group. */
  note?: string
  /** False when the number says nothing, as in the days of a log. */
  count?: boolean
}

export type GroupedRows<Row> = { group: TableGroup | null; rows: Row[]; total: number }

/**
 * The visible rows under their groups, in the order of `groups`. Empty groups are left out.
 * A row whose group is not listed still shows, at the end, under the name it came with.
 */
export function groupRows<Row extends { group?: string }>(groups: readonly TableGroup[] | undefined, visible: readonly Row[], all: readonly Row[]): GroupedRows<Row>[] {
  if (!groups) return visible.length > 0 ? [{ group: null, rows: [...visible], total: all.length }] : []
  const known = new Set(groups.map(group => group.key))
  const stray = [...new Set(all.map(row => row.group ?? '').filter(key => !known.has(key)))]
  return [...groups, ...stray.map(key => ({ key, label: key || 'Not grouped' }))]
    .map(group => {
      const inGroup = (row: Row) => (row.group ?? '') === group.key
      return { group, rows: visible.filter(inGroup), total: all.filter(inGroup).length }
    })
    .filter(({ rows }) => rows.length > 0)
}

/** Where the arrow keys go. Null when the key does not move, or there is nowhere to go. */
export function rowAfterKey(keys: readonly string[], current: string, key: string): string | null {
  const index = keys.indexOf(current)
  const next = key === 'ArrowDown' ? index + 1 : key === 'ArrowUp' ? index - 1 : key === 'Home' ? 0 : key === 'End' ? keys.length - 1 : -1
  return index === -1 || next === index ? null : keys[next] ?? null
}

/** The one row in the Tab order: the last one used, else the selected one, else the first. */
export function tabStop(keys: readonly string[], active: string | null, selected: string | null): string | null {
  return [active, selected].find(key => key !== null && keys.includes(key)) ?? keys[0] ?? null
}
