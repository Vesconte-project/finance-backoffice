import { describe, expect, test } from 'vitest'
import { axisIndexes, brokenLine, byFirstRun, coverage, indexAt, lastRun, percent, placeRun, sessionState, timeScale, valueScale, type NightRun } from '@/lib/ui/scale'

const FROM = '2026-12-21T18:00:00Z'
const TO = '2026-12-22T09:06:00Z'
const scale = timeScale(FROM, TO)!

describe('coverage', () => {
  test('keeps the real share and the real gap', () => {
    expect(coverage(409, 412)).toEqual({ share: 409 / 412, missing: 3 })
    expect(coverage(0, 412)).toEqual({ share: 0, missing: 412 })
  })
  test.each([[null, 412], [409, null], [undefined, undefined], [413, 412], [-1, 412], [0, 0], [1.5, 3], [Number.NaN, 412]])('knows nothing from %s of %s', (covered, total) => {
    expect(coverage(covered, total)).toBeNull()
  })
})

describe('the scale of hours', () => {
  test('has a tick every three hours of the UTC clock', () => {
    expect(scale.ticks.map(tick => tick.label)).toEqual(['18:00', '21:00', '00:00', '03:00', '06:00', '09:00'])
    expect(percent(scale.ticks[1].position)).toBe('19.868%')
    expect(timeScale('2026-12-21T17:20:00Z', TO)!.ticks[0].label).toBe('18:00')
  })
  test('refuses a window it cannot read', () => {
    for (const [from, to] of [[TO, FROM], [FROM, FROM], ['soon', TO], ['2026-12-21', TO], ['2026-12-21T18:00:00', TO]]) expect(timeScale(from, to)).toBeNull()
  })
  test('places only what falls inside it', () => {
    expect(scale.at(FROM)).toBe(0)
    expect(scale.at(TO)).toBe(1)
    expect(scale.at('2026-12-22T10:00:00Z')).toBeNull()
    expect(scale.at(null)).toBeNull()
  })
})

describe('a run', () => {
  const place = (run: Partial<Exclude<NightRun, { state: 'word_only' }>>) => {
    const placed = placeRun({ state: 'ran', start: null, ...run }, scale)
    return placed && [percent(placed.left), placed.width === null ? null : percent(placed.width)]
  }
  test('is as wide as it took', () => {
    expect(place({ start: '2026-12-21T23:10:00Z', end: '2026-12-21T23:32:00Z' })).toEqual(['34.216%', '2.428%'])
  })
  test('reaches the end of the window while it runs', () => {
    expect(place({ state: 'running', start: '2026-12-22T08:00:00Z' })).toEqual(['92.715%', '7.285%'])
  })
  test('has no length when it was not seen, even with an end', () => {
    expect(place({ state: 'unseen', start: '2026-12-21T23:10:00Z', end: '2026-12-21T23:59:00Z' })).toEqual(['34.216%', null])
  })
  test('has no length when its end is missing or before its start', () => {
    expect(place({ start: '2026-12-21T23:10:00Z', end: null })).toEqual(['34.216%', null])
    expect(place({ start: '2026-12-21T23:10:00Z', end: '2026-12-21T22:00:00Z' })).toEqual(['34.216%', null])
  })
  test('is cut at the edge of the window', () => {
    expect(place({ start: '2026-12-21T17:00:00Z', end: FROM.replace('18:00', '19:00') })).toEqual(['0%', '6.623%'])
  })
  test('has no place outside the window or without a time', () => {
    expect(place({ start: '2026-12-21T12:00:00Z', end: '2026-12-21T12:30:00Z' })).toBeNull()
    expect(place({ start: '2026-12-22T12:00:00Z' })).toBeNull()
    expect(place({ start: 'soon' })).toBeNull()
    expect(place({})).toBeNull()
  })
})

test('rows go by their first run and the last column by the last one', () => {
  const macro = { key: 'macro', runs: [{ state: 'ran', start: '2026-12-22T06:15:00Z' }, { state: 'ran', start: '2026-12-21T22:45:00Z' }] as NightRun[] }
  const us = { key: 'us', runs: [{ state: 'ran', start: '2026-12-21T22:30:00Z' }] as NightRun[] }
  const lost = { key: 'lost', runs: [{ state: 'failed', start: null }] as NightRun[] }
  const none = { key: 'none', runs: [] as NightRun[] }
  expect(byFirstRun([lost, macro, none, us]).map(row => row.key)).toEqual(['us', 'macro', 'lost', 'none'])
  // In the same minute the seconds say nothing: the order given stays.
  const at = (key: string, start: string) => ({ key, runs: [{ state: 'ran', start, end: null } satisfies NightRun] })
  expect(byFirstRun([at('parent', '2026-12-21T23:10:40Z'), at('child', '2026-12-21T23:10:00Z'), at('before', '2026-12-21T23:09:59Z')]).map(row => row.key)).toEqual(['before', 'parent', 'child'])
  expect(lastRun(macro.runs)?.start).toBe('2026-12-22T06:15:00Z')
  expect(lastRun([])).toBeNull()
})

describe('the scale of values', () => {
  test.each<[number[], number[]]>([
    [[581.89, 638.16], [580, 610, 640]],
    [[0.98, 1.31], [0.95, 1.2, 1.45]],
    [[-4, 6], [-4, 1, 6]],
    [[42000, 68900], [40000, 55000, 70000]],
  ])('puts three round lines around %s', (values, ticks) => {
    const { ticks: actual, low, high } = valueScale(values)!
    expect(low).toBeLessThanOrEqual(values[0])
    expect(high).toBeGreaterThanOrEqual(values[1])
    expect(actual).toEqual(ticks)
  })
  test('gives a flat line a band and never divides by zero', () => {
    for (const value of [0, 100, 0.0004]) {
      const { low, high } = valueScale([value, value])!
      expect(low).toBeLessThanOrEqual(value)
      expect(high).toBeGreaterThan(value)
    }
  })
  test('holds any pair of values between its lines', () => {
    for (let seed = 1; seed < 400; seed += 1) {
      const min = Math.sin(seed) * 10 ** (seed % 7 - 2)
      const max = min + Math.abs(Math.cos(seed * 3)) * 10 ** (seed % 5 - 2) + 1e-6
      const found = valueScale([min, max])!
      const slack = (max - min) * 1e-6 + 1e-7
      expect(found.low).toBeLessThanOrEqual(min + slack)
      expect(found.high).toBeGreaterThanOrEqual(max - slack)
      expect(new Set(found.ticks).size).toBe(3)
    }
  })
  test('needs a value', () => {
    expect(valueScale([])).toBeNull()
    expect(valueScale([null, Number.NaN])).toBeNull()
  })
})

test('the line stops at a missing value and a value alone is a point', () => {
  const at = (x: number) => ({ x, y: 1 })
  expect(brokenLine([at(0), at(1), null, at(3), at(4)])).toBe('M0 1L1 1M3 1L4 1')
  expect(brokenLine([at(0), null, at(2), null, null, at(5), at(6)])).toBe('M0 1h0M2 1h0M5 1L6 1')
  expect(brokenLine([at(0), at(1), null])).toBe('M0 1L1 1')
  expect(brokenLine([null, null])).toBe('')
})

test('a pointer always reads a session of the list', () => {
  expect([indexAt(-5, 100, 10), indexAt(0, 100, 10), indexAt(55, 100, 10), indexAt(100, 100, 10)]).toEqual([0, 0, 5, 9])
  expect([indexAt(5, 0, 10), indexAt(5, 100, 0), indexAt(Number.NaN, 100, 10)]).toEqual([null, null, null])
})

test('the axis names the first, middle and last positions once', () => {
  expect([axisIndexes(60), axisIndexes(2), axisIndexes(1), axisIndexes(0)]).toEqual([[0, 29, 59], [0, 1], [0], []])
})

test('a session state outside the list is not verified', () => {
  expect([sessionState('stored'), sessionState('ok'), sessionState(undefined)]).toEqual(['stored', 'unknown', 'unknown'])
})
