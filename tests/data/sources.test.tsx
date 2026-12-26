// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SourcesPage from '@/app/(admin)/data/sources/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import { OPERATIONS, permittedOperations } from '@/lib/admin-api/operations'

// Answers of the backend in their real shape. The register writes its own texts, so these are invented.
type Sample = Record<string, unknown>
const PATH = '/v1/admin/data-control/sources'
const LONG = 'A very long text of the register that goes on '.repeat(12).trim()

const NO_RIGHT = { display: null, storage: null, models: null, evidence: null, checked_on: null }
const right = (fields: Sample = {}) => ({ status: 'ok', display: 'internal', storage: 'not_checked', models: 'not_checked', evidence: null, checked_on: null, ...fields })
const source = (id: string, fields: Sample = {}) => ({ id, name: `Source ${id}`, url: `https://${id}.fixture.invalid`, cost: `Cost of ${id}`, last_resort: false, ended_on: null, right: right(), ...fields })
const newest = (fields: Sample = {}) => ({ status: 'ok', date: '2026-12-24', checked_at: '2026-12-24T23:41:07Z', lines: 4, late: 0, ...fields })
const unread = (status: string) => ({ status, date: null, checked_at: null, lines: null, late: null })
const row = (id: string, fields: Sample = {}) => ({
  id, origin: 'register', name: `Kind ${id}`, markets: ['*'], fields: `Fields of ${id}`, standing: 'free', sources: ['open'], how: null, since: null, next: null, newest: newest(),
  feeds_site: `Site of ${id}`, feeds_models: null, candidates: [], none_known: null, ...fields,
})
const free = row('free', { newest: unread('not_measured') })
const last = row('last', { standing: 'last_resort', sources: ['last'], feeds_models: 'Models of last', candidates: [{ source: 'next', missing: 'What next lacks' }] })
const missing = row('missing', { standing: 'missing', sources: [], newest: null, feeds_site: null, candidates: [{ source: 'open', missing: 'What open lacks' }] })
const series = row('series:open:macro', { origin: 'series', name: 'Series kind', fields: '38 lines', newest: newest({ date: '2026-11-01', lines: 38, late: 3 }), feeds_site: null })
const SOURCES = [
  source('last', { last_resort: true }), source('next', { right: { status: 'not_written', ...NO_RIGHT } }),
  source('open', { right: right({ display: 'public', storage: 'allowed', models: 'forbidden', evidence: 'The words of open', checked_on: '2026-12-23' }) }),
]

function answer(fields: Sample = {}, states: Record<string, [status: string, code: string | null]> = {}): Sample {
  return {
    generated_at: '2026-12-25T07:30:00Z', summary: { free: 2, last_resort: 1, missing: 1 }, rows: [free, last, missing, series], sources: SOURCES,
    sections: ['register', 'rights', 'freshness', 'series'].map(key => ({ key, status: states[key]?.[0] ?? 'ok', error_code: states[key]?.[1] ?? null })), ...fields,
  }
}

const { router, listeners } = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }, listeners: new Set<() => void>() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return { unstable_rethrow: () => {}, useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => window.location.search)) }
})

let served: () => Response
let calls: string[]
let phone: boolean
const serve = (body: unknown, status = 200) => { served = () => Response.json(body, { status }) }
const permissions = ['backoffice.access', ...OPERATIONS['data-control.sources'].permissions]

beforeEach(() => {
  vi.setSystemTime('2026-12-25T07:31:00Z')
  calls = []
  phone = false
  serve(answer())
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('max-width') === phone, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/v1/admin/me') return Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions })
    calls.push(url.pathname + url.search)
    return served()
  })
  for (const name of ['pushState', 'replaceState'] as const) {
    const native = History.prototype[name]
    vi.spyOn(window.history, name).mockImplementation(function (this: History, ...args) { native.apply(window.history, args); for (const listener of listeners) listener() })
  }
  window.history.replaceState(null, '', '/data/sources')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

const show = async () => render(await SourcesPage(), { wrapper: ({ children }) => <AdminPermissionsProvider operations={permittedOperations(permissions)}>{children}</AdminPermissionsProvider> })
const page = () => document.body.textContent!
const line = (name: string) => screen.getByRole('rowheader', { name: new RegExp(`^${name}`) }).closest('tr')!
const cells = (name: string) => [...line(name).children].map(cell => cell.textContent!.trim())
const panel = () => screen.getByRole('complementary', { name: 'Detail' })
const section = (title: string) => within(panel()).getByRole('heading', { name: title }).closest('section')!.textContent
const open = async (name: string) => { await userEvent.click(line(name)); return panel().textContent! }
/** One line alone, open. */
const showRow = async (fields: Sample, sources: unknown[] = SOURCES) => {
  serve(answer({ rows: [row('one', fields)], sources }))
  window.history.replaceState(null, '', '/data/sources?selected=one')
  await show()
}

test('each kind of data says its source, its standing and its newest day', async () => {
  await show()
  expect(calls).toEqual([PATH])
  expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Data', 'Source today', 'Standing', 'Since', 'Newest data'])
  expect(cells('Kind free')).toEqual(['Kind free', 'Source open', 'Free', 'From the start', 'Newest Not measured'])
  expect(cells('Kind last')).toEqual(['Kind last', 'Source last', 'Last resort', 'From the start', 'Newest Dec 24'])
  expect(cells('Kind missing')).toEqual(['Kind missing', 'None', 'Missing', 'From the start', 'Newest None'])
  expect(page()).toContain('4 kinds of data: 2 free, 1 on the last resort, 1 missing. The last resort is Source last.')
})

test('a group of economic series says how many are late, and claims nothing that nobody wrote', async () => {
  await show()
  expect(cells('Series kind')).toEqual(['Series kind 38 lines', 'Source open', 'Free', 'Not recorded', 'Newest Nov 1 3 of 38 late'])
  await open('Series kind')
  expect(section('Where it is used')).toMatch(/SiteNot recordedModelsNot recorded$/)
  expect(section('Data')).toMatch(/Late3 of 38/)
  expect(section('Data')).not.toContain('Markets')
})

test('a line with some of its data missing says how much, and to which day its data goes when that is not the newest', async () => {
  await showRow({ newest: newest({ late: 1, partial: 2, partial_date: '2026-12-20' }) })
  expect(cells('Kind one')[4]).toBe('Newest Dec 24 1 of 4 late 2 partial, data to Dec 20')
  expect(section('Data')).toMatch(/Late1 of 4Partial2 of 4, data to Dec 20$/)
  cleanup()
  await showRow({ newest: newest({ partial: 1, partial_date: '2026-12-24' }) })
  expect(cells('Kind one')[4]).toBe('Newest Dec 24 1 partial')
  expect(section('Data')).toMatch(/Partial1 of 4$/)
  cleanup()
  // One of them has no day, so the oldest is not known.
  await showRow({ newest: newest({ partial: 2, partial_date: null }) })
  expect(cells('Kind one')[4]).toBe('Newest Dec 24 2 partial')
  expect(section('Data')).toMatch(/LateNone of 4Partial2 of 4$/)
})

test('no partial line is none, and a count that is not known is not zero', async () => {
  await showRow({ newest: newest({ partial: 0, partial_date: null }) })
  expect(cells('Kind one')[4]).toBe('Newest Dec 24')
  expect(section('Data')).toMatch(/PartialNone of 4$/)
  cleanup()
  await showRow({ newest: newest({ partial: null, partial_date: null }) })
  expect(cells('Kind one')[4]).toBe('Newest Dec 24')
  expect(section('Data')).toMatch(/PartialNot known$/)
})

test('the oldest check is said when it is not the last one', async () => {
  const checks = async (oldest_checked_at: string | null, checked_at: string | null = '2026-12-24T23:41:07Z') => { cleanup(); await showRow({ newest: newest({ checked_at, oldest_checked_at }) }); return /Last checked(.*)Late/.exec(section('Data')!)![1] }
  expect(await checks('2026-12-22T06:15:00Z')).toBe('Dec 24, 23:41Oldest checkDec 22, 06:15')
  // Seconds apart, the page would write the same twice.
  expect(await checks('2026-12-24T23:41:02Z')).toBe('Dec 24, 23:41')
  expect(await checks(null)).toBe('Dec 24, 23:41Oldest checkNot recorded')
  expect(await checks(null, null)).toBe('Not recorded')
})

test.each([
  [5, '1 missing. 5 need attention. The last resort'], [1, '1 missing. 1 needs attention. The last resort'], [0, '1 missing. None needs attention. The last resort'],
  [null, '1 missing. How many need attention is not known. The last resort'], [undefined, '1 missing. The last resort'],
])('with %s kinds that need attention the top line says it', async (attention, words) => {
  serve(answer({ summary: { free: 2, last_resort: 1, missing: 1, attention } }))
  await show()
  expect(page()).toContain(words)
})

test('lines of the register that could not be read are named, and nothing is counted', async () => {
  serve(answer({ summary: null, rows: [free, series], unread_lines: ['dividends', 'splits'] }))
  await show()
  expect(page()).toContain('These lines could not be read: dividends, splits. They are not in this list, so nothing is counted.')
  expect(screen.getAllByRole('radio').map(option => option.textContent)).toEqual(['All, count not known', 'Last resort, count not known', 'Missing, count not known'])
  expect(page()).not.toMatch(/kinds of data:/)
  expect(screen.getAllByRole('rowheader')).toHaveLength(2)
  cleanup()
  serve(answer({ summary: null, unread_lines: ['dividends'] }))
  await show()
  expect(page()).toContain('This line could not be read: dividends. It is not in this list, so nothing is counted.')
  cleanup()
  serve(answer({ unread_lines: [] }))
  await show()
  expect(page()).not.toContain('could not be read')
})

test('an answer without the newer fields claims nothing about them', async () => {
  await show()
  expect(await open('Kind last')).not.toMatch(/partial|oldest/i)
  expect(page()).not.toMatch(/attention|could not be read/)
})

test.each<[string, Sample]>([
  ['a count of partial lines', { rows: [row('one', { newest: newest({ partial: -1 }) })] }], ['a day of the partial lines', { rows: [row('one', { newest: newest({ partial: 1, partial_date: 'yesterday' }) })] }],
  ['an oldest check', { rows: [row('one', { newest: newest({ oldest_checked_at: '2026-12-24' }) })] }], ['a count that needs attention', { summary: { free: 1, last_resort: 0, missing: 0, attention: '1' } }],
  ['a list of lines not read', { unread_lines: null }], ['a line not read', { unread_lines: [7] }],
])('%s in another format makes the answer unreadable', async (_name, fields) => {
  serve(answer(fields))
  await show()
  expect(page()).toContain('The answer could not be read')
})

test('the panel says what a line feeds, on which terms, and what could take its place', async () => {
  await show()
  const text = await open('Kind last')
  expect(new URLSearchParams(window.location.search).get('selected')).toBe('last')
  expect(section('Data')).toBe('DataIncludesFields of lastMarketsAll, except those with a line of their ownNewestDec 24Last checkedDec 24, 23:41LateNone of 4')
  expect(section('Where it is used')).toBe('Where it is usedSiteSite of lastModelsModels of last')
  expect(section('What could replace it')).toMatch(/SourceSource next.*Still missingWhat next lacksCostCost of next$/)
  expect(section('Terms of Source last')).toMatch(/ShowInternal onlyStoreNot checkedTrain modelsNot checkedSentenceNot recordedRead onNot recordedCostCost of last/)
  expect(text).not.toMatch(/Allowed|Next change/)
})

test('the words of the terms come with the day they were read', async () => {
  await show()
  await open('Kind free')
  expect(section('Terms of Source open')).toMatch(/ShowAllowedStoreAllowedTrain modelsForbiddenSentenceThe words of openRead onDec 23/)
  // Free, and nothing to replace.
  expect(within(panel()).queryByRole('heading', { name: 'What could replace it' })).toBeNull()
  expect(section('Where it is used')).toMatch(/ModelsNone$/)
})

test.each([['not_written', 'Not checked'], ['unavailable', 'Not read'], ['a_new_state', 'Not verified']])('terms that are %s are never allowed', async (status, word) => {
  await showRow({}, [source('open', { right: { status, ...NO_RIGHT } })])
  const terms = section('Terms of Source open')!
  expect(terms).toContain(`Show${word}Store${word}Train models${word}`)
  expect(terms).not.toMatch(/Allowed|Sentence/)
})

test('a word of the terms that is not known here is not verified', async () => {
  await showRow({}, [source('open', { right: right({ display: 'partners', storage: 'no_licence' }) })])
  expect(section('Terms of Source open')).toMatch(/ShowNot verifiedStoreNo licenceTrain modelsNot checked/)
})

test('two sources are both named, with how they share the work and the terms of each', async () => {
  await showRow({ standing: 'last_resort', sources: ['open', 'last'], how: 'How they share it' })
  expect(cells('Kind one')[1]).toBe('Source open Source last How they share it')
  expect(section('Source')).toMatch(/TodaySource open Source last HowHow they share itSinceFrom the start$/)
  expect(section('Terms of Source open')).toContain('Cost of open')
  expect(section('Terms of Source last')).toContain('Cost of last')
})

test('many sources are counted in the table and all named in the panel', async () => {
  const ids = ['a1', 'a2', 'a3', 'a4', 'a5']
  await showRow({ sources: ids }, ids.map(id => source(id)))
  expect(cells('Kind one')[1]).toBe('Source a1 Source a2 and 3 more')
  expect(section('Source')).toContain('Source a1 Source a2 Source a3 Source a4 Source a5')
})

test('a source that ended, the day of the last change and the next one are dated', async () => {
  await showRow({ since: '2026-12-01', next: { from: '2027-03-01', sources: ['next'] } }, [source('open', { ended_on: '2026-12-20' }), source('next')])
  expect(cells('Kind one')[3]).toBe('Dec 1')
  expect(section('Source')).toMatch(/SinceDec 1Next changeSource next from Mar 1, 2027$/)
  expect(section('Terms of Source open')).toMatch(/Stopped onDec 20/)
  cleanup()
  await showRow({ next: { from: '2027-03-01', sources: [] } })
  expect(section('Source')).toMatch(/Next changeNo source from Mar 1, 2027$/)
})

test('a replacement that nobody knows, and one that nobody looked for, are not the same', async () => {
  await showRow({ standing: 'last_resort', none_known: 'Why there is none' })
  expect(section('What could replace it')).toBe('What could replace itWhy there is none')
  cleanup()
  await showRow({ standing: 'missing', sources: [], newest: null })
  expect(section('What could replace it')).toBe('What could replace itNot recorded')
})

test.each([
  ['unavailable', 'Not read'], ['not_recorded', 'Not recorded'], ['not_measured', 'Not measured'], ['a_new_state', 'Not verified'],
])('a newest day that is %s says so and is never missing or zero', async (status, word) => {
  await showRow({ newest: unread(status) })
  expect(cells('Kind one').slice(2)).toEqual(['Free', 'From the start', `Newest ${word}`])
  expect(section('Data')).toMatch(new RegExp(`Newest${word}$`))
})

test('a standing that is not known here is not verified', async () => {
  await showRow({ standing: 'a_new_standing' })
  expect(cells('Kind one')[2]).toBe('Not verified')
})

test('a source that the answer does not name is not known, and a group without one is not registered', async () => {
  await showRow({ sources: ['ghost'] })
  expect(cells('Kind one')[1]).toBe('Name not known')
  expect(page()).not.toContain('ghost')
  cleanup()
  await showRow({ origin: 'series', sources: [], standing: 'missing' })
  expect(cells('Kind one')[1]).toBe('Not registered')
})

test('markets have names and never codes', async () => {
  serve(answer({ rows: [row('all', { name: 'Same kind' }), row('some', { name: 'Same kind', markets: ['XTAI', 'ROCO', 'XNGS', 'XNAS', 'US', 'ZZZZ'] })] }))
  await show()
  expect(screen.getAllByRole('rowheader').map(header => header.textContent)).toEqual(['Same kind Other markets', 'Same kind Taiwan, Taipei Exchange, Nasdaq, United States and 1 more exchange'])
  expect(page()).not.toMatch(/XTAI|ROCO|ZZZZ/)
})

test('long texts are whole in the panel', async () => {
  await showRow({ name: LONG, fields: LONG, how: LONG, sources: ['open', 'last'], feeds_site: LONG })
  expect(within(panel()).getByRole('heading', { level: 2 }).textContent).toBe(LONG)
  expect(panel().textContent!.split(LONG)).toHaveLength(5)
})

test('the filters are in the address, with their counts', async () => {
  await show()
  expect(screen.getAllByRole('radio').map(option => option.textContent)).toEqual(['All 4', 'Last resort 1', 'Missing 1'])
  await userEvent.click(screen.getByRole('radio', { name: /^Last resort/ }))
  expect(window.location.search).toBe('?standing=last_resort')
  expect(screen.getAllByRole('rowheader').map(header => header.textContent)).toEqual(['Kind last'])
  await userEvent.click(screen.getByRole('radio', { name: /^Missing/ }))
  expect(screen.getAllByRole('rowheader').map(header => header.textContent)).toEqual(['Kind missing'])
  expect(calls).toHaveLength(1)
})

test('an address opens its line, and one that does not exist says so', async () => {
  window.history.replaceState(null, '', '/data/sources?selected=series%3Aopen%3Amacro')
  await show()
  expect(within(panel()).getByRole('heading', { level: 2 }).textContent).toBe('Series kind')
  cleanup()
  window.history.replaceState(null, '', '/data/sources?selected=gone')
  await show()
  expect(panel().textContent).toContain('Not in this list')
})

test('the keyboard opens a line, moves to the next one and closes it', async () => {
  await show()
  expect(screen.getByRole('grid', { name: 'Kinds of data and their sources' })).toBeTruthy()
  line('Kind free').focus()
  await userEvent.keyboard('{Enter}')
  expect(within(panel()).getByRole('heading', { level: 2 }).textContent).toBe('Kind free')
  await userEvent.keyboard('{ArrowDown}')
  expect(document.activeElement).toBe(line('Kind last'))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(window.location.search).toBe('')
})

test('on a phone the panel takes the focus, and the values keep their labels', async () => {
  phone = true
  await show()
  await open('Kind last')
  expect(document.activeElement).toBe(within(panel()).getByRole('heading', { level: 2 }))
  expect(line('Kind last').closest('table')!.dataset.layout).toBe('card')
})

test('without the economic series the page says so and counts nothing', async () => {
  serve(answer({ summary: null, rows: [free, last, missing] }, { series: ['unavailable', 'timeout'] }))
  await show()
  expect(page()).toContain('The economic series could not be read. They are not in this list, so nothing is counted.')
  expect(screen.getAllByRole('radio').map(option => option.textContent)).toEqual(['All, count not known', 'Last resort, count not known', 'Missing, count not known'])
  expect(page()).not.toMatch(/kinds of data:/)
  expect(screen.getAllByRole('rowheader')).toHaveLength(3)
})

test('without the terms every line stays, and no term is allowed', async () => {
  serve(answer({ sources: SOURCES.map(item => ({ ...item, right: { status: 'unavailable', ...NO_RIGHT } })) }, { rights: ['unavailable', 'query_failed'] }))
  await show()
  expect(page()).toContain('The terms of the sources could not be read.')
  expect(await open('Kind free')).not.toContain('Allowed')
  expect(page()).toContain('4 kinds of data: 2 free')
  expect(page()).not.toMatch(/query_failed/)
})

test('without the newest days the sources and the standing stay', async () => {
  serve(answer({ rows: [free, { ...last, newest: unread('unavailable') }, missing, series] }, { freshness: ['unavailable', 'timeout'] }))
  await show()
  expect(page()).toContain('The newest days could not be read.')
  expect(cells('Kind last')).toEqual(['Kind last', 'Source last', 'Last resort', 'From the start', 'Newest Not read'])
})

test.each([['rights', 'No terms are written yet.'], ['freshness', 'No newest day is written yet.'], ['series', 'No economic series is written yet.']])('%s with no row was read and is not a failure', async (key, words) => {
  serve(answer({}, { [key]: ['ok', 'empty'] }))
  await show()
  expect(page()).toContain(words)
  expect(page()).not.toContain('could not be read')
})

test.each<[string, Sample, [string, string | null], string]>([
  ['not read', { rows: null, sources: null, summary: null }, ['unavailable', 'timeout'], 'The register of sources could not be read'],
  ['empty', { rows: null, sources: null, summary: null }, ['unavailable', 'empty'], 'The register of sources is empty'],
  ['empty, with empty lists', { rows: [], sources: [], summary: { free: 0, last_resort: 0, missing: 0 } }, ['ok', 'empty'], 'The register of sources is empty'],
])('a register that is %s shows no line and no count', async (_name, fields, state, words) => {
  serve(answer(fields, { register: state }))
  await show()
  expect(screen.getByRole('heading', { name: words })).toBeTruthy()
  expect(screen.queryAllByRole('rowheader')).toHaveLength(0)
  expect(page()).not.toMatch(/kinds? of data:|\b0\b|1 missing/)
})

test.each<[string, unknown, number, string]>([
  ['refused', { detail: 'x' }, 403, `GET ${PATH}`], ['down', { detail: 'x' }, 503, 'Sources could not be read'], ['not there', { detail: 'Not Found' }, 404, 'Not on this backend yet'],
  ['another answer', { available: true, rows: [] }, 200, 'The answer could not be read'], ['without its rows', answer({ rows: null }), 200, 'The answer could not be read'],
])('a backend that is %s is said in words', async (_name, body, status, words) => {
  serve(body, status)
  await show()
  expect(page()).toContain(words)
  expect(screen.queryAllByRole('rowheader')).toHaveLength(0)
})

test('an address that is not a web page is no link', async () => {
  await showRow({}, [source('open', { url: 'javascript:alert(1)' })])
  expect(within(panel()).queryByRole('link')).toBeNull()
  cleanup()
  await showRow({})
  expect(within(panel()).getByRole('link', { name: /open\.fixture\.invalid \(opens in a new tab\)/ }).getAttribute('href')).toBe('https://open.fixture.invalid')
})
