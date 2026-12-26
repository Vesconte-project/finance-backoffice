import assert from 'node:assert/strict'
import { prerender } from 'react-dom/static'
import { afterEach, beforeEach, describe, test, vi } from 'vitest'
import { OPERATIONS } from '../lib/admin-api/operations'
import { UnavailableAnswer } from '../lib/answers/shape'
import type { BackendContract } from '../lib/backend-contract'
import { noUnitFailed } from '../lib/operations/host'
import { parseSystemState, type MonitorItem, type SystemState } from '../lib/operations/operational-state'
import { flowOptions, parseRunsPage } from '../lib/operations/runs'
import { alarmKinds, capacityText, hostOrder, isOpen, matchState, notGranted, notServed, parseConfiguration, parseWorkPools, releaseState } from '../lib/operations/system'

// Answers of the backend made up for the tests of Runs and System.

type Json = Record<string, unknown>
const NOW = '2026-12-22T09:02:00Z'
const SENTINEL = 'SENTINEL-FREE-TEXT'
const REFUSED = 'Flow run encountered an exception: ManualRunRefused: '
const SHA = 'cf84d53'.padEnd(40, '0'), OTHER_SHA = 'd753230'.padEnd(40, '0')

const run = (id: string, overrides: Json = {}): Json => ({
  id, name: `name-${id}`, deploymentName: 'dataops_release_calendar_daily/release-calendar-daily', stateType: 'COMPLETED', stateName: 'Completed',
  startTime: '2026-12-22T07:30:00Z', endTime: '2026-12-22T07:33:00Z', url: `https://prefect.vesconte.com/runs/flow-run/${id}`, ...overrides,
})
const failure = (id: string, message: string | null, overrides: Json = {}) => run(id, { stateType: 'FAILED', stateName: 'Failed', message, ...overrides })
const overview = (overrides: Json = {}): Json => ({
  uiUrl: 'https://prefect.vesconte.com', generatedAt: '2026-12-22T09:01:00Z', errors: [],
  deployments: [{ name: 'dataops_release_calendar_daily/release-calendar-daily', workPoolName: 'pool', hasSchedule: true, url: null }],
  workPools: [{ name: 'pool-a', type: 'process', status: 'READY', isPaused: false }, { name: 'pool-b', type: 'process', status: 'PAUSED', isPaused: true }],
  recentRuns: [run('r1')], recentFailures: [], scheduledRuns: [], ...overrides,
})
const titles = (overrides: Json) => parseRunsPage(overview(overrides)).notices.map(({ title }) => title)
const LATER = { recentRefusals: [], recentFailuresTruncated: false, lateRuns: [], lateRunsTruncated: false }

const section = (data: unknown, overrides: Json = {}): Json => ({ level: 'operational', status: 'observed', code: 'OBSERVED', observed_at: '2026-12-22T08:58:00Z', data, ...overrides })
const unavailable = (code: string): Json => ({ level: 'operational', status: 'unavailable', code, observed_at: null, data: null })
const alarm = (kind: string, code: string, pending = false) => ({ kind, code, utc: '2026-12-22T08:57:00Z', pending })
const release = (status: string, overrides: Json = {}) => ({ component: 'backend-api', commit_sha: SHA, request_id: 'a'.repeat(64), generation: 2, status, code: 'SOME_CODE', utc: '2026-12-22T06:30:00Z', expected_clear_at: null, deadline_at: null, ...overrides })
const component = (matches: boolean | null, overrides: Json = {}) => ({ component: 'backend-api', code: 'OBSERVED', active_sha: SHA, receipt_sha: SHA, receipt_status: 'verified', current_matches_receipt: matches, ...overrides })
const BACKUPS = { backup: { result: 'ok', utc: '2026-12-22T02:48:00Z' }, restore: { result: 'ok', utc: '2026-12-06T10:00:00Z' }, restore_matches_backup: true, maintenance: { result: 'ok', utc: '2026-12-20T04:40:00Z' }, repository_within_limit: true }
const SECTIONS = {
  components: section({ items: [component(true)] }), infra: section({ source_sha: null, helpers: [{ name: 'a', sha256: 'b' }] }, { code: 'INFRA_SOURCE_SHA_UNRECORDED' }),
  schemas: section({ items: [{ schema: 'platform', version: 29 }] }), release_requests: section({ items: [release('verified')] }), failed_units: section({ items: [] }), backups: section(BACKUPS),
  host: section({ disk_total_bytes: 201e9, disk_available_bytes: 87e9, memory_total_bytes: 0, memory_available_bytes: 0, swap_total_bytes: 4e9, swap_free_bytes: 3.6e9 }),
  monitor: section({ state_written_at: NOW, items: [alarm('disk', 'OK'), alarm('worker-memory', 'OK'), alarm('stuck-run', 'OK')] }),
}
const hostPayload = (sections: Json = {}, overrides: Json = {}, others: Json[] = []): Json =>
  ({ emitters: [...others, { emitter: 'finance-production', generated_at: '2026-12-22T08:58:00Z', fresh: true, sections: { ...SECTIONS, ...sections }, ...overrides }] })
const system = (sections: Json = {}, overrides: Json = {}): SystemState => parseSystemState(hostPayload(sections, overrides)).system!

// ---- Runs

test('a refusal is told by the whole message, and a failure that quotes one stays a failure', () => {
  const failures = [failure('a', `${REFUSED}MAINTENANCE_ACTIVE_FLOW`), failure('b', `It said: ${REFUSED}MAINTENANCE_ACTIVE_FLOW`), failure('c', 'MAINTENANCE_REPAIR_FAILED'), failure('d', `${REFUSED}MAINTENANCE_NEW_ONE`)]
  const rows = parseRunsPage(overview({ recentRuns: failures.map(({ message: _, ...rest }) => rest), recentFailures: failures })).rows
  assert.deepEqual(rows.map(({ id, group, state, refusal }) => [id, group, state.filter, refusal && (refusal.code ?? refusal.text)]),
    [['a', 'latest', 'refused', 'MAINTENANCE_ACTIVE_FLOW'], ['b', 'latest', 'failed', null], ['c', 'latest', 'failed', null], ['d', 'latest', 'refused', 'Unrecognized code']])
})

test('the outcome of the later backend decides, and brings the late runs and the refusals', () => {
  const page = parseRunsPage(overview({ ...LATER,
    recentRuns: [run('r1', { outcome: 'refused', stateType: 'FAILED', refusalCode: 'manual_daily_outside_window' }), run('r2', { outcome: 'not_started', stateType: 'SCHEDULED', startTime: null, endTime: null })],
    recentRefusals: [{ ...run('old'), refusalCode: 'MAINTENANCE_ACTIVE_FLOW' }],
    lateRuns: [{ ...run('late'), expectedStartTime: '2026-12-22T08:00:00Z', outcome: 'not_started' }, { ...run('r2'), expectedStartTime: '2026-12-22T08:30:00Z', outcome: 'not_started' }], lateRunsTruncated: true,
  }))
  assert.deepEqual(page.rows.map(({ id, group, state, expectedAt }) => [id, group, state.status.label, expectedAt]),
    [['late', 'late', 'Not started', '2026-12-22T08:00:00Z'], ['r2', 'late', 'Not started', '2026-12-22T08:30:00Z'], ['r1', 'latest', 'Refused', null], ['old', 'earlier', 'Refused', null]])
  assert.deepEqual([page.notices, page.groups[0].note], [[], 'More may exist'])
})

test('a run that started between the two readings is not late', () => {
  const page = parseRunsPage(overview({ ...LATER, recentRuns: [run('r1', { outcome: 'running', stateType: 'RUNNING', endTime: null })], lateRuns: [{ ...run('r1'), startTime: null, endTime: null, expectedStartTime: '2026-12-22T08:00:00Z', outcome: 'not_started' }] }))
  assert.deepEqual(page.rows.map(({ id, group }) => [id, group]), [['r1', 'latest']])
})

test('a run is in one group, and 50 runs or 25 failures say that more may exist', () => {
  const many = (count: number, make: (id: string) => Json, name: string) => Array.from({ length: count }, (_, index) => make(`${name}${index}`))
  const cut = parseRunsPage(overview({ recentRuns: [...many(49, id => run(id), 'r'), run('f0', { stateType: 'FAILED' })], recentFailures: many(25, id => failure(id, null), 'f') }))
  assert.deepEqual([cut.rows.length, cut.rows.filter(({ id }) => id === 'f0').length, cut.more, cut.latest], [74, 1, true, 50])
  assert.deepEqual(cut.groups.map(({ note }) => note), [undefined, 'More may exist', 'More may exist. Older than the runs above'])
  const whole = parseRunsPage(overview({ recentFailures: [failure('f', null)] }))
  assert.deepEqual([whole.more, whole.groups.map(({ note }) => note)], [false, [undefined, undefined, 'Older than the runs above']])
})

test('each list that was not read has its line, and an error that is not known leaves no empty list as proof', () => {
  const late = 'Late runs: not on this backend yet.'
  assert.deepEqual(titles({}), [late])
  assert.deepEqual(titles({ errors: [`Prefect recent runs unavailable: ${SENTINEL}`], recentRuns: [] }), ['Latest runs could not be read.', late])
  assert.deepEqual(titles({ errors: ['Prefect recent failures unavailable'] }), ['Failures could not be read.', late])
  assert.deepEqual(titles({ errors: [SENTINEL], recentRuns: [] }), ['Runs could not be confirmed.', late])
  assert.deepEqual(titles({ errors: ['Prefect work pools unavailable', 'Prefect scheduled runs unavailable', 'Expected Prefect deployment not found: a/b'] }), [late])
  assert.deepEqual(titles({ ...LATER, lateRuns: null, recentRefusals: null }), ['Refusals could not be read.', 'Late runs could not be read.'])
  for (const down of ['Prefect API unavailable', 'Prefect deployments unavailable']) assert.throws(() => parseRunsPage(overview({ errors: [`${down}: ${SENTINEL}`], deployments: [], recentRuns: [] })), UnavailableAnswer)
})

test('nothing that is free text, and no other address, leaves the reader of the runs', () => {
  const urls = ['http://prefect.vesconte.com/runs/1', 'https://prefect.invalid/runs/1', 'javascript:alert(1)']
  const page = parseRunsPage(overview({ errors: [SENTINEL], recentRuns: urls.map((url, index) => run(`r${index}`, { url })), recentFailures: [failure('f', SENTINEL)] }))
  assert.ok(!JSON.stringify(page).includes('SENTINEL'))
  assert.deepEqual(page.rows.filter(({ group }) => group === 'latest').map(({ url }) => url), [null, null, null])
})

test('the flow of a link stays a choice without a run, and an invented one does not', () => {
  const { rows } = parseRunsPage(overview())
  assert.deepEqual(flowOptions(rows, null), [{ value: 'release-calendar-daily', label: 'Release calendar' }])
  assert.deepEqual(flowOptions(rows, 'market-daily').map(({ label }) => label), ['Market prices', 'Release calendar'])
  assert.equal(flowOptions(rows, SENTINEL).length, 1)
})

// ---- System

test('the state of the server needs its own emitter, and the others are only counted', () => {
  assert.deepEqual(parseSystemState({ emitters: [] }), { system: null, others: 0 })
  assert.deepEqual(parseSystemState({ emitters: [{ emitter: 'another' }] }), { system: null, others: 1 })
  const second = parseSystemState(hostPayload({}, {}, [{ emitter: 'another' }]))
  assert.deepEqual([second.others, second.system?.generatedAt, second.system?.components.data?.length], [1, '2026-12-22T08:58:00Z', 1])
  assert.throws(() => parseSystemState(hostPayload({ release_requests: section({ items: [release('verified', { commit_sha: SENTINEL })] }) })))
})

test('no unit failed only in a whole reading that is still current', () => {
  assert.equal(noUnitFailed(system()), true)
  for (const host of [system({}, { fresh: false }), system({ failed_units: section({ items: [] }, { code: 'UNITS_TRUNCATED' }) }), system({ failed_units: unavailable('UNITS_UNREADABLE') })]) assert.equal(noUnitFailed(host), false)
})

test('an alarm is confirmed only by a code that says so', () => {
  const facts = (...items: (readonly [string, string, boolean?])[]) => alarmKinds(items.map(([kind, code, pending = false]): MonitorItem => ({ kind, code, pending, at: NOW }))).map(({ label, facts }) => [label, ...facts.map(({ status, text }) => status?.label ?? status?.status ?? text)])
  assert.deepEqual(facts(['disk', 'OK'], ['stuck-run', 'RUN_PROCESS_ABSENT'], ['stuck-run', 'RUN_HEARTBEAT_ABSENT']), [['Stuck runs', 'stuck', 'stuck_suspected'], ['Disk', 'No alarm'], ['Worker memory']])
  assert.deepEqual(facts(['disk', 'DISK_LOW', true], ['worker-memory', 'MEMORY_UNAVAILABLE'], ['stuck-run', 'A_NEW_CODE'], ['new-kind', 'OK']), [['Stuck runs', 'Alarm'], ['Disk', 'Older alert'], ['Worker memory', 'unknown'], ['Other alarm', 'No alarm']])
})

test('a release that is verified is not called installed, and a new status is not verified', () => {
  const word = (state: ReturnType<typeof releaseState>) => typeof state === 'string' ? state : `${state.status}: ${state.label ?? ''}`
  assert.deepEqual(['verified', 'superseded', 'deferred', 'failed', 'failed-rolled-back', 'a_new_one'].map(status => word(releaseState(status))), ['Verified', 'Superseded', 'queued: Deferred', 'failed: ', 'failed: Rolled back', 'unknown: '])
  const { releases, components } = system({ release_requests: section({ items: ['accepted', 'expired', 'a_new_one'].map(status => release(status)) }), components: section({ items: [component(true), component(false), component(null)] }) })
  assert.deepEqual(releases.data!.map(isOpen), [true, false, null])
  assert.deepEqual(components.data!.map(item => word(matchState(item))), ['Matches its receipt', 'failed: Does not match its receipt', 'unknown: '])
})

test('the sections with a problem come first, then the ones that are not verified', () => {
  assert.deepEqual(hostOrder(system()), ['units', 'alarms', 'recovery', 'releases', 'components'])
  assert.deepEqual(hostOrder(system({ components: section({ items: [component(false)] }), backups: unavailable('BACKUP_RECEIPT_UNREADABLE') })), ['components', 'recovery', 'units', 'alarms', 'releases'])
  assert.deepEqual(hostOrder(system({ backups: section({ ...BACKUPS, repository_within_limit: false }), monitor: section({ items: [] }) })).slice(0, 2), ['recovery', 'alarms'])
})

test('a capacity of zero or that does not add up is not known', () => {
  assert.deepEqual([capacityText({ total: 201e9, available: 87e9 }), capacityText({ total: 0, available: 0 }), capacityText({ total: 1, available: 2 }), capacityText({ total: 4e9, available: 0 })], ['87 GB of 201 GB available', null, null, '0 GB of 4 GB available'])
})

test('a deployment that is missing is named only when its name is one', () => {
  const read = parseWorkPools(overview({ errors: ['Expected Prefect deployment not found: flow_a/daily', `Expected Prefect deployment not found: ${SENTINEL}`] }))
  assert.deepEqual([read.pools?.map(({ name }) => name), read.missing, read.unnamed], [['pool-b', 'pool-a'], ['flow_a/daily'], 1])
  assert.equal(parseWorkPools(overview({ errors: ['Prefect work pools unavailable'], workPools: [] })).pools, null)
})

test('what is not served and what is not granted come from the table of the backoffice', () => {
  const all = Object.values(OPERATIONS), contract = (operations: { method: string; path: string }[]) => ({ operations }) as BackendContract
  assert.deepEqual([notServed(contract(all)), notGranted(all.flatMap(({ permissions }) => permissions))], [[], []])
  const { method, path } = OPERATIONS['ops.configuration']
  assert.deepEqual(notServed(contract(all.filter(operation => operation.path !== path))), [`${method} ${path}`])
  assert.deepEqual(notGranted(all.flatMap(({ permissions }) => permissions).filter(permission => permission !== `${method} ${path}`)), [`${method} ${path}`])
})

test('a setting without a value is not one that cannot be read', () => {
  const item = (key: string, group: string, value: unknown, unit: string | null = null) => ({ key, group, type: 'string', value, unit })
  const groups = parseConfiguration({ items: [item('release_sha', 'release', SHA), item('flag', 'feature', false), item('wait', 'limit', 86400, 'seconds'), item('nothing', 'release', null), item('text', 'release', `${SENTINEL} with spaces`), item('new', 'a_new_group', true)] })
  assert.deepEqual(groups.map(({ label, settings }) => [label, ...settings.map(({ value, set }) => set ? value : 'not set')]), [['Features', 'Off'], ['Limits', '86,400 seconds'], ['Release', SHA, 'not set', null], ['Other', 'On']])
  assert.throws(() => parseConfiguration({ items: [item('x', 'limit', {})] }))
})

// The two pages with their real readers: only the session and the backend are replaced.

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => '/operations/runs', useSearchParams: () => new URLSearchParams(address), unstable_rethrow() {} }))

type Answer = () => Response
const json = (body: unknown): Answer => () => Response.json(body)
const status = (code: number, headers?: HeadersInit): Answer => () => Response.json({ detail: SENTINEL }, { status: code, headers })
const PREFECT = '/v1/admin/ops/prefect/overview', HOST = '/v1/admin/operational-state', CONTRACT = '/v1/admin/contracts', CONFIGURATION = '/v1/admin/ops/configuration'
const operation = { operation_id: 'x', summary: SENTINEL, audience: 'a', auth: 'a', auth_notes: SENTINEL, owner: 'o', status: 's', consumers: ['c'] }
const contractOf = (operations: readonly { method: string; path: string }[]) => ({ contract_version: '2026-12-22.8', api_version: '0.1.0', path_count: 170, operation_count: operations.length, operations: operations.map(({ method, path }) => ({ ...operation, method, path })) })
let address = '', answers: Record<string, Answer>

// Each test loads the whole page again, which is slow on a busy machine.
describe('the two pages', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] })
    vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
    address = ''
    answers = {
      '/v1/admin/me': json({ user_id: '0d3f3c1e-52f3-4a0b-8a51-1f0a6e1d9c20', permissions: ['backoffice.access'] }),
      [PREFECT]: json(overview({ errors: [`Expected Prefect deployment not found: ${SENTINEL}`], recentRuns: [run('r1'), run('r2', { stateType: 'FAILED', stateName: 'Failed' })], recentFailures: [failure('r2', `${REFUSED}MAINTENANCE_ACTIVE_FLOW`), failure('old', SENTINEL)] })),
      [HOST]: json(hostPayload()), [CONTRACT]: json(contractOf(Object.values(OPERATIONS))), [CONFIGURATION]: json({ items: [{ key: 'platform_api_enabled', group: 'feature', type: 'boolean', value: true, unit: null }] }),
    }
    vi.stubGlobal('fetch', async (url: URL) => (answers[url.pathname] ?? status(503))())
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  async function html(page: 'runs' | 'system', query = '') {
    vi.resetModules()
    address = query
    const element = page === 'system' ? await (await import('@/app/(admin)/operations/system/page')).default()
      : await (await import('@/app/(admin)/operations/runs/page')).default({ searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) })
    const { prelude } = await prerender(element)
    const markup = (await new Response(prelude).text()).replaceAll('<!-- -->', '')
    assert.ok(!markup.includes('SENTINEL'), 'free text reached the page')
    return markup
  }
  const has = (markup: string, ...texts: string[]) => { for (const text of texts) assert.ok(markup.includes(text), `missing: ${text}`) }
  const hasNot = (markup: string, ...texts: string[]) => { for (const text of texts) assert.ok(!markup.includes(text), `unexpected: ${text}`) }

  test('a refused run opens with its code, and completed is not called new data', async () => {
    const page = await html('runs', 'selected=r2')
    has(page, 'Refused', 'MAINTENANCE_ACTIVE_FLOW', 'Earlier failures and refusals', 'It does not prove new data.', 'Filters apply to the runs read, not to all history.', 'Open in Prefect', 'Late runs: not on this backend yet.')
    hasNot(page, 'That run is not in the latest runs.')
    has(await html('runs', 'selected=nope'), 'That run is not in the latest runs.')
  })

  test('no running run in the list is not no running run', async () => {
    has(await html('runs', 'state=running'), 'No running run in the latest 2.', 'An older run may still be going.', 'Open Prefect')
    hasNot(await html('runs'), 'No running run')
    answers[PREFECT] = json(overview({ recentRuns: [run('r1', { stateType: 'RUNNING', endTime: null })] }))
    hasNot(await html('runs', 'state=running'), 'No running run')
    hasNot(await html('runs', 'state=running&flow=release-calendar-daily'), 'No running run')
    has(await html('runs', 'state=running&flow=macro-daily'), 'No running run of this flow in the latest 1.')
  })

  test('an empty list proves something only when it was read', async () => {
    answers[PREFECT] = json(overview({ recentRuns: [] }))
    has(await html('runs'), 'No runs returned')
    const unread: [Answer, string][] = [
      [json(overview({ errors: ['Prefect API unavailable'], deployments: [], recentRuns: [] })), 'Runs could not be read'], [json(overview({ errors: [SENTINEL], recentRuns: [] })), 'Runs could not be confirmed.'],
      [status(404), 'Not on this backend yet'], [status(403), 'You can’t open this page'], [status(429, { 'Retry-After': '60' }), 'Wait 60 seconds'], [status(503), 'Runs could not be read'], [json({}), 'The answer could not be read'],
    ]
    for (const [answer, words] of unread) {
      answers[PREFECT] = answer
      const page = await html('runs')
      has(page, words)
      hasNot(page, 'No runs returned')
    }
  })

  test('a filter without a match says how far the reading went', async () => {
    const page = await html('runs', 'state=running')
    has(page, 'No run matches', 'Only the latest runs were read.')
    hasNot(page, 'Nothing matches these filters')
    answers[PREFECT] = json(overview({ errors: ['Prefect recent runs unavailable'], recentRuns: [], recentFailures: [failure('old', null)] }))
    has(await html('runs', 'state=running'), 'No run matches', 'The latest runs were not read.')
    hasNot(await html('runs', 'state=running'), 'Only the latest runs were read.')
  })

  test('a limit and a restore that are not known are not a good or a bad one', async () => {
    const backups = async (changed: Json) => { answers[HOST] = json(hostPayload({ backups: section({ ...BACKUPS, ...changed }) })); return html('system') }
    const good = await backups({})
    has(good, 'Within limit', '16 d ago')
    hasNot(good, 'Over limit', 'Not from a recorded backup')
    const unknown = await backups({ repository_within_limit: null, restore_matches_backup: null })
    has(unknown, '16 d ago', 'Backup not known')
    hasNot(unknown, 'Within limit', 'Over limit')
    const bad = await backups({ repository_within_limit: false, restore_matches_backup: false })
    has(bad, 'Over limit', 'Not from a recorded backup')
    hasNot(bad, '16 d ago', 'Within limit')
  })

  test('work pools that were not read are not an empty list', async () => {
    answers[PREFECT] = json(overview({ errors: ['Prefect work pools unavailable'], workPools: [] }))
    const page = await html('system')
    has(page, 'Work pools could not be read.')
    hasNot(page, 'No work pools returned')
  })

  test('a setting that has a value this page cannot show is not known', async () => {
    const setting = (key: string, value: unknown) => ({ key, group: 'release', type: 'string', value, unit: null })
    answers[CONFIGURATION] = json({ items: [setting('environment', 'two words')] })
    const page = await html('system'), row = page.slice(page.indexOf('>environment<'))
    assert.match(row.slice(0, row.indexOf('</tr>')), /Not known/)
    answers[CONFIGURATION] = json({ items: [setting('environment', null)] })
    has(await html('system'), 'Not set')
  })

  test('each button that copies says whose commit it is', async () => {
    has(await html('system'), 'Copy Commit of backend-api, generation 2', 'Copy Active commit of backend-api', 'Copy Receipt commit of backend-api')
  })

  test('each source of System fails alone', async () => {
    has(await html('system'), 'None failed', '87 GB of 201 GB available', 'Verified', 'Every operation used here is served.', 'A deployment is missing', 'platform_api_enabled', 'Source commit', 'Not recorded')
    const failures: [string, string, string][] = [[HOST, 'Host state could not be read', 'None failed'], [CONTRACT, 'Backend contract could not be read', 'Every operation used here is served.'], [CONFIGURATION, 'Configuration could not be read', 'platform_api_enabled'], [PREFECT, 'Work pools could not be read', 'pool-a']]
    for (const [path, words, content] of failures) {
      const before = answers[path]
      answers[path] = status(503)
      const page = await html('system')
      has(page, words, ...failures.filter(([other]) => other !== path).map(([, , rest]) => rest))
      hasNot(page, content)
      answers[path] = before
    }
  })

  test('a server that sent nothing, an old reading and a section that failed never say that nothing failed', async () => {
    const cases: [Json, string][] = [[{ emitters: [] }, 'No host state received'], [hostPayload({}, { fresh: false, generated_at: '2026-12-22T07:40:00Z' }), 'Host last read at 07:40.'], [hostPayload({ failed_units: unavailable('UNITS_UNREADABLE') }), 'UNITS_UNREADABLE'], [hostPayload({ failed_units: section({ items: [] }, { code: 'UNITS_TRUNCATED' }) }), 'Only part was read']]
    for (const [body, words] of cases) {
      answers[HOST] = json(body)
      const page = await html('system')
      has(page, words)
      hasNot(page, 'None failed')
    }
  })

  test('the contract lists what this backend does not have, and what this person may not do', async () => {
    answers[CONTRACT] = json(contractOf([OPERATIONS['contracts.read']]))
    has(await html('system'), 'GET /v1/admin/ops/configuration', 'Not granted to you')
    hasNot(await html('system'), 'Every operation used here', 'Every permission used here')
    answers[CONTRACT] = json({ ...contractOf([OPERATIONS['contracts.read']]), operation_count: 2 })
    has(await html('system'), 'The answer could not be read.')
  })
})
