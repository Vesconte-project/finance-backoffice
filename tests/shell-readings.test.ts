import assert from 'node:assert/strict'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { SOURCE_KEYS, type EvidenceSource, type OpsPipelines } from '../lib/answers/ops-pipelines'
import type { LayoutData } from '../components/shell/ShellContext'
import ShellReadings from '../components/shell/ShellReadings'
import { awaitedSources, shellReadings, SHELL_WAIT_MS } from '../lib/ops/shell-readings'
import { pipelineSources } from '../lib/ops/sources'

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

const NOW = new Date('2026-12-22T09:02:00Z')
const PATHS = ['/v1/admin/ops/pipelines', '/v1/admin/tickers/requests', '/v1/admin/analyst/data-ops/rebuild-jobs']
const ALL = ['backoffice.access', ...PATHS.map(path => `GET ${path}`)]
const failedJob = { job_id: 'job-1', status: 'failed', created_at: '2026-12-21T09:00:00Z' }

let answers: Record<string, () => Response | Promise<Response>>
let calls: string[]
beforeEach(() => {
  calls = []
  answers = { '/v1/admin/me': () => Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions: ALL }) }
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname !== '/v1/admin/me') calls.push(url.pathname + url.search)
    return answers[url.pathname]?.() ?? Response.json({ detail: 'x' }, { status: 503 })
  })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const said = async (permissions = ALL) => (await shellReadings(permissions, NOW)).sources.map(({ label, state }) => `${label} ${state}`)

test('each source fails alone, with no number and the reason in the bar', async () => {
  answers[PATHS[0]] = () => Response.json({ detail: 'Not Found' }, { status: 404 })
  answers[PATHS[2]] = () => Response.json({ jobs: [failedJob] })
  const { counts, sources } = await shellReadings(ALL, NOW)
  assert.deepEqual(counts, { '/operations': null, '/universe/requests': null, '/data/jobs': { problems: 1, problemsIsMinimum: false } })
  assert.deepEqual(sources.map(({ label, state }) => `${label} ${state}`), ['Pipelines not_served', 'Requests unavailable', 'Jobs answered'])
  assert.deepEqual(calls.sort(), [`${PATHS[2]}?limit=100`, PATHS[0], `${PATHS[1]}?status=pending_validation&limit=200`].sort())
})

test('the shell gets the counts, the sources and the clock of the layout', async () => {
  answers[PATHS[2]] = () => Response.json({ jobs: [failedJob] })
  const { readings }: Parameters<typeof LayoutData>[0] = (await ShellReadings({ permissions: ALL, now: NOW.toISOString() })).props
  assert.deepEqual(readings.counts, { '/operations': null, '/universe/requests': null, '/data/jobs': { problems: 1, problemsIsMinimum: false } })
  assert.deepEqual(readings.sources.map(({ label, state }) => `${label} ${state}`), ['Pipelines unavailable', 'Requests unavailable', 'Jobs answered'])
  assert.equal(readings.at, NOW.toISOString())
})

test('an answer that cannot be read is not an empty one', async () => {
  for (const path of PATHS) answers[path] = () => Response.json({ jobs: null, items: null, pipelines: [] })
  assert.deepEqual(Object.values((await shellReadings(ALL, NOW)).counts), [null, null, null])
  assert.deepEqual(await said(), ['Pipelines unavailable', 'Requests unavailable', 'Jobs unavailable'])
})

test('nothing is asked without its permission', async () => {
  assert.deepEqual(await said(['backoffice.access']), ['Pipelines no_permission', 'Requests no_permission', 'Jobs no_permission'])
  assert.deepEqual(calls, [])
  assert.deepEqual(awaitedSources(['backoffice.access', `GET ${PATHS[2]}`]).map(({ label, state }) => `${label} ${state}`), ['Jobs reading'])
})

test('a refused or ended session is a source not read, never a failure of the shell', async () => {
  for (const path of PATHS) answers[path] = () => Response.json({}, { status: 401 })
  assert.deepEqual(await said(), ['Pipelines unavailable', 'Requests unavailable', 'Jobs unavailable'])
})

test('the shell stops waiting for a slow source and keeps the others', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  answers[PATHS[0]] = () => new Promise<Response>(() => {})
  answers[PATHS[2]] = () => Response.json({ jobs: [] })
  const readings = said()
  await vi.advanceTimersByTimeAsync(SHELL_WAIT_MS)
  assert.deepEqual(await readings, ['Pipelines unavailable', 'Requests unavailable', 'Jobs answered'])
  assert.equal(vi.getTimerCount(), 0)
})

test('the bar gives the times of the sources, and a calendar source only when it is missing', () => {
  const at = '2026-12-22T09:01:00Z', ok: EvidenceSource = { status: 'ok', observed_at: at, error_code: null }
  const read = (changes: Partial<OpsPipelines['sources']>) => pipelineSources({ state: 'ok', data: { sources: { ...Object.fromEntries(SOURCE_KEYS.map(key => [key, ok])), ...changes } } as OpsPipelines })
    .map(({ label, state, readAt, answer }) => { assert.equal(answer, 'pipelines'); return `${label} ${state} ${readAt === null ? '-' : 'at'}` })
  assert.deepEqual(read({}), ['Prefect read at', 'Receipts read at', 'Builds read at', 'Sessions read at', 'Host read at'])
  assert.deepEqual(read({ prefect: { ...ok, status: 'partial' }, source_runs: { ...ok, observed_at: null }, host_monitor: { ...ok, status: 'unavailable' }, watermarks: { ...ok, status: 'new-word' } }),
    ['Prefect partial at', 'Receipts unavailable -', 'Builds read at', 'Sessions read at', 'Host unavailable at', 'Data dates unavailable at'])
  // Not sent yet, read, and failed.
  assert.deepEqual(read({ research_dataset: undefined }), read({}))
  assert.deepEqual(read({ research_dataset: ok }), read({}))
  assert.deepEqual(read({ research_dataset: { status: 'unavailable', observed_at: null, error_code: 'timeout' } }).slice(5), ['Research unavailable -'])
  assert.deepEqual(read({ research_dataset: { ...ok, status: 'partial' } }).slice(5), ['Research partial at'])
})
