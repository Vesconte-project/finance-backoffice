import { describe, expect, test } from 'vitest'
import { activeFilters, filterParam, matchesFilters, readFilters, type FilterSpec } from '@/lib/ui/filters'
import { offsetPage, readCursor, readOffset } from '@/lib/ui/pagination'
import { groupRows, nextSort, readSort, rowAfterKey, sortRows, tabStop, writeSort } from '@/lib/ui/table'
import { changedSearch } from '@/lib/ui/url'

const SPEC: FilterSpec = {
  search: { param: 'q', label: 'Filter pipelines', placeholder: 'Name or key' },
  selects: [{ param: 'owner', label: 'Owner', options: [{ value: '', label: 'Any' }, { value: 'data-ops', label: 'data-ops' }] }],
  checks: [{ param: 'open', label: 'Can be added' }],
  segments: { param: 'show', label: 'Show', options: [{ value: 'all', label: 'All', count: 16 }, { value: 'attention', label: 'Needs attention', count: 4 }] },
}
const read = (search: string) => readFilters(SPEC, new URLSearchParams(search))

describe('filters', () => {
  test('a value that is not an option is the default, in the control and in the list', () => {
    const values = read('owner=nobody&show=broken&open=yes&q=%20eu%20')
    expect(values).toEqual({ q: 'eu', owner: '', show: 'all', open: '' })
    expect(activeFilters(SPEC, values)).toEqual(['q'])
  })
  test('the default is not written in the URL', () => {
    expect([filterParam(SPEC, 'show', 'all'), filterParam(SPEC, 'show', 'attention'), filterParam(SPEC, 'q', '')]).toEqual([null, 'attention', null])
  })
  test('a row matches every active filter', () => {
    const row = { text: 'Société Générale market-daily.eu', values: { owner: 'data-ops', show: ['all', 'attention'], open: '1' } }
    expect(matchesFilters(SPEC, read('q=EU societe&owner=data-ops&show=attention&open=1'), row)).toBe(true)
    expect(matchesFilters(SPEC, read('q=us'), row)).toBe(false)
  })
  test('a row without a value for an active filter does not match, and without filters always does', () => {
    expect(matchesFilters(SPEC, read('owner=data-ops'), { text: 'x' })).toBe(false)
    expect(matchesFilters(SPEC, read(''), {})).toBe(true)
  })
})

describe('order', () => {
  const rows = [{ v: 3 }, { v: null }, { v: 1 }, { v: Number.NaN }, { v: 2 }]
  const value = (row: { v: number | null }) => row.v
  test('goes up, down and back to the served order', () => {
    const up = nextSort(null, 'symbol')
    const down = nextSort(up, 'symbol')
    expect([up, down, nextSort(down, 'symbol')]).toEqual([{ column: 'symbol', direction: 'asc' }, { column: 'symbol', direction: 'desc' }, null])
    expect(nextSort(down, 'name')).toEqual({ column: 'name', direction: 'asc' })
  })
  test('goes to the URL and back, for a column that can be sorted', () => {
    const params = (sort: string) => new URLSearchParams({ sort })
    for (const sort of [{ column: 'symbol', direction: 'asc' }, { column: 'symbol', direction: 'desc' }] as const) expect(readSort(params(writeSort(sort)!), ['symbol'])).toEqual(sort)
    expect(readSort(params('-reason'), ['symbol'])).toBeNull()
    expect(writeSort(null)).toBeNull()
  })
  test('keeps unknown values at the end in both directions', () => {
    expect(sortRows(rows, { column: 'v', direction: 'asc' }, value).map(value)).toEqual([1, 2, 3, null, Number.NaN])
    expect(sortRows(rows, { column: 'v', direction: 'desc' }, value).map(value)).toEqual([3, 2, 1, null, Number.NaN])
    expect(sortRows(rows, null, value)).toEqual(rows)
  })
})

describe('groups', () => {
  const groups = [{ key: 'a', label: 'Needs attention' }, { key: 'b', label: 'Ran' }, { key: 'c', label: 'Off' }]
  const rows = [{ id: 1, group: 'b' }, { id: 2, group: 'a' }, { id: 3, group: 'new' }, { id: 4 }]
  test('no row is lost, whatever its group', () => {
    const grouped = groupRows(groups, rows, rows)
    expect(grouped.map(({ group, rows: own }) => [group?.label, own.map(row => row.id)])).toEqual([['Needs attention', [2]], ['Ran', [1]], ['new', [3]], ['Not grouped', [4]]])
  })
  test('a filtered group keeps its real total', () => {
    const all = [...rows, { id: 5, group: 'b' }]
    expect(groupRows(groups, [rows[0]], all)).toEqual([{ group: groups[1], rows: [rows[0]], total: 2 }])
  })
})

test('the arrows stop at both ends', () => {
  const keys = ['a', 'b', 'c']
  expect(['ArrowDown', 'ArrowUp', 'Home', 'End', 'x'].map(key => rowAfterKey(keys, 'b', key))).toEqual(['c', 'a', 'a', 'c', null])
  expect([rowAfterKey(keys, 'a', 'ArrowUp'), rowAfterKey(keys, 'c', 'ArrowDown'), rowAfterKey(keys, 'a', 'Home'), rowAfterKey(keys, 'gone', 'ArrowDown')]).toEqual([null, null, null, null])
})

test('one row takes the Tab: the last used, the selected, the first', () => {
  expect([tabStop(['a', 'b'], 'b', 'a'), tabStop(['a', 'b'], 'gone', 'b'), tabStop(['a', 'b'], null, 'gone'), tabStop([], null, null)]).toEqual(['b', 'b', 'a', null])
})

describe('pages', () => {
  test('by offset', () => {
    expect(offsetPage({ offset: 0, limit: 25, count: 25, total: 412 })).toEqual({ range: '1–25', page: 1, pages: 17, previous: null, next: 25, mayHaveMore: false, pastEnd: false })
    expect(offsetPage({ offset: 400, limit: 25, count: 12, total: 412 })).toMatchObject({ range: '401–412', page: 17, previous: 375, next: null })
  })
  test('without a total, or with one that contradicts the page, a full page may have more', () => {
    for (const total of [null, 3]) expect(offsetPage({ offset: 0, limit: 25, count: 25, total })).toMatchObject({ pages: null, next: 25, mayHaveMore: true })
    expect(offsetPage({ offset: 25, limit: 25, count: 4, total: null })).toMatchObject({ next: null, mayHaveMore: false })
  })
  test('past the end there is a way back', () => {
    expect(offsetPage({ offset: 500, limit: 25, count: 0, total: 412 })).toMatchObject({ range: null, pastEnd: true, previous: 400, next: null })
    expect(offsetPage({ offset: 425, limit: 25, count: 0, total: 425 })).toMatchObject({ pastEnd: true, previous: 400 })
    expect(offsetPage({ offset: 75, limit: 25, count: 0, total: 0 })).toMatchObject({ range: null, pastEnd: true, previous: 0, next: null })
    expect(offsetPage({ offset: 0, limit: 25, count: 0, total: 0 })).toMatchObject({ pastEnd: false, previous: null })
    expect(offsetPage({ offset: 50, limit: 25, count: 0, total: null })).toMatchObject({ pastEnd: false, previous: 25 })
  })
  test('the URL is read without trusting it', () => {
    expect([readOffset('50'), readOffset('-1'), readOffset('1e3'), readOffset(undefined), readOffset(['25', '50'])]).toEqual([50, 0, 0, 0, 25])
    expect([readCursor(['a', 'b']), readCursor('a'), readCursor(undefined), readCursor([])]).toEqual(['b', 'a', null, null])
  })
})

test('a query keeps what did not change', () => {
  expect(changedSearch('?q=eu&selected=a', { selected: 'b.c', cursor: ['x', 'y'], q: null })).toBe('?selected=b.c&cursor=x&cursor=y')
  expect(changedSearch('?q=eu', { q: null })).toBe('')
})
