import { expect, test } from 'vitest'
import { NORMAL_LABELS, STATUSES, describeStatus, parseStatus } from '@/lib/ui/status'

test('a value outside the list is not verified, and keeps its raw form', () => {
  expect(parseStatus('failed')).toEqual({ status: 'failed', raw: null })
  expect(parseStatus('FAILED')).toEqual({ status: 'unknown', raw: 'FAILED' })
  expect(parseStatus('HEALTHY')).toEqual({ status: 'unknown', raw: 'HEALTHY' })
  expect(parseStatus('toString')).toEqual({ status: 'unknown', raw: 'toString' })
  expect(parseStatus({ a: 1 })).toEqual({ status: 'unknown', raw: '{"a":1}' })
  expect(parseStatus(0)).toEqual({ status: 'unknown', raw: '0' })
  for (const value of [null, undefined]) expect(parseStatus(value)).toEqual({ status: 'unknown', raw: null })
})

test('red is only for a confirmed failure, gap or delay', () => {
  const bad = STATUSES.filter(status => describeStatus({ status }).tone === 'bad')
  expect(bad).toEqual(['failed', 'stuck', 'missed', 'false_success', 'stale', 'missing'])
})

test('normal needs one of its own words, and none of them says the data is good', () => {
  for (const label of NORMAL_LABELS) expect(describeStatus({ status: 'normal', label })).toEqual({ status: 'normal', word: label, tone: 'quiet', mark: null })
  for (const label of [undefined, '', 'Up to date', 'All good']) {
    expect(describeStatus({ status: 'normal', label })).toMatchObject({ status: 'unknown', word: 'Not verified', mark: 'unknown' })
  }
})

test('labels refine a known status and are dropped with an unknown one', () => {
  expect(describeStatus({ status: 'unknown', label: 'No run seen' }).word).toBe('No run seen')
  expect(describeStatus({ status: 'missing', label: ' ' }).word).toBe('Missing')
  expect(describeStatus({ status: 'green', label: 'Healthy' }).word).toBe('Not verified')
})
