// @vitest-environment jsdom
import { useSyncExternalStore } from 'react'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import DataTable from '@/components/ui/DataTable'
import ListPage from '@/components/ui/ListPage'
import Pagination from '@/components/ui/Pagination'
import PanelButton from '@/components/ui/PanelButton'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel from '@/components/ui/SidePanel'
import type { FilterSpec } from '@/lib/ui/filters'

const { router, listeners } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  listeners: new Set<() => void>(),
}))

// The address as Next.js keeps it: useSearchParams follows pushState, replaceState and Back.
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const search = useSyncExternalStore(
      listener => { listeners.add(listener); return () => listeners.delete(listener) },
      () => window.location.search,
    )
    return new URLSearchParams(search)
  },
}))

const changed = () => { for (const listener of listeners) listener() }
const native = { pushState: History.prototype.pushState, replaceState: History.prototype.replaceState }
let width = 1440

beforeEach(() => {
  width = 1440
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      const [, side, pixels] = /(min|max)-width: (\d+)px/.exec(query) ?? []
      return side === 'min' ? width >= Number(pixels) : width <= Number(pixels)
    },
    addEventListener() {}, removeEventListener() {},
  }))
  window.history.replaceState(null, '', '/operations')
  for (const method of ['pushState', 'replaceState'] as const) {
    vi.spyOn(History.prototype, method).mockImplementation((...args) => { native[method].apply(window.history, args); changed() })
  }
  window.addEventListener('popstate', changed)
  router.replace.mockImplementation((href: string) => window.history.replaceState(null, '', href))
})

afterEach(() => {
  cleanup()
  window.removeEventListener('popstate', changed)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  router.push.mockReset()
  router.replace.mockReset()
})

type Pipeline = { key: string; name: string; owner: string; group: string; rows: number | null }

const ROWS: Pipeline[] = [
  { key: 'dataops-daily', name: 'Nightly sources', owner: 'data-ops', group: 'attention', rows: 30 },
  { key: 'feature-build-daily', name: 'Feature build', owner: 'feature-store', group: 'attention', rows: null },
  { key: 'fx-daily', name: 'Exchange rates', owner: 'data-ops', group: 'ran', rows: 9 },
]

const FILTERS: FilterSpec = {
  search: { param: 'q', label: 'Filter pipelines', placeholder: 'Name or key' },
  selects: [{ param: 'owner', label: 'Owner', options: [{ value: '', label: 'Any' }, { value: 'data-ops', label: 'data-ops' }, { value: 'feature-store', label: 'feature-store' }] }],
  segments: { param: 'show', label: 'Show', options: [{ value: 'all', label: 'All', count: 3 }, { value: 'attention', label: 'Needs attention', count: 2 }] },
}

type ListProps = Partial<Parameters<typeof ListPage<Pipeline>>[0]>

function List(props: ListProps) {
  return (
    <ListPage
      caption="Pipelines by health"
      columns={[
        { key: 'owner', label: 'Owner', width: 138, muted: true, hideBelow: 840, render: row => row.owner },
        { key: 'name', label: 'Pipeline', rowHeader: true, phone: 'title', sortable: true, sortValue: row => row.name, render: row => row.name },
        { key: 'rows', label: 'Rows', align: 'end', sortable: true, sortValue: row => row.rows, render: row => row.rows ?? 'Not known' },
      ]}
      rows={ROWS}
      rowKey={row => row.key}
      rowHref={row => `/pipelines/${row.key}`}
      groups={[{ key: 'attention', label: 'Needs attention', note: '1 failed, 1 not verified' }, { key: 'ran', label: 'Ran' }]}
      groupOf={row => row.group}
      filters={FILTERS}
      facets={row => ({ text: `${row.name} ${row.key}`, values: { owner: row.owner, show: ['all', row.group] } })}
      panel={row => <SidePanel title={row.name}><PanelButton view="form">Dry run</PanelButton></SidePanel>}
      views={{ form: <SidePanel title="New dry run"><input aria-label="Ticker" /></SidePanel> }}
      empty={<PromptPanel tone="empty" label="Empty" title="No pipelines" />}
      {...props}
    />
  )
}

const rowOf = (name: string) => screen.getByRole('rowheader', { name }).closest('tr') as HTMLElement
const shownRows = () => screen.queryAllByRole('row').filter(row => row.dataset.rowKey).map(row => row.dataset.rowKey)
const panel = () => screen.queryByRole('complementary', { name: 'Detail' })
const params = () => new URLSearchParams(window.location.search)

test('it is a real table with a caption, column headers and grouped rows', () => {
  render(<List />)
  const table = screen.getByRole('grid', { name: 'Pipelines by health' })
  expect(table.tagName).toBe('TABLE')
  expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent)).toEqual(['Owner', 'Pipeline', 'Rows'])
  expect(screen.getByRole('rowgroup', { name: 'Needs attention 2 1 failed, 1 not verified' })).toBeTruthy()
  // The group heading spans only the columns that never leave.
  const heading = screen.getByRole('rowheader', { name: /Needs attention/ }) as HTMLTableCellElement
  expect(heading.colSpan).toBe(2)
  expect(heading.nextElementSibling?.getAttribute('data-hide')).toBe('840')
})

test('the table takes one stop of the Tab key and the arrows move inside it', async () => {
  const user = userEvent.setup()
  render(<List />)
  screen.getByRole('button', { name: 'Rows' }).focus()
  await user.tab()
  expect(document.activeElement).toBe(rowOf('Nightly sources'))
  await user.keyboard('{ArrowDown}{ArrowDown}')
  expect(document.activeElement).toBe(rowOf('Exchange rates'))
  await user.keyboard('{ArrowDown}')
  expect(document.activeElement).toBe(rowOf('Exchange rates'))
  // With the panel closed the arrows only move.
  expect(window.location.search).toBe('')
  expect(screen.getAllByRole('row').filter(row => row.tabIndex === 0)).toEqual([rowOf('Exchange rates')])
  await user.tab()
  expect(shownRows()).not.toContain((document.activeElement as HTMLElement).dataset.rowKey)
})

test('Enter opens the detail, the arrows carry it along and Enter then opens the page', async () => {
  const user = userEvent.setup()
  render(<List />)
  rowOf('Nightly sources').focus()
  await user.keyboard('{Enter}')
  expect(within(panel()!).getByRole('heading', { name: 'Nightly sources' })).toBeTruthy()
  expect(params().get('selected')).toBe('dataops-daily')
  expect(router.push).not.toHaveBeenCalled()
  await user.keyboard('{ArrowDown}')
  expect(within(panel()!).getByRole('heading', { name: 'Feature build' })).toBeTruthy()
  expect(rowOf('Feature build').getAttribute('aria-selected')).toBe('true')
  await waitFor(() => expect(params().get('selected')).toBe('feature-build-daily'))
  await user.keyboard('{Enter}')
  expect(router.push).toHaveBeenCalledWith('/pipelines/feature-build-daily')
})

test('a held arrow writes the address once', async () => {
  window.history.replaceState(null, '', '/operations?selected=dataops-daily')
  const user = userEvent.setup()
  render(<List />)
  rowOf('Nightly sources').focus()
  vi.mocked(History.prototype.replaceState).mockClear()
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{ArrowDown}')
  await waitFor(() => expect(params().get('selected')).toBe('fx-daily'))
  expect(History.prototype.replaceState).toHaveBeenCalledTimes(1)
})

test('Esc and the close button give the focus back to the row', async () => {
  const user = userEvent.setup()
  render(<List />)
  await user.click(rowOf('Feature build'))
  await user.keyboard('{Escape}')
  expect([panel(), document.activeElement, window.location.search]).toEqual([null, rowOf('Feature build'), ''])
  await user.keyboard('{Enter}')
  await user.click(within(panel()!).getByRole('button', { name: 'Close panel' }))
  expect([panel(), document.activeElement]).toEqual([null, rowOf('Feature build')])
})

test('Esc in a field, with a modifier or under a dialog leaves the detail open', async () => {
  window.history.replaceState(null, '', '/operations?selected=fx-daily')
  const user = userEvent.setup()
  const { rerender } = render(<><List /><dialog open aria-label="Confirm" /></>)
  await user.keyboard('{Escape}')
  expect(panel()).not.toBeNull()
  rerender(<><List /></>)
  await user.click(screen.getByRole('textbox', { name: 'Filter pipelines' }))
  await user.keyboard('{Escape}')
  expect(panel()).not.toBeNull()
  rowOf('Exchange rates').focus()
  await user.keyboard('{Control>}{Escape}{/Control}')
  expect(panel()).not.toBeNull()
})

test('Back closes the detail a click opened', async () => {
  const user = userEvent.setup()
  render(<List />)
  await user.click(rowOf('Exchange rates'))
  expect(panel()).not.toBeNull()
  await act(async () => { window.history.back(); await new Promise(resolve => setTimeout(resolve, 50)) })
  expect([panel(), window.location.pathname]).toEqual([null, '/operations'])
})

test('from 1440 px the page may offer the first row that needs attention, until it is closed', async () => {
  const user = userEvent.setup()
  render(<List openFirst="dataops-daily" />)
  expect(within(panel()!).getByRole('heading', { name: 'Nightly sources' })).toBeTruthy()
  expect(window.location.search).toBe('')
  await user.keyboard('{Escape}')
  expect(panel()).toBeNull()
  expect(document.activeElement).toBe(rowOf('Nightly sources'))
})

test('the address wins over the offered row, and a narrower window offers nothing', () => {
  window.history.replaceState(null, '', '/operations?selected=fx-daily')
  render(<List openFirst="dataops-daily" />)
  expect(within(panel()!).getByRole('heading', { name: 'Exchange rates' })).toBeTruthy()
  cleanup()
  width = 1439
  window.history.replaceState(null, '', '/operations')
  render(<List openFirst="dataops-daily" />)
  expect(panel()).toBeNull()
})

test('a selected row that was not read says so', () => {
  window.history.replaceState(null, '', '/operations?selected=gone')
  render(<List />)
  expect(within(panel()!).getByRole('heading', { name: 'Not in this list' })).toBeTruthy()
  expect(panel()!.textContent).toContain('gone')
})

test('on the phone the detail takes the focus and the list behind it is out of reach', async () => {
  width = 390
  const user = userEvent.setup()
  render(<List />)
  await user.click(rowOf('Feature build'))
  expect(document.activeElement).toBe(within(panel()!).getByRole('heading', { name: 'Feature build' }))
  expect(rowOf('Feature build').closest('[inert]')).not.toBeNull()
  await user.click(within(panel()!).getByRole('button', { name: 'Close panel' }))
  expect(rowOf('Feature build').closest('[inert]')).toBeNull()
  expect(document.activeElement).toBe(rowOf('Feature build'))
})

test('a form of the page opens over the detail and closing it comes back', async () => {
  const user = userEvent.setup()
  render(<List />)
  await user.click(rowOf('Feature build'))
  await user.click(screen.getByRole('button', { name: 'Dry run' }))
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'New dry run' }))
  expect([params().get('view'), params().get('selected')]).toEqual(['form', 'feature-build-daily'])
  await user.click(screen.getByRole('button', { name: 'Close panel' }))
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Feature build' }))
})

test('the slash goes to the filter, except from a field', async () => {
  const user = userEvent.setup()
  render(<List />)
  rowOf('Feature build').focus()
  const field = screen.getByRole('textbox', { name: 'Filter pipelines' }) as HTMLInputElement
  await user.keyboard('{Control>}/{/Control}')
  expect(document.activeElement).not.toBe(field)
  await user.keyboard('/')
  expect([document.activeElement, field.value]).toEqual([field, ''])
  await user.keyboard('a/b')
  expect(field.value).toBe('a/b')
})

test('filters act at once, reach the address, and keep the totals honest', async () => {
  const user = userEvent.setup()
  render(<List />)
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'daily build')
  expect(shownRows()).toEqual(['feature-build-daily'])
  expect(screen.getByRole('rowheader', { name: /Needs attention/ }).textContent).toBe('Needs attention1 of 2')
  expect(screen.getByText('1 shown')).toBeTruthy()
  await waitFor(() => expect(params().get('q')).toBe('daily build'))
  expect(router.replace).not.toHaveBeenCalled()
})

test('nothing matches: the list says so and clears the filters', async () => {
  window.history.replaceState(null, '', '/operations?owner=feature-store&show=all&q=rates&selected=fx-daily')
  const user = userEvent.setup()
  render(<List />)
  expect(shownRows()).toEqual([])
  expect(screen.queryByText('No pipelines')).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(shownRows()).toHaveLength(3)
  expect(window.location.search).toBe('?selected=fx-daily')
})

test('nothing read is not the same as nothing found', () => {
  render(<List rows={[]} />)
  expect(screen.getByRole('heading', { name: 'No pipelines' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
})

test('a list read on the server asks for it again, from the first page', async () => {
  window.history.replaceState(null, '', '/operations?offset=50&selected=fx-daily&sort=name')
  const user = userEvent.setup()
  render(<List mode="server" />)
  await user.selectOptions(screen.getByRole('combobox', { name: 'Owner' }), 'data-ops')
  expect(router.replace).toHaveBeenLastCalledWith('/operations?sort=name&owner=data-ops', { scroll: false })
  // The rows come from the server: the browser does not filter them again.
  expect(shownRows()).toHaveLength(3)
  router.replace.mockClear()
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'eu')
  expect(router.replace).not.toHaveBeenCalled()
  await user.keyboard('{Enter}')
  expect(router.replace).toHaveBeenCalledExactlyOnceWith('/operations?sort=name&owner=data-ops&q=eu', { scroll: false })
})

test('a header sorts up, down and back, with unknown values last', async () => {
  const user = userEvent.setup()
  render(<List groups={undefined} />)
  const header = () => screen.getByRole('columnheader', { name: 'Rows' })
  expect(header().hasAttribute('aria-sort')).toBe(false)
  await user.click(within(header()).getByRole('button'))
  expect([header().getAttribute('aria-sort'), shownRows()]).toEqual(['ascending', ['fx-daily', 'dataops-daily', 'feature-build-daily']])
  await user.click(within(header()).getByRole('button'))
  expect([header().getAttribute('aria-sort'), shownRows(), params().get('sort')]).toEqual(['descending', ['dataops-daily', 'fx-daily', 'feature-build-daily'], '-rows'])
  await user.click(within(header()).getByRole('button'))
  expect([header().hasAttribute('aria-sort'), shownRows()[0]]).toEqual([false, 'dataops-daily'])
  expect(within(screen.getByRole('columnheader', { name: 'Owner' })).queryByRole('button')).toBeNull()
})

test('a list being read is busy and has no rows to use', () => {
  render(<List state="loading" rows={[]} />)
  expect(screen.getByRole('table', { name: 'Pipelines by health' }).getAttribute('aria-busy')).toBe('true')
  expect(screen.queryByText('No pipelines')).toBeNull()
  expect(shownRows()).toEqual([])
})

test('a table without a detail links its rows; without a page they are only text', async () => {
  const user = userEvent.setup()
  const columns = [{ key: 'name', label: 'Pipeline', render: (row: Pipeline) => row.name }]
  const { rerender } = render(<DataTable caption="Runs" columns={columns} rows={ROWS} rowKey={row => row.key} rowHref={row => `/runs/${row.key}`} />)
  const link = screen.getByRole('link', { name: 'Feature build' })
  expect([link.getAttribute('href'), link.tabIndex]).toEqual(['/runs/feature-build-daily', -1])
  rowOf('Feature build').focus()
  await user.keyboard('{Enter}')
  expect(router.push).toHaveBeenCalledWith('/runs/feature-build-daily')
  rerender(<DataTable caption="Runs" columns={columns} rows={ROWS} rowKey={row => row.key} />)
  expect(screen.getByRole('table', { name: 'Runs' })).toBeTruthy()
  expect(rowOf('Feature build').hasAttribute('tabindex')).toBe(false)
})

test('pages by offset keep the filters and leave the selection', () => {
  window.history.replaceState(null, '', '/universe?q=a&offset=25&selected=NVO')
  const { rerender } = render(<Pagination mode="offset" offset={25} limit={25} count={25} total={412} />)
  const pages = screen.getByRole('navigation', { name: 'Pages' })
  expect(pages.textContent).toContain('26–50 of 412')
  expect(screen.getByRole('link', { name: 'Previous page' }).getAttribute('href')).toBe('/universe?q=a')
  expect(screen.getByRole('link', { name: 'Next page' }).getAttribute('href')).toBe('/universe?q=a&offset=50')
  rerender(<Pagination mode="offset" offset={400} limit={25} count={12} total={412} />)
  expect((screen.getByRole('button', { name: 'Next page' }) as HTMLButtonElement).disabled).toBe(true)
  rerender(<Pagination mode="offset" offset={0} limit={25} count={25} total={null} />)
  expect(pages.textContent).toContain('1–25, total not known')
  expect(pages.textContent).toContain('More may exist')
})

test('pages by cursor remember the way back and keep the same end', () => {
  const show = (search: string, nextCursor: string | null) => {
    cleanup()
    window.history.replaceState(null, '', `/access/audit${search}`)
    render(<Pagination mode="cursor" nextCursor={nextCursor} pinned={{ to: '2026-12-22T09:00:00Z' }} />)
    return ['Newer', 'Older'].map(name => {
      const href = screen.queryByRole('link', { name })?.getAttribute('href')
      return href ? href.replace('2026-12-22T09%3A00%3A00Z', 'END') : null
    })
  }
  expect(show('', 'c1')).toEqual([null, '/access/audit?cursor=c1&to=END'])
  expect(show('?cursor=c1', 'c2')).toEqual(['/access/audit', '/access/audit?cursor=c1&cursor=c2&to=END'])
  expect(show('?cursor=c1&cursor=c2', null)).toEqual(['/access/audit?cursor=c1&to=END', null])
})

test('a list cut at a limit says that more may exist', () => {
  const { container, rerender } = render(<Pagination mode="cut" count={300} limit={300} />)
  expect(container.textContent).toBe('300 readMore may exist')
  rerender(<Pagination mode="cut" count={12} limit={300} />)
  expect(container.textContent).toBe('12 read')
})

test('the detail says what clears the problem, or that nobody knows', () => {
  const { rerender } = render(<SidePanel title="Nightly sources" status={{ status: 'failed' }} next={{ text: 'The run failed.', clearsWhen: 'A full run completes' }} />)
  expect(panel()!.textContent).toContain('Clears when a full run completes.')
  // Outside a list and without onClose there is nothing to close.
  expect(screen.queryByRole('button', { name: 'Close panel' })).toBeNull()
  rerender(<SidePanel title="Nightly sources" next={{ text: 'The run failed.', clearsWhen: null }} />)
  expect(panel()!.textContent).toContain('What clears it is not known.')
})
