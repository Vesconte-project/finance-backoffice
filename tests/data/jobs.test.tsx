// @vitest-environment jsdom
import { type ReactElement, type ReactNode } from 'react'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import JobsPage from '@/app/(admin)/data/jobs/(list)/page'
import JobPage from '@/app/(admin)/data/jobs/[id]/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import { DRY_RUN_PERMISSION } from '@/components/data/DryRunLink'
import { locate } from '@/components/shell/navigation'
import { writeWaits } from '@/components/ui/ConfirmDialog'
import { OPERATIONS, permittedOperations } from '@/lib/admin-api/operations'
import { parseDataOpsJob } from '@/lib/data-ops-jobs'
import { copyJob, DOMAIN_OPTIONS, dryRunBody, dryRunErrors, dryRunHref, readDryRun } from '@/lib/data/dry-run'
import { canDryRun, failureLines, hasError, jobParts, jobSentence, jobTitle, jobView, mayStillRun, modeOf, targetOf, tookSeconds, withoutDataText, workerNote } from '@/lib/data/jobs'

const SENTINEL = 'SENTINEL-FREE-TEXT', NOW = '2026-12-22T09:02:00Z'
const LIST = '/v1/admin/analyst/data-ops/rebuild-jobs', WRITE = '/api/admin/data-ops.jobs.create'

type Sample = Record<string, unknown>
const scope = (type: string, fields: Sample = {}) => ({ scope_type: type, ticker: null, region: null, series_key: null, start_date: '2026-12-21', end_date: '2026-12-22', ...fields })
const params = (fields: Sample = {}) => ({ domain: 'market', mode: 'rebuild_from_start_date', dry_run: false, scope: scope('region', { region: 'eu' }), ...fields })
const job = (id: string, fields: Sample = {}) => ({
  job_id: id, status: 'completed', ticker: 'MARKET', analysis_type: 'data_ops_rebuild', created_at: '2026-12-22T07:58:00Z', started_at: '2026-12-22T07:58:00Z', finished_at: '2026-12-22T07:58:30Z',
  error_message: null, worker_job_id: 'task-1', params: params(), result: { summary: SENTINEL, metadata: { note: SENTINEL }, input: params() }, ...fields,
})
const ended = (output: Sample) => ({ summary: SENTINEL, metadata: { note: SENTINEL }, input: {}, output: { status: 'completed', domain: 'market', mode: 'rebuild_from_start_date', ...output } })
const preview = { resolved_symbols: ['MC.PA', 'SAP.DE'], start_date: '2026-12-21', end_date: '2026-12-22', chunk_count: 5, chunks: [{ note: SENTINEL }] }
const FAILED = job('failed-1', { status: 'failed', error_message: `Worker did not answer. ${SENTINEL}` })
const DRY = job('dry-1', { created_at: '2026-12-21T07:00:00Z', params: params({ dry_run: true, scope: scope('ticker', { ticker: 'MC.PA' }) }), result: ended({ dry_run: true, preview }) })
const read = (fields: Sample = {}) => parseDataOpsJob(job('j', fields))

// What a list sends to the browser: also the panels that are closed.
const { delivered } = vi.hoisted(() => ({ delivered: { panels: {} as Record<string, unknown> } }))
vi.mock('@/components/ui/ListFrame', async original => {
  const { default: ListFrame } = await original<typeof import('@/components/ui/ListFrame')>()
  return { default: (props: Parameters<typeof ListFrame>[0]) => { delivered.panels = props.panels ?? {}; return ListFrame(props) } }
})
const panelsText = () => { cleanup(); return render(<>{Object.values(delivered.panels) as ReactElement[]}</>, { wrapper: Permitted }).container.textContent! }

const { router, listeners } = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }, listeners: new Set<() => void>() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return { unstable_rethrow: () => {}, redirect: (to: string) => { throw new Error(`redirect ${to}`) }, useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => window.location.search)) }
})

let jobs: unknown[]
let list: () => Response
let detail: () => Response
let write: () => Promise<Response>
let permissions: string[]
let calls: string[]
let sent: unknown[]

beforeAll(() => {
  // jsdom has no showModal.
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { if (this.open) { this.open = false; this.dispatchEvent(new Event('close')) } }
})
beforeEach(() => {
  vi.setSystemTime(NOW)
  jobs = [FAILED, DRY]
  list = () => Response.json({ jobs })
  detail = () => Response.json(DRY)
  write = async () => Response.json({ job_id: 'dataops-new', status: 'queued' })
  permissions = ['backoffice.access', DRY_RUN_PERMISSION]
  calls = []
  sent = []
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    if (url === WRITE) { sent.push(JSON.parse(String(init?.body))); return write() }
    const { pathname, search } = new URL(url)
    if (pathname === '/v1/admin/me') return Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions })
    calls.push(pathname + search)
    return pathname === LIST ? list() : detail()
  })
  for (const name of ['pushState', 'replaceState'] as const) {
    const native = History.prototype[name]
    vi.spyOn(window.history, name).mockImplementation(function (this: History, ...args) { native.apply(window.history, args); for (const listener of listeners) listener() })
  }
})
afterEach(() => { cleanup(); writeWaits.clear(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

const Permitted = ({ children }: { children: ReactNode }) => <AdminPermissionsProvider operations={permittedOperations(permissions)}>{children}</AdminPermissionsProvider>
const show = async (page: Promise<ReactElement>) => render(await page, { wrapper: Permitted })
function showJobs(search = '') {
  window.history.replaceState(null, '', `/data/jobs${search}`)
  return show(JobsPage({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(search))) }))
}
const showJob = (id = 'dry-1') => show(JobPage({ params: Promise.resolve({ id }) }))
const rows = () => screen.getAllByRole('row').slice(1)
const panel = () => screen.getByRole('complementary', { name: 'Detail' })
const button = (name: string, inside: Pick<typeof screen, 'getByRole'> = screen) => inside.getByRole('button', { name }) as HTMLButtonElement
const FULL = '?view=new&domain=market&target=ticker&ticker=MC.PA&from=2026-12-21&to=2026-12-22'
const answer = (status: number, body: Sample = {}, headers = {}) => async () => Response.json(body, { status, headers })

// --- What is said of a job

test('the names, the target and the mode come from what the job says', () => {
  const says = (fields: Sample) => { const value = read(fields); return [jobTitle(value, NOW), modeOf(value)] }
  expect(says({})).toEqual(['Prices, Europe from Dec 21', 'Fetch again'])
  expect(says({ params: null, result: { plan: { mode: 'rebuild_from_start_date', scope: scope('region', { region: 'eu' }) }, progress: {} } })).toEqual(['Prices, Europe from Dec 21', 'Fetch again'])
  expect(says({ params: params({ domain: 'fundamentals', mode: 'wipe_rebuild', scope: scope('date_range', { start_date: null }) }) })).toEqual(['Statements, Every active ticker', 'Delete and reload'])
  expect(says({ analysis_type: 'data_ops_series_upsert', params: params({ domain: 'macro', scope: scope('series_key', { series_key: 'CPI', start_date: null }) }) })).toEqual(['Macro, CPI', 'Series update'])
  expect(says({ params: null, result: null, ticker: null })).toEqual(['Domain not recorded, target not recorded', null])
  expect(targetOf(read({ params: params({ scope: scope('region', { region: 'mars', start_date: null }) }) }), NOW)).toBe('mars')
})

test('a duration that cannot be true is not known, and a running job is measured to the reading', () => {
  expect(tookSeconds(read(), NOW)).toBe(30)
  expect(tookSeconds(read({ finished_at: '2026-12-22T07:00:00Z' }), NOW)).toBeNull()
  expect(tookSeconds(read({ finished_at: null }), NOW)).toBeNull()
  expect(tookSeconds(read({ status: 'running', started_at: '2026-12-22T08:57:00Z', finished_at: null }), NOW)).toBe(300)
})

test('a suspended ticker is never a completed job', () => {
  const suspended = read({ params: params({ scope: scope('ticker', { ticker: 'WLDE' }) }), result: ended({ status: 'suspended', dry_run: false }) })
  expect([jobView(suspended).status, jobSentence(suspended)]).toEqual(['unknown', 'No data was loaded. WLDE is suspended.'])
  expect(jobSentence(read({ result: ended({ status: 'suspended' }) }))).toBe('No data was loaded. The ticker is suspended.')
})

test('each state has its sentence, and a stale queued job is completed', () => {
  expect(['failed', 'queued', 'running', 'other'].map(status => jobSentence(read({ status })))).toEqual([
    'See what this job covers. The first attempt may still be running.', 'This job has not finished.', 'This job has not finished.', 'The state of this job is not known.'])
  const stale = read({ status: 'queued', params: null, result: ended({ dry_run: true, preview }) })
  expect([jobView(stale).label, jobSentence(stale)]).toEqual(['Completed', 'A dry run does not count rows.'])
  expect(jobSentence(read())).toBe('Completed. The number of rows is not known.')
})

test('a failed job that received no data has ended, and one of unknown state may start', () => {
  const none = read({ status: 'failed', error_message: `no_data: ${SENTINEL}` })
  expect([jobSentence(none), mayStillRun(none), mayStillRun(read({ status: 'failed' })), mayStillRun(read())]).toEqual(['See what this job covers.', false, true, false])
  expect(workerNote(read({ status: 'odd', error_message: SILENT }))).toBe('The worker did not answer in time. The job may still start.')
})

test('who asked is an internal id, and nothing else goes on', async () => {
  const id = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
  for (const [requested_by, words] of [[id, 'Requested by3f0c2b1a…3a4b'], [null, 'Requested byNot recorded'], [undefined, 'Requested byNot on this backend yet'], ['person@example.com', 'Requested byNot readable']]) {
    for (const text of await bothTexts(job('one', { requested_by }))) {
      expect(text).toContain(words)
      expect(text).not.toContain('person@')
    }
    cleanup()
  }
})

test('the parts are the ones of an ended write', () => {
  const parts = (output: Sample) => jobParts(read({ params: params({ dry_run: output.dry_run }), result: ended(output) }))
  expect(parts({ dry_run: false, preview, run_summary: { batch_results: [{}, {}, {}, {}] } })).toEqual({ done: 4, all: 5 })
  expect(parts({ dry_run: false, preview })).toEqual({ done: null, all: 5 })
  expect(parts({ dry_run: true, preview })).toBeNull()
  expect(jobParts(read({ status: 'running' }))).toBeNull()
})

// --- The form

const values = (search: string) => readDryRun(name => new URLSearchParams(search).get(name))

test('only three domains, and what the address says wrong stays empty', () => {
  expect(DOMAIN_OPTIONS.map(({ label }) => label)).toEqual(['Prices', 'Statements', 'Earnings'])
  expect(values('domain=macro&target=exchange&ticker=a/b&region=mars&from=2026-02-31&to=today')).toEqual({ domain: '', target: '', ticker: '', region: '', from: '', to: '' })
  expect(values('ticker=mc.pa')).toMatchObject({ target: 'ticker', ticker: 'MC.PA' })
  expect(values('region=eu')).toMatchObject({ target: 'region', region: 'eu' })
  expect(dryRunErrors(values(''))).toEqual({ domain: 'Choose a domain.', target: 'Choose a target.', from: 'Choose a date.', to: 'Choose a date.' })
  expect(dryRunErrors(values('domain=market&target=ticker&from=2026-12-22&to=2026-12-21'))).toEqual({ ticker: 'Enter a ticker symbol.', to: 'From must be on or before To.' })
  expect(dryRunErrors(values('domain=market&target=region&from=2026-12-21&to=2026-12-21'))).toEqual({ region: 'Choose a region.' })
})

test('the body has only the keys of its target, is always a dry run and passes the table', () => {
  const body = (target: string) => dryRunBody(values(`domain=market&target=${target}&ticker=MC.PA&region=eu&from=2026-12-21&to=2026-12-22`), NOW)
  const fixed = { domain: 'market', mode: 'rebuild_from_start_date', dry_run: true }, dates = { start_date: '2026-12-21', end_date: '2026-12-22' }
  const expected = [
    { ...fixed, requested_scope_label: 'Dry run the price repair for MC.PA?', scope: { scope_type: 'ticker', ticker: 'MC.PA', ...dates } },
    { ...fixed, requested_scope_label: 'Dry run the Europe price repair?', scope: { scope_type: 'region', region: 'eu', ...dates } },
    { ...fixed, requested_scope_label: 'Dry run the price repair for every ticker?', scope: { scope_type: 'whole_domain', ...dates } },
  ]
  expect(['ticker', 'region', 'whole'].map(body)).toEqual(expected)
  expect(() => dryRunBody(values('domain=market'), NOW)).toThrow()
  expect(DRY_RUN_PERMISSION).toBe(OPERATIONS['data-ops.jobs.create'].permissions.find(permission => permission.startsWith('POST')))
})

test('a job gives its settings, and one that only a write could repeat gives none', () => {
  expect(copyJob(read({ params: params({ scope: scope('date_range', { end_date: null }) }) }))).toEqual({ domain: 'market', target: 'whole', ticker: '', region: '', from: '2026-12-21', to: '' })
  expect(copyJob(read({ params: params({ scope: scope('region', { region: 'amer' }) }) }))).toMatchObject({ target: 'region', region: '' })
  expect(dryRunHref({ domain: 'market', ticker: '', from: '2026-12-21' }, 'j')).toBe('/data/jobs?new=1&job=j&domain=market&from=2026-12-21')
  expect(canDryRun(read())).toBe(true)
  for (const fields of [{ domain: 'macro' }, { domain: 'release-calendar' }, { mode: 'wipe_rebuild' }, { scope: scope('series_key') }]) expect(canDryRun(read({ params: params(fields) }))).toBe(false)
  expect(canDryRun(read({ analysis_type: 'data_ops_series_upsert' }))).toBe(false)
})

// --- The list

test('one request without filters, and no free text outside the panel of its job', async () => {
  jobs = [DRY, { ...FAILED, params: params({ dry_run: true }), status: 'completed', result: ended({ dry_run: true, preview }), error_message: null }, job('w', { result: ended({ dry_run: false, run_summary: { rows_written_total: 0 } }) })]
  const { container } = await showJobs()
  expect(calls).toEqual([`${LIST}?limit=300`])
  expect(container.innerHTML).not.toContain(SENTINEL)
  expect(rows().map(row => row.lastElementChild!.textContent)).toEqual(['Rows Not counted', 'Rows 0', 'Rows Not counted'])
  expect(screen.queryByRole('complementary')).toBeNull()
})

test('the first failed job opens, with its error only there', async () => {
  const { container } = await showJobs()
  expect(within(panel()).getByRole('heading', { level: 2 }).textContent).toBe('Prices, Europe from Dec 21')
  expect(panel().textContent).toContain(`Worker did not answer. ${SENTINEL}`)
  expect(container.querySelector('table')!.textContent).not.toContain(SENTINEL)
  expect(within(panel()).getByRole('link', { name: 'Open job' }).getAttribute('href')).toBe('/data/jobs/failed-1')
  expect(panel().textContent).toMatch(/WritesLive.*FromDec 21, 2026ToDec 22, 2026RegionEurope.*RowsNot known/)
})

test.each([['', ['A']], ['?selected=b', ['B']], ['?selected=c', ['C']], ['?selected=quiet', []], ['?selected=elsewhere', []], ['?view=new', []]])('at "%s" only the error of the open job is sent', async (search, sent) => {
  const said = (id: string) => ({ error_message: `ERROR-${id.toUpperCase()} ${SENTINEL}` })
  jobs = [job('quiet'), job('a', { status: 'failed', ...said('a') }), job('b', { status: 'failed', ...said('b') }), job('c', said('c'))]
  await showJobs(search)
  const text = panelsText()
  expect(text.match(/ERROR-[A-C]/g) ?? []).toEqual(sent.map(id => `ERROR-${id}`))
  expect(text.match(/The error is on the job page\./g)).toHaveLength(3 - sent.length)
})

test('a missing date is not recorded, and a dry run asks for it', async () => {
  jobs = [job('open', { params: params({ scope: scope('region', { region: 'eu', end_date: null }) }) })]
  await showJobs('?selected=open')
  expect(panel().textContent).toContain('ToNot recorded')
  expect(panel().textContent).toContain('A new dry run needs its dates.')
  await userEvent.click(button('Dry run', within(panel())))
  expect(within(panel()).getByLabelText<HTMLInputElement>('From').value).toBe('2026-12-21')
  expect(within(panel()).getByLabelText<HTMLInputElement>('To').value).toBe('')
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('300 jobs may have older ones, and 299 have none to speak of', async () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => job(`j${index}`))
  jobs = many(300)
  await showJobs()
  expect(document.body.textContent).toContain('Counts are of the newest 300. Older jobs may exist.')
  expect(rows()).toHaveLength(25)
  cleanup()
  jobs = many(299)
  await showJobs()
  expect(document.body.textContent).not.toContain('Older jobs')
  expect(document.body.textContent).toContain('A job’s state may be out of date.')
})

test('the search and the failed filter run over every job read', async () => {
  jobs = [...Array.from({ length: 30 }, (_, index) => job(`j${index}`)), DRY]
  await showJobs('?q=mc.pa')
  expect(rows()).toHaveLength(1)
  cleanup()
  await showJobs('?selected=dry-1')
  expect(rows()).toHaveLength(6)
  cleanup()
  await showJobs('?state=failed')
  expect(document.body.textContent).toContain('No failed jobsNone of the jobs read has failed.')
  cleanup()
  jobs = []
  await showJobs()
  expect(document.body.textContent).toContain('No repair jobsNo repair job was found.')
})

test('a list that was not read is not an empty list', async () => {
  const failure = async (response: () => Response) => { cleanup(); list = response; await showJobs(); return document.body.textContent! }
  const answers = [
    await failure(() => Response.json({ detail: SENTINEL }, { status: 503 })), await failure(() => Response.json({ jobs: [{}] })),
    await failure(() => Response.json({ detail: 'x' }, { status: 403 })), await failure(() => Response.json({ detail: 'x' }, { status: 429, headers: { 'Retry-After': '20' } })),
  ]
  expect(answers.map(text => /could not be read|You can’t open this page|Wait 20 seconds/.exec(text)?.[0])).toEqual(['could not be read', 'could not be read', 'You can’t open this page', 'Wait 20 seconds'])
  for (const text of answers) expect(text).not.toMatch(/SENTINEL|No repair job|All 0|Failed 0/)
})

// --- What recent jobs say, and older ones do not

const SILENT = `worker_answer_unknown: the job may still start or be running (${SENTINEL}).`
const WIPE = params({ mode: 'wipe_rebuild' })
const part = (symbols: string[], series: string[] = []) => ({ touched_symbols: symbols, touched_series: series })
const loaded = (without_data: Sample, parts: Sample[], fields: Sample = {}) => ({ without_data, batch_results: parts, ...fields })
const bothTexts = async (one: Sample) => {
  jobs = [one]
  detail = () => Response.json(one)
  await showJobs(`?selected=${one.job_id}`)
  const inPanel = panel().textContent!
  cleanup()
  await showJob(String(one.job_id))
  return [inPanel, document.body.textContent!]
}

test('a worker that did not answer in time leaves a queued job with a note, not an error', async () => {
  for (const text of await bothTexts(job('silent', { status: 'queued', started_at: null, finished_at: null, result: null, error_message: SILENT }))) {
    expect(text).toContain('Queued')
    expect(text).toContain('The worker did not answer in time. The job may still start.')
    expect(text).not.toMatch(/SENTINEL|Error|Failed|worker_answer_unknown/)
  }
  cleanup()
  // Closed in the list, its panel does not send anyone to look for an error.
  jobs = [FAILED, job('silent', { status: 'queued', error_message: SILENT })]
  await showJobs()
  expect(panelsText().match(/The error is on the job page\./g)).toBeNull()
  // The worker answered after all: the old message says nothing of a job that ended.
  expect(hasError(read({ error_message: SILENT }))).toBe(false)
  expect([workerNote(read({ error_message: SILENT })), workerNote(read({ status: 'queued' }))]).toEqual([null, null])
  expect(hasError(read({ status: 'failed', error_message: SILENT }))).toBe(true)
})

test('a job that got nothing for some says how many in the list, and which ones only on its page', async () => {
  const one = job('some', { result: ended({ dry_run: false, run_summary: { rows_written_total: 40, ...loaded({ 'MC.PA': 'price_unavailable', 'SAP.DE': SENTINEL }, [part(['MC.PA', 'SAP.DE']), part(['ASML.AS'])]) } }) })
  const [inPanel, page] = await bothTexts(one)
  expect(inPanel).toContain('No data for 2 of 3')
  expect(inPanel).not.toMatch(/MC\.PA|SENTINEL|price_unavailable/)
  expect(page).toMatch(/No data for 2 of 3.*price_unavailable.*MC\.PA.*SENTINEL-FREE-TEXT.*SAP\.DE/)
  expect(screen.getByRole('link', { name: 'MC.PA' }).getAttribute('href')).toBe('/tickers/MC.PA')
  cleanup()
  const [, series] = await bothTexts(job('series', { params: params({ domain: 'macro' }), result: ended({ dry_run: false, run_summary: { rows_written_total: 1, ...loaded({ CPI: 'empty_chunk' }, [part([], ['CPI', 'GDP'])]) } }) }))
  expect(series).toMatch(/No data for 1 of 2.*empty_chunk.*CPI/)
  expect(screen.queryByRole('link', { name: 'CPI' })).toBeNull()
})

test.each(['queued', 'running', 'paused'])('a job in %s does not say yet what it got nothing for', async status => {
  for (const text of await bothTexts(job('open', { status, finished_at: null, result: loaded({ 'MC.PA': 'price_unavailable' }, [part(['MC.PA', 'SAP.DE'])]) }))) expect(text).not.toMatch(/No data|price_unavailable/)
})

test('the total of the missing ones is not known unless the parts say it', () => {
  const says = (without_data: unknown, parts?: Sample[]) => withoutDataText(read({ status: 'failed', result: { without_data, batch_results: parts } }))
  expect(says({ A: 'x', B: 'x' })).toBe('No data for 2. The total is not known.')
  expect(says({ A: 'x', B: 'x' }, [part(['A'])])).toBe('No data for 2. The total is not known.')
  expect(says({ A: 'x' }, [part(['A', 'B']), part(['B'])])).toBe('No data for 1 of 2')
  for (const nothing of [undefined, null, {}, 'A', ['A']]) expect(says(nothing)).toBeNull()
})

test('a failed job says first that no data came and what it had deleted, and then the words of the worker', async () => {
  const one = job('lost', { status: 'failed', params: WIPE, error_message: `no_data: MC.PA (${SENTINEL})`,
    result: { ...loaded({ 'MC.PA': 'price_unavailable' }, [part(['MC.PA'])]), delete_summary: { market_price_daily: { deleted_rows_estimate: 12345 } }, rows_deleted_total: 12345, progress: { rows_deleted_total: 12345 } } })
  for (const text of await bothTexts(one)) expect(text).toMatch(/ErrorNo data was received\.12,345 rows were deleted before this failed\.no_data: MC\.PA \(SENTINEL-FREE-TEXT\)/)
  cleanup()
  // Not the job that is open: the same first line, without the words.
  jobs = [FAILED, one]
  await showJobs()
  expect(panelsText()).toContain('No data was received.12,345 rows were deleted before this failed.The error is on the job page.')
  expect(failureLines(read({ status: 'failed', result: { rows_deleted_total: 1 } }))).toEqual(['1 row was deleted before this failed.'])
  expect(failureLines(read({ result: { rows_deleted_total: 5 } }))).toEqual([])
})

test('an older job says nothing of what it does not carry', async () => {
  for (const older of [FAILED, job('halfway', { status: 'failed', error_message: 'stopped', result: { progress: { rows_deleted_total: 0 }, rows_deleted_total: 0 } })])
    for (const text of await bothTexts(older)) expect(text).not.toMatch(/No data|deleted before|did not answer in time/)
})

// --- Asking for a dry run

test('the address of the other pages opens the form and never sends', async () => {
  await expect(showJobs('?new=1&domain=market&from=2026-12-21')).rejects.toThrow('redirect /data/jobs?view=new&domain=market&from=2026-12-21')
  expect(calls).toEqual([])
  await showJobs('?view=new&domain=market&from=2026-12-21')
  expect(within(panel()).getByLabelText<HTMLSelectElement>('Domain').value).toBe('market')
  expect(panel().textContent).toMatch(/^New dry run.*WritesNothing/)
  expect(screen.queryByRole('dialog')).toBeNull()
  await userEvent.click(button('Review dry run'))
  expect(panel().textContent).toMatch(/Choose a target\..*Choose a date\./)
  expect(document.activeElement).toBe(within(panel()).getByLabelText('Target'))
  expect(sent).toEqual([])
})

test('a complete address asks at once, and Cancel or Esc sends nothing', async () => {
  await showJobs(FULL)
  const dialog = screen.getByRole('dialog', { name: 'Dry run the price repair for MC.PA?' })
  expect(dialog.textContent).toMatch(/TargetMC\.PADatesDec 21 to Dec 22WritesNothingResultThe tickers, dates and number of partsEnvironment/)
  expect(dialog.textContent).toContain('Repairs that write are not offered here.')
  expect(dialog.textContent).not.toMatch(/Fewer tickers|first attempt/)
  expect(document.activeElement).toBe(button('Cancel'))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  await vi.waitFor(() => expect(document.activeElement).toBe(button('Review dry run')))
  await userEvent.click(button('Review dry run'))
  await userEvent.click(button('Cancel'))
  expect(sent).toEqual([])
})

test('a copy of a failed job warns, and offers one ticker', async () => {
  await showJobs()
  await userEvent.click(button('Dry run', within(panel())))
  const dialog = screen.getByRole('dialog', { name: 'Dry run the Europe price repair?' })
  expect(dialog.textContent).toMatch(/Every active ticker in Europe.*The first attempt may still be running\..*Fewer tickersChoose one ticker instead\./)
  await userEvent.click(button('New dry run', within(dialog)))
  await vi.waitFor(() => expect(document.activeElement).toBe(within(panel()).getByLabelText('Ticker')))
  expect(sent).toEqual([])
})

test('two clicks send once, and the answer opens the job', async () => {
  let settle!: (response: Response) => void
  write = () => new Promise(resolve => { settle = resolve })
  await showJobs(FULL)
  await userEvent.dblClick(button('Start dry run'))
  expect(sent).toEqual([dryRunBody(values(FULL), NOW)])
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeTruthy()
  await act(async () => settle(Response.json({ job_id: 'dataops-new', status: 'failed' })))
  await vi.waitFor(() => expect(router.push.mock.calls).toEqual([['/data/jobs/dataops-new']]))
  expect(sent).toHaveLength(1)
})

test.each<[string, () => Promise<Response>]>([
  ['a lost connection', async () => { throw new TypeError('network') }], ['a 500', answer(500)], ['a 502', answer(502)],
  ['an answer that is not JSON', async () => new Response('<html>')], ['an answer without a job', answer(200, { status: 'queued' })],
])('after %s nobody knows if it was sent, and it is not sent again', async (_, response) => {
  write = response
  await showJobs(FULL)
  await userEvent.click(button('Start dry run'))
  const dialog = screen.getByRole('dialog')
  await vi.waitFor(() => expect(dialog.textContent).toContain('We don\'t know if it was sentCheck the list before starting another.'))
  expect(within(dialog).queryByRole('button', { name: 'Start dry run' })).toBeNull()
  expect(within(dialog).getByRole('link', { name: 'See repair jobs' }).getAttribute('href')).toBe('/data/jobs')
  await userEvent.click(button('Close', within(dialog)))
  expect(panel().textContent).toContain('We don’t know if it was sentCheck the list before starting another.')
  expect(screen.queryByRole('button', { name: 'Review dry run' })).toBeNull()
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('New dry run'))
  expect(sent).toHaveLength(1)
  expect(router.push).not.toHaveBeenCalled()
})

test.each<[number, Sample, string]>([
  [401, { error: 'SESSION_NOT_ACCEPTED' }, 'The backend did not accept your session. Nothing was sent.'],
  [403, {}, `Ask the owner for this permission.${DRY_RUN_PERMISSION}`], [410, { message: 'gone' }, 'This domain can’t be repaired here.'],
  [422, { message: 'end_date is too old' }, 'The backend refused these settings.end_date is too old'], [400, { message: 'Administrative request was refused.' }, 'The backend refused these settings.'],
  [422, { message: `scope_filter_required: ${SENTINEL}` }, 'The target needs a ticker, a region or dates that were not sent.'], [422, { message: `scope_filter_ignored: ${SENTINEL}` }, 'One of these settings does not go with this target.'],
  [422, { message: `scope_not_supported: ${SENTINEL}` }, 'The backend does not take this target.'], [422, { message: `scope_date_invalid: ${SENTINEL}` }, 'One of the dates is not valid.'],
  [422, { message: `scope_dates_reversed: ${SENTINEL}` }, 'The first day is after the last day.'], [409, { message: `retry_job_not_over: ${SENTINEL}` }, 'That job has not finished.'],
  [422, { message: `new_code: ${SENTINEL}` }, 'The backend refused these settings.'],
])('a %i is a refusal that says why', async (status, body, text) => {
  write = answer(status, body)
  await showJobs(FULL)
  await userEvent.click(button('Start dry run'))
  await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe(`The request was refused${status === 403 ? 'You can’t start a dry run. ' : ''}${text}`))
})

test('a job that is already repeated leads to the other one', async () => {
  const other = 'dataops-9c41e07b-5d4e-4f60-8a7b-9c0d1e2f3a4b'
  write = answer(409, { message: `retry_already_requested: ${other} repeats this job. Retry that one or create a new job.` })
  await showJobs(FULL)
  await userEvent.click(button('Start dry run'))
  await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The request was refusedAnother job already repeats this one.'))
  expect(within(screen.getByRole('dialog')).getByRole('link', { name: 'Open job' }).getAttribute('href')).toBe(`/data/jobs/${other}`)
})

test.each(['javascript:alert(1)', '9c41e07b', '../access/admins', 'dataops-9C41E07B-5d4e-4f60-8a7b-9c0d1e2f3a4b'])('%s is not the id of a job, and gives no link', async id => {
  write = answer(409, { message: `retry_already_requested: ${id} repeats this job.` })
  await showJobs(FULL)
  await userEvent.click(button('Start dry run'))
  await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The request was refusedAnother job already repeats this one.'))
  expect(within(screen.getByRole('dialog')).queryByRole('link')).toBeNull()
})

test('a second Enter opens the page of the job', async () => {
  await showJobs('?selected=dry-1')
  rows().find(row => row.textContent!.includes('MC.PA'))!.focus()
  await userEvent.keyboard('{Enter}')
  expect(router.push.mock.calls).toEqual([['/data/jobs/dry-1']])
})

test('a 429 waits before another click can send', async () => {
  write = answer(429, {}, { 'Retry-After': '20' })
  await showJobs(FULL)
  await userEvent.click(button('Start dry run'))
  await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Wait 20 seconds.'))
  expect(button('Start dry run').disabled).toBe(true)
  // The wait is of the page, not of one opening of the dialog.
  await userEvent.click(button('Cancel'))
  vi.setSystemTime('2026-12-22T09:02:05Z')
  await userEvent.click(button('Review dry run'))
  await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Wait 15 seconds.'))
  expect(button('Start dry run').disabled).toBe(true)
  // Nor of one ticker: without it the form has nothing to confirm.
  await userEvent.click(button('Cancel'))
  await userEvent.clear(screen.getByRole('textbox', { name: 'Ticker' }))
  await userEvent.type(screen.getByRole('textbox', { name: 'Ticker' }), 'NVDA')
  await userEvent.click(button('Review dry run'))
  expect([button('Start dry run').disabled, screen.getByRole('alert').textContent]).toEqual([true, 'The request was refusedWait 15 seconds.'])
  // Nor of one opening of the panel.
  cleanup()
  await showJobs(FULL)
  expect(button('Start dry run').disabled).toBe(true)
  expect(sent).toHaveLength(1)
  cleanup()
  vi.setSystemTime('2026-12-22T09:02:21Z')
  await showJobs(FULL)
  expect(button('Start dry run').disabled).toBe(false)
})

test('a 429 that does not say how long waits a minute', async () => {
  write = answer(429)
  await showJobs(FULL)
  await userEvent.click(button('Start dry run'))
  await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Wait a minute.'))
  expect(button('Start dry run').disabled).toBe(true)
  await userEvent.click(button('Cancel'))
  vi.setSystemTime('2026-12-22T09:02:05Z')
  await userEvent.click(button('Review dry run'))
  expect([button('Start dry run').disabled, screen.getByRole('alert').textContent]).toEqual([true, 'The request was refusedWait 55 seconds.'])
})

test('without the permission every way in is off and names it', async () => {
  permissions = ['backoffice.access']
  await showJobs()
  expect(document.querySelector('[data-notices]')?.textContent).toBe(`You can’t start a dry run. ${DRY_RUN_PERMISSION}`)
  expect([button('New dry run').disabled, button('Dry run', within(panel())).disabled]).toEqual([true, true])
  expect(screen.getAllByText(DRY_RUN_PERMISSION).length).toBeGreaterThan(0)
  cleanup()
  await showJobs(FULL)
  expect(panel().textContent).toContain('You can’t start a dry run')
  expect(screen.queryByRole('dialog')).toBeNull()
})

// --- One job

test('a dry run says what a repair would reach', async () => {
  const { container } = await showJob()
  expect(calls).toEqual([`${LIST}/dry-1`])
  expect(container.textContent).toMatch(/A dry run does not count rows\.It wrote nothing\.Tickers2DatesDec 21 to Dec 22, 2026Parts5/)
  expect(container.textContent).toContain('This does not check that the ticker is active or suspended.')
  expect(screen.getByRole('link', { name: 'MC.PA' }).getAttribute('href')).toBe('/tickers/MC.PA')
  expect(container.innerHTML).not.toContain(SENTINEL)
  expect(screen.getByRole('link', { name: 'Dry run' }).getAttribute('href')).toBe('/data/jobs?new=1&job=dry-1&domain=market&ticker=MC.PA&from=2026-12-21&to=2026-12-22&target=ticker')
})

test('the page of a job asks for the dates it does not have, and its id is told apart', async () => {
  const id = 'dataops-9c41e07b-61f5-423c-aa8b-56ad0c1ea161'
  detail = () => Response.json(job(id, { params: params({ scope: scope('region', { region: 'eu', end_date: null }) }) }))
  const { container } = await showJob(id)
  expect(container.textContent).toContain('A new dry run needs its dates.')
  expect(container.textContent).toContain('9c41e07b…a161')
  // The path of the shell says the same.
  expect(locate(`/data/jobs/${id}`).object).toBe('9c41e07b…a161')
  cleanup()
  detail = () => Response.json(DRY)
  expect((await showJob()).container.textContent).not.toContain('needs its dates')
})

test('what a dry run does not say is not known, and an empty list is a zero', async () => {
  detail = () => Response.json({ ...DRY, result: ended({ preview: { resolved_symbols: 'x' } }) })
  const text = (await showJob()).container.textContent!
  expect(text).toMatch(/TickersNot knownDatesNot knownPartsNot known/)
  expect(text).not.toContain('It wrote nothing.')
  cleanup()
  detail = () => Response.json({ ...DRY, result: ended({ dry_run: true, preview: { ...preview, resolved_symbols: [] } }) })
  expect((await showJob()).container.textContent).toMatch(/Tickers0.*No ticker is covered\./)
  cleanup()
  detail = () => Response.json({ ...DRY, result: ended({ dry_run: true, preview: { ...preview, resolved_symbols: Array.from({ length: 70 }, (_, index) => `T${index}`) } }) })
  await showJob()
  expect(within(screen.getByRole('list', { name: 'Tickers' })).getAllByRole('link')).toHaveLength(60)
  await userEvent.click(button('Show all 70'))
  expect(within(screen.getByRole('list', { name: 'Tickers' })).getAllByRole('link')).toHaveLength(70)
})

test('a write shows its rows and its failed parts, and a failed job its error', async () => {
  detail = () => Response.json(job('w', { result: ended({ dry_run: false, preview, run_summary: { rows_written_total: 86, batch_results: [{}, {}, {}, {}] } }) }))
  expect((await showJob('w')).container.textContent).toMatch(/The job reports 86 rows written\.Parts4 of 5\. Some parts failed\.Rows86/)
  cleanup()
  detail = () => Response.json({ ...FAILED, error_message: null })
  expect((await showJob('failed-1')).container.textContent).toMatch(/may still be running\.RowsNot knownErrorNot recorded/)
})

test('a job that does not exist, one with a wrong id and one that was not read are apart', async () => {
  detail = () => Response.json({ detail: 'Not Found' }, { status: 404 })
  expect((await showJob()).container.textContent).toContain('Job not foundNo repair job has this id.')
  cleanup()
  calls = []
  expect((await showJob('..%2Fme')).container.textContent).toContain('Job not found')
  expect(calls).toEqual([])
  cleanup()
  detail = () => Response.json({}, { status: 503 })
  expect((await showJob()).container.textContent).toContain('This job could not be read')
})
