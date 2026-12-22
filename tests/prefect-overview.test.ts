import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { AdminApiError } from '../lib/admin-api/upstream'
import {
  loadPrefectOverview,
  normalizePrefectOverview,
  sectionSummary,
  type PrefectSection,
} from '../lib/prefect-overview'
import {
  deploymentLastRunLabel,
  deploymentLastStateLabel,
  deploymentNextRunLabel,
  scheduledRunStateLabel,
} from '../lib/prefect-labels'

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'session-fixture' }) }))

let overviewResponse: (url: string, init?: RequestInit) => Response
beforeEach(() => {
  vi.stubEnv('BACKEND_BASE_URL', 'http://127.0.0.1:18095')
  vi.stubGlobal('fetch', async (url: URL, init?: RequestInit) => url.pathname === '/v1/admin/me'
    ? Response.json({ user_id: randomUUID(), permissions: ['backoffice.access'] }) : overviewResponse(String(url), init))
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

test('prefect overview client loads normal response with backend links', async () => {
  overviewResponse = (input, init) => {
    assert.equal(input, 'http://127.0.0.1:18095/v1/admin/ops/prefect/overview')
    assert.equal(init?.method, 'GET')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer session-fixture')
    return new Response(JSON.stringify({
      uiUrl: 'https://prefect.vesconte.com',
      errors: [],
      workPools: [{ name: 'finance-feature-store', status: 'READY', isPaused: false }],
      deployments: [{
        displayName: 'Feature build daily',
        name: 'feature-build-daily/feature-build-daily',
        workPoolName: 'finance-feature-store',
        nextRunAt: '2026-07-14T01:00:00Z',
        lastRunState: 'Completed',
        lastRunAt: '2026-07-13T01:00:00Z',
        url: 'https://prefect.vesconte.com/deployments/deployment-id-from-backend',
      }],
      scheduledRuns: [{
        name: 'scheduled run',
        deploymentName: 'feature-build-daily/feature-build-daily',
        expectedStartTime: '2026-07-14T01:00:00Z',
        stateName: 'Scheduled',
        url: 'https://prefect.vesconte.com/flow-runs/run-id-from-backend',
      }],
      recentRuns: [{
        name: 'recent run',
        deploymentName: 'feature-build-daily/feature-build-daily',
        stateName: 'Completed',
        startTime: '2026-07-13T01:00:00Z',
        endTime: '2026-07-13T01:05:00Z',
        url: 'https://prefect.vesconte.com/flow-runs/recent-run-id-from-backend',
      }],
      recentFailures: [],
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const overview = await loadPrefectOverview()
  assert.equal(overview.uiUrl, 'https://prefect.vesconte.com')
  assert.equal(overview.workPools[0].name, 'finance-feature-store')
  assert.equal(overview.deployments[0].url, 'https://prefect.vesconte.com/deployments/deployment-id-from-backend')
  assert.equal(overview.scheduledRuns[0].url, 'https://prefect.vesconte.com/flow-runs/run-id-from-backend')
})

test('prefect overview preserves non-blocking backend errors', () => {
  const overview = normalizePrefectOverview({
    uiUrl: 'https://prefect.vesconte.com',
    errors: ['work pool status partially unavailable'],
    workPools: ['finance-ops-self-host'],
    deployments: [],
    scheduledRuns: [],
    recentRuns: [],
    recentFailures: [{ message: 'failed run', url: 'https://prefect.vesconte.com/flow-runs/failure-id' }],
  })

  assert.deepEqual(overview.errors, ['work pool status partially unavailable'])
  assert.equal(overview.workPools[0].name, 'finance-ops-self-host')
  assert.equal(overview.recentFailures[0].url, 'https://prefect.vesconte.com/flow-runs/failure-id')
})

test('a recent failure keeps its run, deployment, state, times and message', () => {
  const failure = { name: 'brave-otter', deploymentName: 'market-daily/market-daily', stateName: 'Crashed',
    startTime: '2026-12-01T01:00:00Z', endTime: '2026-12-01T01:05:00Z', message: 'out of memory', url: 'https://prefect.vesconte.com/runs/flow-run/1' }
  const overview = normalizePrefectOverview({ errors: [], recentFailures: [{ ...failure, id: '1', state: 'Crashed', stateType: 'CRASHED' },
    { name: 'silent-fox', message: null }, {}] })
  assert.deepEqual(overview.recentFailures[0], failure)
  assert.equal(overview.recentFailures[1].name, 'silent-fox')
  assert.equal(overview.recentFailures[1].message, '')
  assert.equal(overview.recentFailures.length, 3, 'a failure without details still counts')
})

test('zero recent failures is green only when the failures were read', () => {
  const read = (payload: unknown) => sectionSummary(normalizePrefectOverview(payload), 'recentFailures')
  assert.deepEqual(read({ errors: [], recentFailures: [] }), { value: '0', tone: 'green', emptyLabel: 'No recent failures returned.' })
  for (const payload of [{ errors: ['Prefect recent failures unavailable: timeout'], recentFailures: [] }, { errors: [{}], recentFailures: [] },
    { errors: [] }, { recentFailures: [] }, {}, null]) {
    assert.equal(read(payload).value, 'Unknown')
    assert.equal(read(payload).tone, undefined)
  }
  assert.equal(read({ errors: ['x'], recentFailures: [{ name: 'run' }] }).tone, 'red')
})

test('every section states zero only when its list was read', () => {
  const lists: Record<PrefectSection, unknown[]> = { workPools: [], deployments: [], scheduledRuns: [], recentRuns: [], recentFailures: [] }
  for (const section of Object.keys(lists) as PrefectSection[]) {
    const read = (payload: unknown) => sectionSummary(normalizePrefectOverview(payload), section)
    assert.equal(read({ ...lists, errors: [] }).value, '0')
    assert.match(read({ ...lists, errors: [] }).emptyLabel, /^No .+ returned\.$/)
    for (const payload of [{ ...lists, errors: ['Prefect API unavailable'] }, { ...lists, errors: [], [section]: undefined }, { ...lists, errors: [], [section]: {} }, lists, null]) {
      assert.equal(read(payload).value, 'Unknown')
      assert.match(read(payload).emptyLabel, /could not be confirmed\.$/)
    }
    assert.equal(read({ ...lists, errors: ['other list failed'], [section]: [{ name: 'a' }, {}] }).value, '2', 'a row without a name still counts')
  }
})

test('prefect overview client rejects unavailable endpoint', async () => {
  overviewResponse = () => {
    throw new Error('connection refused')
  }

  await assert.rejects(() => loadPrefectOverview(), AdminApiError)
})

test('prefect overview client rejects non-ok JSON response', async () => {
  overviewResponse = () => new Response(JSON.stringify({ message: 'overview disabled' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  })

  await assert.rejects(() => loadPrefectOverview(), AdminApiError)
})

test('operations page does not expose mutable Prefect actions', () => {
  const source = readFileSync('app/(admin)/(old)/operations/ui.tsx', 'utf8').toLowerCase()
  assert.equal(source.includes('<button'), false, 'operations page should not render action buttons')
  for (const forbidden of ['run now', 'retry', 'resume', 'cancel run', 'edit schedule']) {
    assert.equal(source.includes(forbidden), false, `unexpected mutable action label: ${forbidden}`)
  }
})

test('prefect operations labels distinguish empty scheduled and run-history fields', () => {
  assert.equal(scheduledRunStateLabel('', '2026-07-14T01:00:00Z'), 'Scheduled')
  assert.equal(scheduledRunStateLabel('', ''), 'unknown')
  assert.equal(deploymentLastStateLabel(''), 'No run reported')
  assert.equal(deploymentLastRunLabel(''), 'No run reported')
  assert.equal(deploymentNextRunLabel(''), 'Not scheduled')
})

test('a deployment with a schedule but nothing queued is not called unscheduled', () => {
  assert.equal(deploymentNextRunLabel('', true), 'Scheduled, no next run reported')
  assert.equal(deploymentNextRunLabel('', false), 'Not scheduled')
  assert.equal(deploymentNextRunLabel('', undefined), 'Not scheduled')
})
