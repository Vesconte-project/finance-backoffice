import { describe, expect, test } from 'vitest'
import { elapsedSeconds, formatDuration, formatTimestamp, type TimestampOptions } from '@/lib/ui/format'

const NOW = '2026-12-22T09:02:00Z'

function text(value: unknown, options: Partial<TimestampOptions> = {}): string {
  const result = formatTimestamp(value, { format: 'time', now: NOW, ...options })
  return result.state === 'ok' ? result.text : result.state
}

function title(value: string): string | null {
  const result = formatTimestamp(value, { format: 'time', now: NOW })
  return result.state === 'ok' ? result.title : result.state
}

describe('compact time', () => {
  test('grows only as far as it needs to stay clear', () => {
    expect(text('2026-12-22T09:01:59Z')).toBe('09:01')
    expect(text('2026-12-21T23:32:00Z')).toBe('Mon 23:32')
    expect(text('2026-12-16T00:00:00Z')).toBe('Wed 00:00')
    expect(text('2026-12-15T23:59:00Z')).toBe('Dec 15, 23:59')
    expect(text('2025-12-22T09:02:00Z')).toBe('Dec 22, 2025')
  })

  test('reads the next run the same way', () => {
    expect(text('2026-12-22T23:10:00Z')).toBe('23:10')
    expect(text('2026-12-23T03:15:00Z')).toBe('Wed 03:15')
    expect(text('2026-12-29T03:15:00Z')).toBe('Dec 29, 03:15')
  })

  test('keeps the weekday across a new year', () => {
    expect(text('2026-12-30T23:32:00Z', { now: '2027-01-02T09:00:00Z' })).toBe('Wed 23:32')
  })

  test('writes midnight as 00:00 and accepts other offsets', () => {
    expect(text('2026-12-22T00:00:00Z')).toBe('00:00')
    expect(text('2026-12-22T02:30:00+02:00')).toBe('00:30')
    expect(text('2026-12-22 08:15:00.123456+0000')).toBe('08:15')
  })
})

test('day and full forms', () => {
  expect(text('2026-12-22T09:02:00Z', { format: 'datetime' })).toBe('Dec 22, 09:02')
  expect(text('2025-12-22T09:02:00Z', { format: 'datetime' })).toBe('Dec 22, 2025, 09:02')
  expect(text('2026-12-06T09:02:00Z', { format: 'day' })).toBe('Dec 6')
  expect(text('2026-12-21', { format: 'day', withYear: true })).toBe('Dec 21, 2026')
})

test('names the zones when asked', () => {
  expect(text(NOW, { format: 'datetime', zone: 'utc' })).toBe('Dec 22, 09:02 UTC')
  expect(text(NOW, { format: 'datetime', zone: 'both' })).toBe('Dec 22, 09:02 UTC 09:02 Lisbon')
  expect(text('2026-07-01T23:30:00Z', { format: 'datetime', zone: 'both', now: '2026-07-01T23:40:00Z' }))
    .toBe('Jul 1, 23:30 UTC 00:30 Lisbon, Jul 2')
})

describe('Lisbon', () => {
  test('follows the change to summer time', () => {
    expect(title('2026-03-29T00:59:00Z')).toBe('Mar 29, 2026, 00:59 UTC, 00:59 Lisbon')
    expect(title('2026-03-29T01:00:00Z')).toBe('Mar 29, 2026, 01:00 UTC, 02:00 Lisbon')
  })

  test('follows the change to winter time, where one hour happens twice', () => {
    expect(title('2026-10-25T00:30:00Z')).toBe('Oct 25, 2026, 00:30 UTC, 01:30 Lisbon')
    expect(title('2026-10-25T01:30:00Z')).toBe('Oct 25, 2026, 01:30 UTC, 01:30 Lisbon')
  })
})

test('a session date never changes zone or gains an hour', () => {
  for (const format of ['time', 'day', 'datetime'] as const) expect(text('2026-07-01', { format, zone: 'both' })).toBe('Jul 1')
  expect(formatTimestamp('2026-12-21', { format: 'day', now: NOW })).toEqual({ state: 'ok', text: 'Dec 21', dateTime: '2026-12-21', title: null })
  expect(text('2026-12-21', { format: 'relative', now: '2026-12-22T00:01:00Z' })).toBe('1 d ago')
  expect(text('2026-12-22', { format: 'relative' })).toBe('today')
  expect(text('2027-01-17', { format: 'relative' })).toBe('in 26 d')
})

test('relative time, past and future', () => {
  const relative = (value: string) => text(value, { format: 'relative' })
  expect(relative('2026-12-22T09:01:30Z')).toBe('just now')
  expect(relative('2026-12-22T08:40:00Z')).toBe('22 min ago')
  expect(relative('2026-12-21T23:32:00Z')).toBe('9 h ago')
  expect(relative('2026-12-06T08:00:00Z')).toBe('16 d ago')
  expect(relative('2026-12-22T10:02:00Z')).toBe('in 1 h')
})

test('nothing is invented for a value that is absent or unreadable', () => {
  for (const value of [null, undefined, '']) expect(text(value)).toBe('absent')
  for (const value of [
    'yesterday', '2026-02-30', '2026-02-30T10:00:00Z', '2026-13-01T10:00:00Z', '2026-12-22T25:00:00Z',
    // No offset: it could be UTC or local.
    '2026-12-22T09:02:00', 0, 1766394120, {}, Number.NaN,
  ]) expect(text(value), String(value)).toBe('invalid')
})

test('without a readable clock only the full form is used', () => {
  for (const format of ['time', 'datetime', 'relative'] as const) expect(text(NOW, { format, now: 'x' })).toBe('Dec 22, 2026, 09:02')
})

test('durations', () => {
  const cases: [number, string][] = [
    [0, '0 s'], [0.4, '<1 s'], [30, '30 s'], [59.9, '59 s'], [1320, '22 min'], [3600, '1 h'], [34_200, '9 h 30 min'],
    [86_399, '23 h 59 min'], [86_400, '1 d'], [183_600, '2 d 3 h'],
  ]
  for (const [seconds, expected] of cases) expect(formatDuration(seconds)).toBe(expected)
  for (const value of [null, undefined, Number.NaN, Infinity, -1, '30']) expect(formatDuration(value)).toBeNull()
})

test('elapsed time crosses a change of hour without gaining one', () => {
  expect(elapsedSeconds('2026-03-29T00:30:00+00:00', '2026-03-29T02:30:00+01:00')).toBe(3600)
  expect(elapsedSeconds('2026-12-22T09:00:00Z', new Date(NOW))).toBe(120)
  for (const [from, to] of [[null, NOW], [NOW, null], ['x', NOW], ['2026-12-21', NOW], [NOW, '2026-12-22T09:00:00Z'], [NOW, new Date(Number.NaN)]]) {
    expect(elapsedSeconds(from, to)).toBeNull()
  }
})
