import { expect, test } from 'vitest'
import type { DataOpsJob } from '@/lib/data-ops-jobs'
import { existence, isCalendarProven, sessionsNote, sessionsView, symbolOf, tickerListing, tickerStatuses, type TickerReadings } from '@/lib/universe/ticker'
import { parseActions, parseEarnings, parseFilings, parseMetrics, parseSessions } from '@/lib/universe/ticker-answers'
import { cleanTabAddress, numberText, readDate, readSectionAddress } from '@/lib/universe/ticker-tabs'
import { jobNote, jobsOf, jobsWithoutTarget, tickerEvents } from '@/lib/universe/timeline'

const NOW = '2026-12-22T09:02:00Z'

test('the symbol is the one of the ticker reads', () => {
  expect(symbolOf('mc.pa')).toEqual({ symbol: 'MC.PA', readable: true })
  expect(symbolOf('EURUSD%3DX')).toEqual({ symbol: 'EURUSD=X', readable: true })
  for (const segment of ['%5EGSPC', '_', 'A'.repeat(33), '%E0%A4%A']) expect(symbolOf(segment).readable).toBe(false)
})

test('only the calendar of the own exchange proves a gap', () => {
  expect(isCalendarProven('xpar_trading_sessions_v1', 'XPAR')).toBe(true)
  expect(isCalendarProven('xnys_trading_sessions_v1', 'XNAS')).toBe(true)
  expect(isCalendarProven('us_market_trading_days_v1', 'XNAS')).toBe(true)
  expect(isCalendarProven('xbom_trading_sessions_v1', 'XNSE')).toBe(true)
  expect(isCalendarProven('xshg_trading_sessions_v1', 'XSHE')).toBe(true)
  expect(isCalendarProven('us_market_trading_days_v1', 'XSWX')).toBe(false)
  expect(isCalendarProven('xnys_trading_sessions_v1', 'XMIL')).toBe(false)
  expect(isCalendarProven('xnys_trading_sessions_v1', null)).toBe(false)
})

const days = [['2026-12-16', 'missing'], ['2026-12-17', 'ok'], ['2026-12-18', 'ok'], ['2026-12-19', 'not_expected'], ['2026-12-20', 'odd'], ['2026-12-21', 'missing'], ['2026-12-22', 'missing']].map(([date, status]) => ({ date, status }))
const closes = [{ date: '2026-12-17', close: 10 }, { date: '2026-12-18', close: null }]
const view = (overrides: Partial<Parameters<typeof sessionsView>[0]> = {}) => sessionsView({ sessions: { calendar: 'xpar_trading_sessions_v1', days }, closes, mic: 'XPAR', firstPrice: null, now: NOW, ...overrides })

test('a session is missing only with the calendar proven and the day over', () => {
  const read = view()
  expect(read?.days.map(({ date, state }) => `${date.slice(8)} ${state}`)).toEqual(['17 stored', '18 stored', '20 unknown', '21 missing', '22 unknown'])
  expect(read?.missing).toEqual(['2026-12-21'])
  expect(view({ mic: 'XSWX' })?.days.some(({ state }) => state === 'missing')).toBe(false)
  // Prices from before the window prove that the first days were due.
  expect(view({ firstPrice: '2001-01-02' })?.missing).toEqual(['2026-12-16', '2026-12-21'])
})

test('a close without a number is not a zero, and each answer stands alone', () => {
  const read = view()
  expect(read?.days.map(({ close }) => close)).toEqual([10, null, null, null, null])
  expect(sessionsNote(read?.days ?? [])).toBe('1 close in 5 sessions')
  expect(view({ sessions: null })?.days.map(({ state }) => state)).toEqual(['unknown', 'unknown'])
  expect(view({ closes: null })?.missing).toEqual(['2026-12-21'])
  expect(view({ sessions: null, closes: null })).toBeNull()
  expect(view({ closes: null, sessions: { calendar: 'xpar_trading_sessions_v1', days: days.filter(({ status }) => status === 'missing') } })?.days).toEqual([])
})

test('the end of the published calendar is the only reason that is read', () => {
  const answer = (reason: unknown, status = 'unknown') => parseSessions({ expected_calendar: 'xpar_trading_sessions_v1', days: [{ date: '2026-12-21', status, reason }] })
  expect(answer('The published calendar of this exchange ends on 2026-12-18.')).toEqual({ calendar: 'xpar_trading_sessions_v1', days: [{ date: '2026-12-21', status: 'unknown' }], end: '2026-12-18' })
  for (const reason of [null, undefined, 3, 'SENTINEL-FREE-TEXT', 'The published calendar of this exchange ends on 2026-12-18. SENTINEL-FREE-TEXT']) expect(answer(reason).end).toBeNull()
  expect(answer('The published calendar of this exchange ends on 2026-12-18.', 'ok').end).toBeNull()
})

test('a day that nobody knows to be a session is not one, unless it has a close', () => {
  const said = (read: ReturnType<typeof view>) => read?.days.map(({ date, state }) => `${date.slice(8)} ${state}`)
  const unknown = ['17', '18', '19'].map(date => ({ date: `2026-12-${date}`, status: 'unknown' }))
  expect(said(view({ sessions: { calendar: 'unknown_exchange_calendar', days: unknown } }))).toEqual(['17 stored', '18 stored'])
  const ended = { calendar: 'xpar_trading_sessions_v1', end: '2026-12-17', days: [{ date: '2026-12-16', status: 'ok' }, { date: '2026-12-17', status: 'not_expected' }, ...unknown.slice(1)] }
  expect(said(view({ sessions: ended, closes: null }))).toEqual(['16 stored'])
  expect(said(view({ sessions: ended, closes: [{ date: '2026-12-18', close: 3 }] }))).toEqual(['16 stored', '18 stored'])
  expect(view({ sessions: ended })?.end).toBe('2026-12-17')
  // The header never calls it whole.
  expect(tickerStatuses(readings({ sessions: { state: 'ok', data: ended }, summary: { state: 'ok', data: { lifecycle: 'active', suspensionReason: null, suspendedAt: null, reviewBy: null, firstPrice: null, lastPrice: '2026-12-16', listings: null, asset: { registryKey: null, region: 'eu', exchange: null, mic: 'XPAR', currency: 'EUR' } } } }), NOW).unread).toContain('Sessions not verified')
})

const unread = { state: 'unavailable' } as const
const readings = (overrides: Partial<TickerReadings>): TickerReadings => ({
  summary: { state: 'not_found' }, registry: { state: 'ok', data: { readAt: NOW, entries: [], whole: true } }, tracked: { state: 'ok', data: { row: null, whole: true } }, index: unread, entity: unread, sessions: unread, ...overrides })

test('a ticker does not exist only when every list was read', () => {
  expect(existence(readings({})).state).toBe('absent')
  expect(existence(readings({ registry: unread })).state).toBe('unchecked')
  expect(existence(readings({ tracked: unread })).state).toBe('unchecked')
  expect(existence(readings({ registry: { state: 'ok', data: { readAt: NOW, entries: [], whole: false } } })).state).toBe('unchecked')
  expect(existence(readings({ tracked: { state: 'ok', data: { row: null, whole: false } } })).state).toBe('unchecked')
  expect(existence(readings({ summary: { state: 'not_served' } })).state).toBe('unchecked')
  expect(existence(readings({ summary: { state: 'invalid', status: 422, message: 'Invalid parameters: ticker' } })).state).toBe('refused')
  expect(existence(readings({ summary: { state: 'invalid', status: 422, message: 'Invalid parameters: metric' } })).state).toBe('unchecked')
})

test('pounds of the summary may be pence', () => {
  const summary = (currency: string): TickerReadings['summary'] => ({ state: 'ok', data: { lifecycle: 'active', suspensionReason: null, suspendedAt: null, reviewBy: null, firstPrice: null, lastPrice: null, listings: null, asset: { registryKey: null, region: 'eu', exchange: null, mic: 'XLON', currency } } })
  expect(tickerListing(readings({ summary: summary('GBP') }))).toMatchObject({ currency: null, currencyMissing: 'not_known' })
  expect(tickerListing(readings({ summary: summary('EUR') })).currency).toBe('EUR')
})

test('the header says that no price is stored only when something proves it', () => {
  const summary = (lastPrice: string | null): TickerReadings['summary'] => ({ state: 'ok', data: { lifecycle: 'active', suspensionReason: null, suspendedAt: null, reviewBy: null, firstPrice: null, lastPrice, listings: null, asset: { registryKey: null, region: 'eu', exchange: null, mic: 'XPAR', currency: 'EUR' } } })
  const said = (statuses: string[], overrides: Partial<TickerReadings> = {}, calendar = 'xpar_trading_sessions_v1') =>
    tickerStatuses(readings({ sessions: { state: 'ok', data: { calendar, days: statuses.map((status, index) => ({ date: `2026-12-${14 + index}`, status })) } }, ...overrides }), NOW).unread
  const NONE = 'No price stored in 95 days', UNKNOWN = 'Sessions not known'
  for (const last of [null, '2026-09-17']) expect(said([], { summary: summary(last) })).toContain(NONE)
  for (const last of ['2026-09-18', '2026-12-18']) expect(said(['missing'], { summary: summary(last) })).toContain(UNKNOWN)
  expect(said(['missing', 'not_expected'])).toContain(NONE)
  for (const statuses of [[], ['unknown'], ['missing', 'unknown'], ['not_expected']]) expect(said(statuses)).toContain(UNKNOWN)
  expect(tickerStatuses(readings({}), NOW).unread).toContain(UNKNOWN)
  expect(said(['ok'], { summary: summary('2026-12-14') }, 'xnys_trading_sessions_v1')).toContain('Sessions not verified')
  expect(said(['ok'], { summary: summary('2026-12-14') })).not.toContain('Sessions not verified')
})

const job = (overrides: Partial<DataOpsJob>): DataOpsJob => ({
  jobId: 'j', status: 'completed', suspended: false, analysisType: 'x', domain: 'market', mode: null, decision: null, dryRun: false, scope: { type: 'ticker', ticker: 'A', region: null, seriesKey: null, startDate: null, endDate: null },
  preview: null, rows: null, partsDone: null, withoutData: null, rowsDeleted: null, errorKind: null, createdAt: '2026-12-19T10:00:00Z', startedAt: null, finishedAt: null, errorMessage: null, workerJobId: null, requestedBy: null, ...overrides })
const said = (overrides: Partial<DataOpsJob>) => tickerEvents({ jobs: [job(overrides)], lifecycle: null, symbol: 'A', now: NOW })[0].text

test('a job says its rows only when a write ended and counted them', () => {
  expect(said({ dryRun: true, rows: 5 })).toBe('Prices dry run completed, rows not counted')
  expect(said({ rows: 0 })).toBe('Prices repair completed with 0 rows')
  expect(said({})).toBe('Prices repair completed, rows not known')
  expect(said({ mode: 'prefix_restore', decision: 'reject' })).toBe('Prices restoration rejected')
  expect(said({ mode: 'prefix_restore', decision: 'approve' })).toBe('Prices restoration ended, result not known here')
  expect(said({ mode: 'prefix_restore', decision: 'approve', status: 'running' })).toBe('Prices restoration running')
  expect(said({ dryRun: true, status: 'failed' })).toBe('Prices dry run failed')
  expect(said({ status: 'running', rows: 3 })).toBe('Prices repair running')
  expect(said({ dryRun: null })).toBe('Prices job completed')
  expect(said({ suspended: true })).toContain('loaded nothing')
  expect(jobNote(job({ rows: 0 })).note).toBe('Completed, 0 rows')
  expect(jobNote(job({ dryRun: true })).note).toBe('Dry run, completed')
})

test('only the exact ticker owns a job', () => {
  const scope = (ticker: string | null, type = 'ticker') => ({ type, ticker, region: null, seriesKey: null, startDate: null, endDate: null })
  const jobs = [job({}), job({ scope: scope('AA') }), job({ scope: scope(null) }), job({ scope: null }), job({ scope: scope(null, 'region') })]
  expect(jobsOf(jobs, 'A')).toHaveLength(1)
  expect(jobsWithoutTarget(jobs)).toBe(2)
})

test('the suspensions keep the origin the backend can prove', () => {
  const event = { key: 'k', at: '2026-12-20T10:00:00Z', outcome: 'suspended', reason: 'provider_unavailable', reviewBy: '2027-01-05T00:00:00Z', failure: null, origin: 'automatic_inferred' }
  const events = tickerEvents({ jobs: [job({})], symbol: 'A', now: NOW, lifecycle: { next: null, runningCut: false,
    events: [event, { ...event, key: 'f', at: '2026-12-21T10:00:00Z', outcome: 'reinstatement_failed', failure: 'identity_missing', origin: 'not_recorded' }, { ...event, key: 'o', at: '2026-12-01T10:00:00Z', outcome: 'unrecognized', origin: 'person' }],
    running: [{ key: 'r', at: '2026-12-22T08:00:00Z', action: 'suspend' }] } })
  expect(events.map(({ text }) => text)).toEqual([
    'Suspension started, no end recorded', 'Reinstatement failed. Still suspended. Origin not recorded.', 'Suspended. Provider unavailable. Review by Jan 5, 2027. Automatic.', 'Prices repair completed, rows not known', 'Registry change not recognised. Origin not known.'])
  expect(events[1].code).toBe('identity_missing')
})

test('the address of a tab keeps only what the tab uses', () => {
  expect(cleanTabAddress('A', 'metrics', { tab: 'metrics', view: 'history', form: '8-K' })).toBe('/tickers/A?tab=metrics&show=history')
  expect(cleanTabAddress('A', 'metrics', { tab: 'metrics', show: 'history', metric: 'pe_ratio' })).toBeNull()
  expect(cleanTabAddress('A', 'overview', { tab: 'other' })).toBe('/tickers/A')
  expect(readSectionAddress('metrics', { show: 'history' }).filtered).toBe(false)
  expect(readSectionAddress('filings', { asOf: '2026-02-30' })).toEqual({ values: { form: '' }, asOf: null, filtered: false })
  expect(readSectionAddress('statements', { statement: 'odd', period: 'annual' })).toMatchObject({ values: { statement: 'income_statement', period: 'annual' }, filtered: true })
  expect(readDate('0202-01-01')).toBeNull()
})

const answer = (rows: Record<string, unknown>[]) => ({ available: true, reason: null, rows, count: rows.length })
test('a value that is not there is never a zero, and no written text passes as a flag', () => {
  const [metric] = parseMetrics(answer([{ metric: 'pe', value: null, currency: '', data: 'x', dataQualityFlags: { stale: true, late: false, 'Free text, here': true } }])).rows
  expect(metric).toMatchObject({ value: null, currency: null, knownAt: null, flags: ['stale', 'Not recognised'] })
  const when = { day: '2026-11-17', hour: null, until: null, lastDay: null, hourIs: 'not_known', timezone: null, at: null, state: 'out', dayIs: null, knownOn: '2026-11-18' }
  expect(parseEarnings(answer([{ eventId: 'e', eventStatus: 'reported', epsActual: 0, when }])).rows[0]).toMatchObject({ epsActual: 0, epsEstimate: null, when })
  expect(() => parseEarnings(answer([{ eventId: 'e', eventStatus: 'reported', reportDate: '2026-11-17' }]))).toThrow()
  expect(() => parseMetrics({ available: true, rows: 'x' })).toThrow()
  expect(() => parseMetrics({ available: false, rows: [] })).toThrow('The section could not be read.')
})

test('repeated rows keep their own key, and only https opens', () => {
  const filing = { eventId: 'f', formType: '8-K' }
  expect(parseFilings(answer([{ ...filing, filingUrl: 'https://www.sec.gov/x' }, { ...filing, filingUrl: 'javascript:alert(1)' }, { ...filing, eventId: 'g', filingUrl: 'https://a:b@example.com/' }])).rows.map(({ key, url }) => [key, url]))
    .toEqual([['f', 'https://www.sec.gov/x'], ['f|2', null], ['g', null]])
  expect(parseActions(answer([{ eventId: 'a', actionType: 'split', splitRatioText: '4:1' }])).rows[0]).toMatchObject({ cash: null, ratio: '4:1' })
})

test('a small number does not become a zero', () => {
  expect(numberText(0)).toBe('0')
  expect(numberText(1234567.5)).toBe('1,234,567.5')
  expect(numberText(0.0000001)).toBe('1.000e-7')
})
