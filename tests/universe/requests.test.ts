import assert from 'node:assert/strict'
import { test } from 'vitest'
import { AdminRequestError } from '@/lib/admin-api/client'
import { parseTickerRequests } from '@/lib/answers/tickers-requests'
import type { Followed } from '@/lib/ops/follow'
import { followedText, isSettled, parseLost, parseRequest, type SentRequest } from '@/lib/universe/follow'
import { registryTexts } from '@/lib/universe/registry'
import { cleanRequestsAddress, readRequestsAddress, rejection, requestFilters, requestsQuery } from '@/lib/universe/requests'
import { rejectionFailure, writeFailure } from '@/lib/universe/write'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const requested = (symbol: string, overrides: Row = {}): Row => ({
  registry_key: `${symbol}|us|NASDAQ`, input_symbol: symbol, normalized_symbol: symbol, exchange: 'NASDAQ', exchange_mic: 'XNAS', currency: 'USD', region: 'us', instrument_type: 'equity',
  status: 'pending_validation', validation_status: 'pending_validation', promotion_status: 'validation_only', validation_reason: 'pending_validation', last_validated_at: null, updated_at: '2026-12-22T08:00:00Z',
  suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, review_overdue: null, ...overrides })
const requests = (items: Row[], overrides: Row = {}): Row => ({ items, next_cursor: null, evaluated_at: '2026-12-22T09:00:00Z', ...overrides })

const entry = (symbol: string, overrides: Record<string, unknown> = {}) => parseTickerRequests(requests([requested(symbol, overrides)])).items[0]

test('the address asks for the statuses of the view, and the overdue reviews only of the suspended', () => {
  const query = (params: Record<string, string>) => requestsQuery(readRequestsAddress(params))!
  assert.deepEqual(query({}), { status: ['pending_validation', 'rejected'], review: null, region: null, q: null, cursor: null, limit: 50 })
  assert.deepEqual([query({ status: 'suspended', review: 'overdue' }).review, query({ status: 'suspended', review: '1' }).review, query({ review: 'overdue' }).review], ['overdue', 'overdue', null])
  assert.deepEqual([query({ status: 'gone' }).status, query({ region: 'mars' }).region], [['pending_validation', 'rejected'], null])
})

test('the address is cleaned once', () => {
  const clean = (params: Record<string, string>, selected: string | null = null) => cleanRequestsAddress(params, readRequestsAddress(params), selected)
  assert.equal(clean({}), null)
  assert.equal(clean({ status: 'suspended', review: 'overdue' }), '/universe/requests?status=suspended&review=1')
  assert.equal(clean({ status: 'suspended', review: '1' }), null)
  assert.equal(clean({ status: 'open', x: '1', selected: 'gone' }), '/universe/requests')
  assert.equal(clean({ follow: '<b>|us|default' }), '/universe/requests')
  for (const follow of ['ARM|us|NASDAQ', '0700.HK|apac|HKEX', 'ANET|us|default']) assert.equal(clean({ follow }), null)
})

test('only a pending entry can be rejected, with the values that make its own key', () => {
  assert.deepEqual(rejection(entry('ARM')), { registryKey: 'ARM|us|NASDAQ', ticker: 'ARM', listing: 'US, Nasdaq', body: { ticker: 'ARM', region: 'us', exchange: 'NASDAQ', reason: 'removed_by_request' } })
  const plain = rejection(entry('ANET', { exchange: null, exchange_mic: null, registry_key: 'ANET|us|default' }))
  assert.deepEqual(plain, { registryKey: 'ANET|us|default', ticker: 'ANET', listing: 'US, default exchange', body: { ticker: 'ANET', region: 'us', reason: 'removed_by_request' } })
  for (const status of ['active', 'rejected', 'suspended', 'other']) assert.equal(rejection(entry('ARM', { status })), null)
  assert.deepEqual(rejection(entry('ARM', { region: 'unknown', registry_key: 'ARM|unknown|NASDAQ' })), { refused: 'The region is not recorded.' })
  assert.deepEqual(rejection(entry('ARM', { registry_key: 'ARM|us|XNAS' })), { refused: "This registry entry can't be rejected here." })
})

test('a symbol with two entries shows both, and none is certain only in a whole answer', () => {
  const reading = (items: ReturnType<typeof entry>[], whole = true) => registryTexts({ readAt: '2026-12-22T09:00:00Z', entries: items, whole })
  assert.deepEqual(reading([entry('ARM')]), ['Pending validation'])
  assert.deepEqual(reading([entry('ARM'), entry('ARM', { status: 'active', region: 'eu', exchange: 'LSE', exchange_mic: 'XLON' })]), ['Pending validation, US, Nasdaq', 'Active, Europe, London'])
  assert.deepEqual([reading([]), reading([], false)], [[], null])
})

test('only an answer that proves that nothing started is a failure', () => {
  const of = (status: number) => writeFailure(new AdminRequestError('unavailable', 'Said.', status))
  assert.equal(of(503).outcome, 'failed')
  assert.deepEqual(of(409), { outcome: 'refused', message: 'Said.' })
  assert.equal(writeFailure(new AdminRequestError('invalid', 'Said.', 409), true).outcome, 'failed')
  assert.deepEqual([of(0), of(500), of(502), of(504), of(200), writeFailure(new TypeError('x'))].map(({ outcome }) => outcome), Array(6).fill('unknown'))
})

test('what was sent is not said to be done, and a lost answer is not said to be sent', () => {
  const sent: SentRequest = { action: 'reject', registryKey: 'ARM|us|NASDAQ', updatedAt: '2026-12-22T08:00:00Z', readAt: '2026-12-22T09:00:00Z', runId: null, answered: true }
  const followed = (phase: Followed['phase'], lines: string[]) => ({ phase, lines, refusal: null, startedAt: null, checkTicker: false }) as Followed
  assert.equal(followedText(followed('accepted', []), sent), 'Rejection scheduled.')
  assert.equal(followedText(followed('completed', ['ARM was rejected.']), sent), 'ARM was rejected.')
  assert.equal(followedText(followed('accepted', []), { ...sent, action: 'onboard' }), 'Request sent for ARM.')
  const refusal = { code: 'MAINTENANCE_ACTIVE_FLOW', text: null }
  assert.equal(followedText({ ...followed('completed', ['ARM is active.']), scorecardRefusal: refusal }, sent), 'ARM is active. The ticker loaded, but its scorecard was refused: MAINTENANCE_ACTIVE_FLOW.')
  assert.match(followedText(followed('unknown', ['The result is not known.']), { ...sent, answered: false })!, /^We don't know if it was sent\. /)
  assert.equal(followedText(followed('unknown', ['ARM is rejected.']), null), 'ARM is rejected.')
})

test('a kept request that is not whole is not used', () => {
  const kept = { action: 'reject', registryKey: 'ARM|us|NASDAQ', updatedAt: null, readAt: '2026-12-22T09:00:00Z', runId: null, answered: true }
  assert.deepEqual(parseRequest(JSON.stringify(kept), kept.registryKey), kept)
  assert.equal(parseRequest(JSON.stringify(kept), 'ARM|eu|NASDAQ'), null)
  for (const wrong of [null, 'x', '{}', JSON.stringify({ ...kept, readAt: 'now' }), JSON.stringify({ ...kept, action: 'remove' })]) assert.equal(parseRequest(wrong, kept.registryKey), null)
})

test('a rejection that was refused says why, without the words of the backend', () => {
  const said = (message: string, status = 409) => rejectionFailure(new AdminRequestError('invalid', message, status), 'ARM')
  assert.deepEqual(said('ticker_removal_not_allowed onboarding_not_over onboard-arm-us-nasdaq'), { outcome: 'refused', message: 'The onboarding of ARM is not over and would undo the rejection. Reject it again when its run ends.', code: 'onboard-arm-us-nasdaq' })
  assert.deepEqual(said('ticker_removal_not_allowed status_not_removable active'), { outcome: 'refused', message: 'Only a pending ticker can be rejected. ARM is active.' })
  for (const state of [' new_state', '']) assert.deepEqual(said(`ticker_removal_not_allowed status_not_removable${state}`), { outcome: 'refused', message: 'Only a pending ticker can be rejected. The state of ARM is not known.' })
  assert.deepEqual(said('ticker_removal_not_allowed'), { outcome: 'refused', message: 'The backend refused to reject ARM.' })
  assert.deepEqual([said('x', 503).outcome, said('x', 502).outcome], ['failed', 'unknown'])
})

test('a request is over only when its end was read', () => {
  const over = (phase: Followed['phase'], ...lines: string[]) => isSettled({ phase, lines } as Followed)
  // Lost, or still scheduled: it can be on its way.
  assert.deepEqual([over('unknown', 'The result is not known. Check the ticker.'), over('unknown', 'The registry was read and shows no rejection.'), over('accepted', 'Scheduled'), over('running', 'Running')], [false, false, false, false])
  assert.deepEqual([over('completed'), over('failed'), over('not_applied'), over('unknown', 'The run was cancelled.')], [true, true, true, true])
})

test('the keys of a lost request are read again only when all are keys', () => {
  assert.deepEqual([parseLost('["ARM|us|NASDAQ"]'), parseLost('["ARM|us|NASDAQ","<b>"]'), parseLost('{'), parseLost('null'), parseLost(null)], [['ARM|us|NASDAQ'], [], [], [], []])
})

test('the filter of the reviews is there and says why it is off', () => {
  const check = (review: boolean | null) => requestFilters({ view: 'suspended', review }).checks
  assert.deepEqual([check(true), check(false), check(null)], [[{ param: 'review', label: 'Review overdue' }], [{ param: 'review', label: 'Review overdue', unavailable: 'Not on this backend yet' }], [{ param: 'review', label: 'Review overdue', unavailable: 'The list was not read' }]])
  assert.deepEqual(requestFilters({ view: 'open', review: null }).checks, [])
})
