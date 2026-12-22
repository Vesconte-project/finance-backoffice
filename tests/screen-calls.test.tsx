import assert from 'node:assert/strict'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { submitDryRunRepair } from '../components/data/DataWorkspace'
import { requestRemoval } from '../components/relationship-map/RelationshipMapFrontierPanel'

// The calls of the screens where the wrong operation or option would do most harm.

let calls: [string, unknown][]
beforeEach(() => {
  calls = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => { calls.push([`${init.method} ${path}`, JSON.parse(String(init.body))]); return Response.json({}) })
})
afterEach(() => { vi.unstubAllGlobals() })

test('the repair of a day is a dry run of that ticker only', async () => {
  const states: string[] = []
  await submitDryRunRepair({ domain: 'market', table: 't', entity_key: 'SPY', entity_type: 'ticker', row_count: 1, expected_calendar: 'c', status: 'missing', missing_ranges_count: 1 },
    { date: '2026-12-01', status: 'missing', count: 0, expected: true }, null, state => states.push(state), () => {})
  assert.deepEqual(calls, [['POST /api/admin/data-ops.jobs.create', { domain: 'market', mode: 'rebuild_missing_only', dry_run: true,
    requested_scope_label: 'market / SPY / 2026-12-01 to 2026-12-01', scope: { scope_type: 'ticker', ticker: 'SPY', start_date: '2026-12-01', end_date: '2026-12-01' } }]])
  assert.deepEqual(states, ['submitting', 'submitted'])
})

test('the removal of a ticker calls the removal', async () => {
  await requestRemoval({ symbol: 'SPY', region: 'us', exchange: null })
  assert.deepEqual(calls, [['POST /api/admin/tickers.remove', { ticker: 'SPY', region: 'us', exchange: null, reason: 'operator_removed_before_daily_build' }]])
})
