// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { createContext, startTransition, use, useLayoutEffect, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import Link from 'next/link'
import { act, cleanup, configure, getConfig, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { onRouterTransitionStart } from '@/instrumentation-client'
import DataTable from '@/components/ui/DataTable'
import ListPage from '@/components/ui/ListPage'
import Pagination from '@/components/ui/Pagination'
import PanelButton from '@/components/ui/PanelButton'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel from '@/components/ui/SidePanel'
import type { FilterSpec } from '@/lib/ui/filters'
import { widthVariables } from '@/components/ui/table-view'
import { useUrlParams } from '@/lib/ui/use-url-params'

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

// As the Link of the App Router follows a click. Outside its bundler, the tests would get the one of the Pages Router.
vi.mock('next/link', () => ({
  default: function Link({ href, prefetch, onNavigate, onClick, ...rest }: Omit<ComponentProps<'a'>, 'href'> & { href: string; prefetch?: boolean; onNavigate?: (event: { preventDefault: () => void }) => void }) {
    return (
      <a href={href} data-prefetch={prefetch} {...rest} onClick={event => {
        onClick?.(event)
        if (event.defaultPrevented || event.ctrlKey || event.metaKey) return
        event.preventDefault()
        let stopped = false
        onNavigate?.({ preventDefault: () => { stopped = true } })
        if (stopped) return
        startTransition(() => router.push(href))
      }} />
    )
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

type Method = 'pushState' | 'replaceState'

const PageRead = createContext('/operations')

/** A server that takes `ms` to answer: the address changes only with the new page, as in Next.js. */
function Slow({ ms = 400, commits = true, children }: { ms?: number; commits?: boolean; children: ReactNode }) {
  const [answer, setAnswer] = useState<Promise<{ href: string; method: Method }> | null>(null)
  const page = answer && use(answer)
  useLayoutEffect(() => {
    const go = (method: Method) => (href: string) => {
      onRouterTransitionStart()
      setAnswer(new Promise(resolve => setTimeout(() => resolve({ href, method }), ms)))
    }
    router.push.mockImplementation(go('pushState'))
    router.replace.mockImplementation(go('replaceState'))
  }, [ms])
  useLayoutEffect(() => { if (page && commits) window.history[page.method](null, '', page.href) }, [page, commits])
  return <PageRead value={page && commits ? page.href : '/operations'}>{children}</PageRead>
}

/** React's test mode does not take up a transition again when it was still waiting. Here it runs as in the browser. */
async function asInBrowser(run: () => Promise<void>) {
  const { eventWrapper, asyncWrapper } = getConfig()
  const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  configure({ eventWrapper: action => action(), asyncWrapper: action => action() })
  flag.IS_REACT_ACT_ENVIRONMENT = false
  try { await run() } finally {
    configure({ eventWrapper, asyncWrapper })
    flag.IS_REACT_ACT_ENVIRONMENT = true
  }
}

const wait = (ms: number) => act(() => new Promise(resolve => setTimeout(resolve, ms)))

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

test('a filter that uses the name of the open form keeps its value when a row is chosen', async () => {
  window.history.replaceState(null, '', '/operations?view=attention')
  const user = userEvent.setup()
  render(<List filters={{ segments: { ...FILTERS.segments!, param: 'view' } }} facets={row => ({ values: { view: ['all', row.group] } })} />)
  await user.click(rowOf('Feature build'))
  expect([params().get('view'), params().get('selected')]).toEqual(['attention', 'feature-build-daily'])
  await user.keyboard('{Escape}')
  expect(window.location.search).toBe('?view=attention')
  // The form of the list still leaves when another row is chosen.
  cleanup()
  window.history.replaceState(null, '', '/operations?view=form&selected=fx-daily')
  render(<List />)
  await user.click(rowOf('Feature build'))
  expect(window.location.search).toBe('?selected=feature-build-daily')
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
  expect(screen.getByRole('rowheader', { name: /Needs attention/ }).textContent).toBe('Needs attention 1 of 2')
  expect(screen.getByText('1 shown')).toBeTruthy()
  await waitFor(() => expect(params().get('q')).toBe('daily build'))
  expect(router.replace).not.toHaveBeenCalled()
})

test('a list without panels of its own keeps a filter called view when a row opens and closes', async () => {
  const user = userEvent.setup()
  const segments = { ...FILTERS.segments!, param: 'view' }
  window.history.replaceState(null, '', '/operations?view=attention')
  render(<List views={undefined} filters={{ ...FILTERS, segments }} facets={row => ({ text: row.name, values: { view: ['all', row.group] } })} />)
  await user.click(rowOf('Feature build'))
  await waitFor(() => expect(params().get('selected')).toBe('feature-build-daily'))
  expect(params().get('view')).toBe('attention')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(params().get('selected')).toBe(null))
  expect(params().get('view')).toBe('attention')
  expect(shownRows()).toEqual(['dataops-daily', 'feature-build-daily'])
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

test('a list can say in its own words what its filters did not find', () => {
  window.history.replaceState(null, '', '/operations?q=zzz')
  const { rerender } = render(<List />)
  expect(screen.getByRole('heading', { name: 'Nothing matches these filters' })).toBeTruthy()
  rerender(<List noMatch={{ title: 'No run matches', description: 'Only the latest runs were read.' }} />)
  expect(screen.getByRole('heading', { name: 'No run matches' })).toBeTruthy()
  expect(screen.getByText('Only the latest runs were read.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Clear filters' })).toBeTruthy()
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
  for (const clearsWhen of [null, '', '  ']) {
    rerender(<SidePanel title="Nightly sources" next={{ text: 'The run failed.', clearsWhen }} />)
    expect(panel()!.textContent).toContain('What clears it is not known.')
  }
  rerender(<SidePanel title="Nightly sources" next={{ text: 'The run failed.' }} />)
  expect(panel()!.textContent).not.toMatch(/clears/i)
})

const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name })
const TWO: FilterSpec = { selects: [
  { param: 'state', label: 'State', options: [{ value: '', label: 'Any' }, { value: 'failed', label: 'Failed' }] },
  { param: 'flow', label: 'Flow', options: [{ value: '', label: 'Any' }, { value: 'fx', label: 'fx' }] },
] }

test('a filter changed while the server reads the one before keeps both', () => asInBrowser(async () => {
  const user = userEvent.setup()
  render(<Slow><List mode="server" filters={TWO} /></Slow>)
  await user.selectOptions(select('State'), 'failed')
  await user.selectOptions(select('Flow'), 'fx')
  await waitFor(() => expect(window.location.search).toBe('?state=failed&flow=fx'))
  expect([select('State').value, select('Flow').value]).toEqual(['failed', 'fx'])
}))

test('a row opened while the server reads a filter keeps the filter', () => asInBrowser(async () => {
  const user = userEvent.setup()
  render(<Slow><List mode="server" filters={TWO} /></Slow>)
  await user.selectOptions(select('State'), 'failed')
  vi.mocked(History.prototype.pushState).mockClear()
  await user.click(rowOf('Feature build'))
  // Writing the address by hand here would cancel the read.
  expect(History.prototype.pushState).not.toHaveBeenCalled()
  await waitFor(() => expect(panel()).not.toBeNull())
  await waitFor(() => expect(Object.fromEntries(params())).toEqual({ state: 'failed', selected: 'feature-build-daily' }))
}))

test('a filter the server did not take is not shown as applied', () => asInBrowser(async () => {
  const user = userEvent.setup()
  render(<Slow commits={false}><List mode="server" filters={TWO} /></Slow>)
  await user.selectOptions(select('State'), 'failed')
  await waitFor(() => expect(select('State').value).toBe('failed'))
  await waitFor(() => expect(select('State').value).toBe(''))
  // And the next change does not bring it back.
  await user.selectOptions(select('Flow'), 'fx')
  expect(router.replace).toHaveBeenLastCalledWith('/operations?flow=fx', { scroll: false })
}))

test('an arrow and Enter right after open the page of the new row', async () => {
  window.history.replaceState(null, '', '/operations?selected=dataops-daily')
  const user = userEvent.setup()
  render(<List />)
  rowOf('Nightly sources').focus()
  await user.keyboard('{ArrowDown}{Enter}')
  expect(router.push).toHaveBeenCalledExactlyOnceWith('/pipelines/feature-build-daily')
  // Back finds the row that was open.
  expect(params().get('selected')).toBe('feature-build-daily')
  vi.mocked(History.prototype.replaceState).mockClear()
  await wait(200)
  expect(History.prototype.replaceState).not.toHaveBeenCalled()
})

test('a link clicked right after typing is not cancelled by the filter', async () => {
  const user = userEvent.setup()
  render(<><List /><a href="#away">Away</a></>)
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'fx')
  await user.click(screen.getByRole('link', { name: 'Away' }))
  expect(params().get('q')).toBe('fx')
  vi.mocked(History.prototype.replaceState).mockClear()
  await wait(350)
  expect(History.prototype.replaceState).not.toHaveBeenCalled()
})

test('typing and another filter within the wait reach the address together', async () => {
  const user = userEvent.setup()
  render(<List />)
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'daily')
  await user.selectOptions(select('Owner'), 'data-ops')
  expect(window.location.search).toBe('?q=daily&owner=data-ops')
})

test('a change still waiting is not written after the list is gone', async () => {
  function Typed() {
    const { change } = useUrlParams()
    return <button type="button" onClick={() => change({ q: 'fx' }, { mode: 'browser', wait: 200 })}>Type</button>
  }
  const { unmount } = render(<Typed />)
  act(() => screen.getByRole('button', { name: 'Type' }).click())
  unmount()
  await wait(300)
  expect(window.location.search).toBe('')
})

test('moving the open detail to another row adds one step to Back, not two', async () => {
  const user = userEvent.setup()
  render(<List />)
  vi.mocked(History.prototype.pushState).mockClear()
  await user.click(rowOf('Nightly sources'))
  await user.click(rowOf('Feature build'))
  expect(params().get('selected')).toBe('feature-build-daily')
  expect(History.prototype.pushState).toHaveBeenCalledTimes(1)
})

test('the offered row is one of the rows on screen', async () => {
  const user = userEvent.setup()
  render(<List openFirst="dataops-daily" />)
  await user.selectOptions(select('Owner'), 'feature-store')
  expect([shownRows(), panel()]).toEqual([['feature-build-daily'], null])
  await user.click(rowOf('Feature build'))
  await user.selectOptions(select('Owner'), 'data-ops')
  // The address still wins.
  expect(within(panel()!).getByRole('heading', { name: 'Feature build' })).toBeTruthy()
})

test('a page past the end says so and leads back', async () => {
  window.history.replaceState(null, '', '/operations?owner=data-ops&offset=500')
  const user = userEvent.setup()
  render(<List mode="server" rows={[]} footer={<Pagination mode="offset" offset={500} limit={25} count={0} total={412} />} />)
  expect(screen.queryByText('No pipelines')).toBeNull()
  expect(screen.queryByText('Nothing matches these filters')).toBeNull()
  expect(screen.getByRole('heading', { name: 'This page is past the end' })).toBeTruthy()
  const pages = screen.getByRole('navigation', { name: 'Pages' })
  expect(pages.textContent).toContain('Past the end of 412')
  expect(pages.textContent).not.toContain('Page 21')
  expect(within(pages).getByRole('link', { name: 'Last page' }).getAttribute('href')).toBe('/operations?owner=data-ops&offset=400')
  await user.click(screen.getByRole('button', { name: 'First page' }))
  expect(router.replace).toHaveBeenLastCalledWith('/operations?owner=data-ops', { scroll: false })
})

test('while the filters are being cleared an empty answer keeps its reason', () => asInBrowser(async () => {
  window.history.replaceState(null, '', '/operations?owner=data-ops')
  const user = userEvent.setup()
  render(<Slow><List mode="server" rows={[]} /></Slow>)
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.queryByText('No pipelines')).toBeNull()
  expect(await screen.findByText('No pipelines')).toBeTruthy()
}))

test('clearing the filters leaves the focus in the list', async () => {
  window.history.replaceState(null, '', '/operations?q=zzz')
  const user = userEvent.setup()
  render(<List />)
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Filter pipelines' }))
  cleanup()
  window.history.replaceState(null, '', '/operations?owner=feature-store')
  render(<List filters={{ selects: FILTERS.selects }} rows={[ROWS[0]]} />)
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(document.activeElement).toBe(rowOf('Nightly sources'))
})

test('a cell without a value says so, whatever its column forgot', () => {
  const values = [null, undefined, '', '  ', false, Number.NaN, 0]
  render(<DataTable caption="Values" rows={values.map((value, index) => ({ value, key: String(index) }))} rowKey={row => row.key} columns={[
    { key: 'key', label: 'Key', render: row => row.key }, { key: 'value', label: 'Value', render: row => row.value },
  ]} />)
  expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual([...Array(6).fill('Not known'), '0'])
})

test('past the end of a list that has nothing left, the page and its bar agree', () => {
  window.history.replaceState(null, '', '/operations?q=none&offset=75')
  render(<List mode="server" rows={[]} footer={<Pagination mode="offset" offset={75} limit={25} count={0} total={0} />} />)
  expect(screen.getByRole('heading', { name: 'This page is past the end' })).toBeTruthy()
  const pages = screen.getByRole('navigation', { name: 'Pages' })
  expect(pages.textContent).toBe('No rowsFirst page')
  expect(within(pages).getByRole('link', { name: 'First page' }).getAttribute('href')).toBe('/operations?q=none')
})

const step = (name: string) => screen.queryByRole('link', { name }) ?? screen.getByRole<HTMLButtonElement>('button', { name })
const waits = (name: string) => step(name).getAttribute('aria-disabled') === 'true'
const pagesOf = (total: number) => <Pagination mode="offset" offset={0} limit={3} count={3} total={total} />

test('the page steps wait while the server reads a filter', () => asInBrowser(async () => {
  const user = userEvent.setup()
  render(<Slow><List mode="server" filters={TWO} footer={pagesOf(9)} /></Slow>)
  expect(step('Next page').getAttribute('href')).toBe('/operations?offset=3')
  await user.selectOptions(select('State'), 'failed')
  await waitFor(() => expect(waits('Next page')).toBe(true))
  await user.click(step('Next page'))
  await waitFor(() => expect(window.location.search).toBe('?state=failed'))
  await waitFor(() => expect(step('Next page').getAttribute('href')).toBe('/operations?state=failed&offset=3'))
  expect(select('State').value).toBe('failed')
}))

test('the page steps wait for the text just typed', () => asInBrowser(async () => {
  const user = userEvent.setup()
  render(<Slow><List mode="server" footer={pagesOf(9)} /></Slow>)
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'abc')
  expect(router.replace).not.toHaveBeenCalled()
  expect(waits('Next page')).toBe(true)
  await user.click(step('Next page'))
  await waitFor(() => expect(step('Next page').getAttribute('href')).toBe('/operations?q=abc&offset=3'), { timeout: 2000 })
  expect([window.location.search, router.push.mock.calls]).toEqual(['?q=abc', []])
}))

test('steps by cursor wait too, and moving through the rows does not stop them', async () => {
  window.history.replaceState(null, '', '/operations?selected=dataops-daily')
  const user = userEvent.setup()
  render(<List mode="server" footer={<Pagination mode="cursor" nextCursor="c1" />} />)
  rowOf('Nightly sources').focus()
  await user.keyboard('{ArrowDown}')
  expect(step('Older').getAttribute('href')).toBe('/operations?cursor=c1')
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'a')
  expect(waits('Older')).toBe(true)
})

test('a row opened right after typing in a server list still asks the server', async () => {
  const user = userEvent.setup()
  render(<List mode="server" />)
  await user.type(screen.getByRole('textbox', { name: 'Filter pipelines' }), 'fx')
  vi.mocked(History.prototype.pushState).mockClear()
  await user.click(rowOf('Exchange rates'))
  expect(router.push).toHaveBeenCalledExactlyOnceWith('/operations?selected=fx-daily&q=fx', { scroll: false })
  expect(History.prototype.pushState).not.toHaveBeenCalled()
})

test('a list that is gone listens to no more clicks', () => {
  const added = vi.spyOn(document, 'addEventListener')
  const removed = vi.spyOn(document, 'removeEventListener')
  function Reader() { useUrlParams(); return null }
  const { unmount } = render(<Reader />)
  const clicks = added.mock.calls.filter(([type, listener]) => type === 'click' && listener.toString().includes('a[href]'))
  expect(clicks).toHaveLength(1)
  unmount()
  expect(removed.mock.calls.filter(call => call[0] === 'click' && call[1] === clicks[0][1] && call[2] === clicks[0][2])).toHaveLength(1)
})

test.each(['?q=x', '?offset=50', '?selected=fx-daily', ''])('a failed read is never an empty list, with the address "%s"', search => {
  window.history.replaceState(null, '', `/operations${search}`)
  // Rows of an older read do not show under the failure.
  render(<List mode="server" footer={pagesOf(0)} failed={<PromptPanel tone="error" label="Not read" title="Pipelines could not be read" />} />)
  expect(screen.getAllByRole('heading').map(node => node.textContent)).toEqual(['Pipelines could not be read'])
  expect(shownRows()).toEqual([])
  expect(screen.queryByRole('navigation', { name: 'Pages' })).toBeNull()
  expect(screen.getByRole('search', { name: 'Filters' })).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/0 shown|Not in this list/)
})

test('between the phone and 1440 px, what the detail covers is out of reach until it closes', async () => {
  width = 1000
  // The panel covers from 600 px. Only the segments are behind it.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
    if (this.matches('aside')) return new DOMRect(600, 40, 400, 700)
    return this.closest('[role="search"]') && !this.matches('input[type="text"], select') ? new DOMRect(700, 50, 80, 28) : new DOMRect(16, 50, 600, 28)
  })
  const user = userEvent.setup()
  render(<List />)
  const covered = () => [...document.querySelectorAll('[inert]')].map(node => node.closest('[role="search"]') !== null)
  expect(covered()).toEqual([])
  await user.click(rowOf('Feature build'))
  expect(covered().length).toBeGreaterThan(0)
  expect(covered()).not.toContain(false)
  expect(screen.getByRole('textbox', { name: 'Filter pipelines' }).closest('[inert]')).toBeNull()
  await user.keyboard('{Escape}')
  expect(covered()).toEqual([])
})

test('what the detail covers is measured again when the window changes, and only while it is open', async () => {
  width = 1000
  let edge = 600
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: Element) {
    return this.matches('aside') ? new DOMRect(edge, 40, 400, 700) : new DOMRect(this.closest('[role="search"]') ? 700 : 16, 50, 80, 28)
  })
  const added = vi.spyOn(window, 'addEventListener')
  const removed = vi.spyOn(window, 'removeEventListener')
  const user = userEvent.setup()
  render(<List />)
  await user.click(rowOf('Feature build'))
  expect(document.querySelectorAll('[inert]').length).toBeGreaterThan(0)
  edge = 900
  act(() => { window.dispatchEvent(new Event('resize')) })
  expect(document.querySelectorAll('[inert]')).toHaveLength(0)
  edge = 600
  act(() => { window.dispatchEvent(new Event('resize')) })
  expect(document.querySelectorAll('[inert]').length).toBeGreaterThan(0)
  await user.keyboard('{Escape}')
  const resize = (calls: unknown[][]) => calls.filter(([type]) => type === 'resize').map(call => call[1])
  expect(resize(added.mock.calls).length).toBeGreaterThan(0)
  expect(resize(removed.mock.calls)).toEqual(resize(added.mock.calls))
})

test('notices of a list lose their frame by their place', () => {
  render(<List notices={<PromptPanel size="line" tone="error" title="Host could not be read" />} />)
  expect(screen.getByText('Host could not be read').closest('[data-prompt]')?.parentElement?.hasAttribute('data-notices')).toBe(true)
  expect(readFileSync('components/ui/PromptPanel.module.css', 'utf8')).toMatch(/^\[data-notices\] > \.line \{\n[^}]*border/m)
})

/** The page of the list, until another one is read. It leaves together with the change of address, as in Next.js. */
function Site({ children }: { children: ReactNode }) {
  return /^\/operations(?:\?|$)/.test(use(PageRead)) ? children : <h1>Another page</h1>
}

const writes = () => [...vi.mocked(History.prototype.pushState).mock.calls, ...vi.mocked(History.prototype.replaceState).mock.calls]
const forgetWrites = () => { vi.mocked(History.prototype.pushState).mockClear(); vi.mocked(History.prototype.replaceState).mockClear() }

test.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>, () => void]>([
  ['Esc', user => user.keyboard('{Escape}'), () => expect(panel()).toBeNull()],
  ['an arrow', async user => { rowOf('Nightly sources').focus(); await user.keyboard('{ArrowDown}'); await wait(200) }, () => expect(panel()!.textContent).toContain('Feature build')],
  ['a click on a row', user => user.click(rowOf('Exchange rates')), () => expect(panel()!.textContent).toContain('Exchange rates')],
  ['a filter', user => user.selectOptions(select('Owner'), 'data-ops'), () => expect(select('Owner').value).toBe('data-ops')],
])('%s while a link is being followed shows at once and does not cancel it', (_name, act, shown) => asInBrowser(async () => {
  window.history.replaceState(null, '', '/operations?selected=dataops-daily')
  const user = userEvent.setup()
  render(<Slow ms={700}><Site><List /></Site><Link href="/operations/runs">Follow</Link></Slow>)
  await user.click(screen.getByRole('link', { name: 'Follow' }))
  forgetWrites()
  await act(user)
  await waitFor(shown)
  expect([writes(), window.location.pathname]).toEqual([[], '/operations'])
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Another page' })).toBeTruthy(), { timeout: 2000 })
  await wait(400)
  expect(window.location.pathname + window.location.search).toBe('/operations/runs')
  expect([router.push.mock.calls.length, router.replace.mock.calls.length]).toEqual([1, 0])
}))

test('a change made while a link to the same list is followed is written after it', () => asInBrowser(async () => {
  const user = userEvent.setup()
  render(<Slow><List /><Link href="/operations?owner=data-ops">Follow</Link></Slow>)
  await user.click(screen.getByRole('link', { name: 'Follow' }))
  await user.click(rowOf('Exchange rates'))
  expect(window.location.search).toBe('')
  await waitFor(() => expect(window.location.search).toBe('?owner=data-ops&selected=fx-daily'))
  // And the next one is written at once again.
  await user.keyboard('{Escape}')
  expect(window.location.search).toBe('?owner=data-ops')
}))

test.each<[string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>, Record<string, string>]>([
  ['Esc', user => user.keyboard('{Escape}'), { offset: '3' }],
  ['an arrow', async user => { rowOf('Nightly sources').focus(); await user.keyboard('{Enter}{ArrowDown}') }, { offset: '3', selected: 'feature-build-daily' }],
  ['a click on a row', user => user.click(rowOf('Feature build')), { offset: '3', selected: 'feature-build-daily' }],
])('Next and then %s still reaches the next page', (_name, act, expected) => asInBrowser(async () => {
  window.history.replaceState(null, '', '/operations?selected=dataops-daily')
  const user = userEvent.setup()
  render(<Slow><List mode="server" footer={pagesOf(9)} /></Slow>)
  await user.click(step('Next page'))
  // The page being read is said on the list, and the step cannot be taken twice.
  await waitFor(() => expect([document.querySelector('[data-work]')?.getAttribute('aria-busy'), waits('Next page')]).toEqual(['true', true]))
  forgetWrites()
  await act(user)
  await waitFor(() => expect(params().get('offset')).toBe('3'), { timeout: 2000 })
  await waitFor(() => expect(Object.fromEntries(params())).toEqual(expected), { timeout: 2000 })
  await waitFor(() => expect(waits('Next page')).toBe(false))
  // One step of Back leads to the page that was left.
  expect(History.prototype.pushState).toHaveBeenCalled()
}))

test('Next and then Esc in another panel keeps the step in Back', () => asInBrowser(async () => {
  window.history.replaceState(null, '', '/operations?view=form')
  const user = userEvent.setup()
  render(<Slow><List mode="server" footer={pagesOf(9)} /></Slow>)
  await user.click(step('Next page'))
  await user.keyboard('{Escape}')
  expect(router.push).toHaveBeenLastCalledWith('/operations?offset=3', { scroll: true })
  expect(router.replace).not.toHaveBeenCalled()
  await waitFor(() => expect(window.location.search).toBe('?offset=3'))
}))

test('a step to a new tab is left to the browser', async () => {
  const user = userEvent.setup()
  render(<List mode="server" footer={pagesOf(9)} />)
  const link = step('Next page')
  link.addEventListener('click', event => event.preventDefault())
  await user.keyboard('{Control>}')
  await user.click(link)
  await user.keyboard('{/Control}')
  expect(router.push).not.toHaveBeenCalled()
})

test('a step that is no longer possible leaves the focus on the bar of pages', () => asInBrowser(async () => {
  function Paged() {
    const offset = Number(new URLSearchParams(use(PageRead).split('?')[1]).get('offset') ?? 0)
    return <List mode="server" footer={<Pagination mode="offset" offset={offset} limit={3} count={3} total={6} />} />
  }
  const user = userEvent.setup()
  render(<Slow ms={50}><Paged /></Slow>)
  step('Next page').focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(step('Next page').hasAttribute('disabled')).toBe(true))
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('navigation', { name: 'Pages' })))
  await user.tab()
  expect(document.activeElement).toBe(step('Previous page'))
  // Someone who left meanwhile is not brought here.
  for (const leave of [() => rowOf('Feature build').focus(), () => step('Next page').blur()]) {
    cleanup()
    window.history.replaceState(null, '', '/operations')
    render(<Slow ms={50}><Paged /></Slow>)
    await user.click(step('Next page'))
    leave()
    const place = document.activeElement
    await waitFor(() => expect(step('Next page').hasAttribute('disabled')).toBe(true))
    await wait(20)
    expect(document.activeElement).toBe(place)
  }
}))

test.each([undefined, <PromptPanel key="failed" tone="error" label="Not read" title="Audit could not be read" />])('a filter clears what the cursors pinned, also when the read failed', async failed => {
  window.history.replaceState(null, '', '/operations?until=2026-12-22&cursor=a&cursor=b')
  const user = userEvent.setup()
  render(<List mode="server" filters={TWO} failed={failed} footer={<Pagination mode="cursor" nextCursor="c" pinned={{ until: '2026-12-22' }} />} />)
  await user.selectOptions(select('State'), 'failed')
  expect(router.replace).toHaveBeenLastCalledWith('/operations?state=failed', { scroll: false })
})

test('without a cursor the pinned parameter belongs to the page and a filter keeps it', async () => {
  window.history.replaceState(null, '', '/operations?until=2026-12-22')
  const user = userEvent.setup()
  render(<List mode="server" filters={TWO} footer={<Pagination mode="cursor" nextCursor="c" pinned={{ until: '2026-12-22' }} />} />)
  await user.selectOptions(select('State'), 'failed')
  expect(router.replace).toHaveBeenLastCalledWith('/operations?until=2026-12-22&state=failed', { scroll: false })
})

test('the columns with a width give way to the one that names the row', () => {
  const columns = [
    { key: 'domain', label: 'Domain', rowHeader: true }, { key: 'newest', label: 'Newest', width: 185 }, { key: 'records', label: 'Records', width: 118 },
    { key: 'source', label: 'Source', width: 168, hideBelow: 720 as const }, { key: 'needed', label: 'Needed', width: 134, hideBelow: 520 as const },
  ]
  expect(widthVariables(columns, 0)).toMatchObject({
    '--sum-full': 605, '--sum-840': 605, '--sum-720': 437, '--sum-640': 437, '--sum-520': 303, '--sum-400': 303, '--keep-full': 96, '--keep-400': 96,
  })
  // A name with its own width keeps it, and a second free column has room too.
  expect(widthVariables([{ key: 'a', label: 'A', width: 200 }, { key: 'b', label: 'B' }, { key: 'c', label: 'C', width: 80 }], 0)).toMatchObject({ '--sum-full': 80, '--keep-full': 296 })
  const { container } = render(<DataTable caption="Coverage" rows={[{ key: 'prices' }]} rowKey={row => row.key} columns={columns.map(column => ({ ...column, render: () => 'x' }))} />)
  expect([...container.querySelectorAll('col')].map(col => col.hasAttribute('data-shrinks'))).toEqual([false, true, true, true, true])
  const css = readFileSync('components/ui/DataTable.module.css', 'utf8')
  for (const step of [400, 520, 640, 720, 840, 1000, 1200]) {
    expect(css).toMatch(new RegExp(`@container data-table \\(max-width: ${step}px\\) \\{\\s*\\.table \\{\\s*--sum: var\\(--sum-${step}\\);\\s*--keep: var\\(--keep-${step}\\);`))
    expect(css).toContain(`[data-hide='${step}']`)
  }
})

test('on a card, a value with nothing beside it takes the whole line', () => {
  const column = (key: string, phone?: 'title' | 'badge' | 'start' | 'end' | 'hidden') => ({ key, label: key, phone, render: () => key })
  const alone = (columns: ReturnType<typeof column>[]) => {
    cleanup()
    const { container } = render(<DataTable caption="Cards" rows={[{ key: '1' }]} rowKey={row => row.key} columns={columns} />)
    return [...container.querySelectorAll('[data-alone]')].map(cell => cell.getAttribute('data-phone') + ' ' + cell.textContent!.split(' ').at(-1))
  }
  expect(alone([column('name', 'title'), column('state', 'badge'), column('last', 'start'), column('rows', 'end'), column('data', 'start'), column('owner', 'hidden')])).toEqual(['start data'])
  // Without a badge, the first value on the right goes beside the title.
  expect(alone([column('name', 'title'), column('last', 'start'), column('rows', 'end')])).toEqual(['start last'])
  expect(alone([column('name', 'title'), column('state', 'badge'), column('last', 'start'), column('rows', 'end')])).toEqual([])
})
