import assert from 'node:assert/strict'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { submitDryRunRepair } from '../components/data/DataWorkspace'
import { requestRemoval } from '../components/relationship-map/RelationshipMapFrontierPanel'
import { refusalText } from '../components/resource-access/ResourceAccessForm'
import { AdminRequestError, openResource } from '../lib/admin-api/client'

// The calls of the screens where the wrong operation or option would do most harm.

let calls: [string, unknown][]
let answer: () => Response
beforeEach(() => {
  calls = []; answer = () => Response.json({})
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => { calls.push([`${init.method} ${path}`, JSON.parse(String(init.body))]); return answer() })
})
afterEach(() => { vi.unstubAllGlobals() })

test('the repair of a day is a dry run of that ticker only', async () => {
  const states: string[] = []
  await submitDryRunRepair({ domain: 'market', table: 't', entity_key: 'SPY', entity_type: 'ticker', row_count: 1, expected_calendar: 'c', status: 'missing', missing_ranges_count: 1 },
    { date: '2026-12-01', status: 'missing', count: 0, expected: true }, null, state => states.push(state), () => {})
  assert.deepEqual(calls, [['POST /api/admin/data-ops.jobs.create', { domain: 'market', mode: 'rebuild_from_start_date', dry_run: true,
    requested_scope_label: 'market / SPY / 2026-12-01 to 2026-12-01', scope: { scope_type: 'ticker', ticker: 'SPY', start_date: '2026-12-01', end_date: '2026-12-01' } }]])
  assert.deepEqual(states, ['submitting', 'submitted'])
})

test('the removal of a ticker calls the removal', async () => {
  await requestRemoval({ symbol: 'SPY', region: 'us', exchange: null })
  assert.deepEqual(calls, [['POST /api/admin/tickers.remove', { ticker: 'SPY', region: 'us', exchange: null, reason: 'removed_by_request' }]])
})

test('a refused access says what to correct, and only a failure is called unavailable', async () => {
  const text = async (status: number, message = 'reason is required.') => {
    answer = () => Response.json({ error: 'X', message }, { status })
    return openResource({ resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' }).then(() => '', refusalText)
  }
  assert.equal(await text(400), 'reason is required.')
  assert.equal(await text(410, 'The run was deleted.'), 'The run was deleted.')
  assert.match(await text(403), /explicit administrative permission/)
  assert.match(await text(404), /not found/)
  assert.match(await text(429), /Too many requests/)
  for (const status of [500, 502, 503]) assert.match(await text(status, 'private'), /^Exceptional access is unavailable/)
  answer = () => Response.json({ error: 'SESSION_NOT_ACCEPTED', message: 'x' }, { status: 401 })
  assert.match(await openResource({ resource_type: 'ai_run', resource_id: 'one', reason: 'Fixture' }).then(() => '', refusalText), /unavailable/, 'to sign in again changes nothing')
  assert.match(refusalText(new AdminRequestError('malformed', 'x', 200)), /unavailable/)
})
