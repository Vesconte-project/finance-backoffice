import { listedTicker } from '../admin-api/input'
import type { TickerRequest } from '../answers/tickers-requests'
import { parseTickerIndex, type TickerIndex } from '../answers/tickers-index'
import { missingRequired } from '../ops/coverage'
import { reviewOverdue } from '../ops/counters'
import { DOMAIN_NAMES, exchangeName, registryName, suspensionReason, type Name } from '../ops/names'
import { readState, type ReadFailure, type ReadState } from '../ops/read'
import { formatTimestamp } from '../ui/format'
import type { Session } from '../ui/scale'
import type { StatusView } from '../ui/status'
import { kept } from './address'
import { readRegistry, type RegistryReading } from './registry'
import { parseSessions, parseTickerEntity, parseTickerSummary, parseTracked, type Close, type Sessions, type TickerEntity, type TickerSummary, type TrackedReading } from './ticker-answers'
import { LIST_DOMAINS } from './tickers'

// What the page of one ticker says, from readings that can each be missing. Null always means
// not known.

/** The symbol of the address. `readable`: the reads of one ticker accept it. */
export function symbolOf(segment: string): { symbol: string; readable: boolean } {
  let symbol = segment
  try { symbol = decodeURIComponent(segment) } catch { /* It stays as it came. */ }
  symbol = symbol.trim().toUpperCase()
  return { symbol, readable: kept(listedTicker, symbol) === symbol }
}

export const WINDOW_DAYS = 95
export const windowStart = (now: string): string => new Date(Date.parse(now) - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10)
const SHOWN_SESSIONS = 60

export type TickerReadings = {
  summary: ReadState<TickerSummary>; registry: ReadState<RegistryReading>; tracked: ReadState<TrackedReading>
  index: ReadState<TickerIndex>; entity: ReadState<TickerEntity | null>; sessions: ReadState<Sessions>
}

/** What the header says, and so what every view of the ticker reads. */
export async function readTicker(symbol: string, now: Date): Promise<TickerReadings> {
  const start = windowStart(now.toISOString()), end = now.toISOString().slice(0, 10)
  const [summary, registry, tracked, index, entity, sessions] = await Promise.all([
    readState('tickers.summary', { params: { ticker: symbol } }, parseTickerSummary), readRegistry(symbol),
    readState('data-control.coverage', { query: { search: symbol, limit: 1000 } }, parseTracked(symbol)), readState('market.index', {}, parseTickerIndex),
    readState('entities.resolve', { query: { symbol } }, parseTickerEntity),
    readState('data-ops.coverage', { query: { domain: 'market', entity_key: symbol, start_date: start, end_date: end } }, parseSessions),
  ])
  return { summary, registry, tracked, index, entity, sessions }
}

/** The symbol itself was refused. A filter that is refused names another parameter. */
export const symbolRefused = (reading: ReadState<unknown>): boolean => reading.state === 'invalid' && reading.message === 'Invalid parameters: ticker'

// Only a summary that says it has no such ticker, with the registry and the tracked list read
// to the end, proves that there is none. `failed`: what was not read. `notServed`: the lists this
// backend does not have, when nothing else failed.
export function existence({ summary, registry, tracked }: TickerReadings): { state: 'exists' | 'absent' | 'refused' } | { state: 'unchecked'; failed: ReadFailure | null; notServed: string[] } {
  if (symbolRefused(summary)) return { state: 'refused' }
  if (summary.state === 'ok' || (registry.state === 'ok' && registry.data.entries.length) || (tracked.state === 'ok' && tracked.data.row)) return { state: 'exists' }
  const failures = Object.entries({ registry, 'tracked list': tracked, summary }).flatMap(([name, reading]) => reading.state === 'ok' || reading.state === 'not_found' ? [] : [{ name, reading: reading as ReadFailure }])
  // Asking again can only help with the others.
  const failed = failures.find(({ reading }) => reading.state !== 'not_served')?.reading ?? failures[0]?.reading
  return !failed && registry.state === 'ok' && registry.data.whole && tracked.state === 'ok' && tracked.data.whole ? { state: 'absent' } : { state: 'unchecked', failed: failed ?? null, notServed: failed?.state === 'not_served' ? failures.map(({ name }) => `the ${name}`) : [] }
}

/** The one entry of the registry. Null when there is none, or more than one. */
export const onlyEntry = ({ registry }: Pick<TickerReadings, 'registry'>): TickerRequest | null => registry.state === 'ok' && registry.data.entries.length === 1 ? registry.data.entries[0] : null

export const UNREGISTERED = 'legacy_unregistered'

/** The state in the registry, by each of the two answers that have it. */
export function registryStates({ summary, registry }: Pick<TickerReadings, 'summary' | 'registry'>): { summary: string | null; registry: string | null } {
  const states = registry.state === 'ok' ? [...new Set(registry.data.entries.map(({ status }) => status))] : null
  return { summary: summary.state === 'ok' ? summary.data.lifecycle : null,
    registry: states === null ? null : states.length === 1 ? states[0] : !states.length && registry.state === 'ok' && registry.data.whole ? UNREGISTERED : null }
}
export const registryState = (readings: Pick<TickerReadings, 'summary' | 'registry'>): string | null => {
  const { summary, registry } = registryStates(readings)
  return summary ?? registry
}

export type TickerListing = { exchange: Name | null; mic: string | null; currency: string | null; /** Why a value above is null. */ missing: 'not_recorded' | 'not_known'; currencyMissing: 'not_recorded' | 'not_known' }

export function tickerListing(readings: Pick<TickerReadings, 'summary' | 'registry'>): TickerListing {
  const { summary, registry } = readings, entry = onlyEntry(readings)
  const asset = summary.state === 'ok' ? summary.data.asset : null
  const none = summary.state === 'ok' || Boolean(entry) || (registry.state === 'ok' && !registry.data.entries.length && registry.data.whole)
  const missing = none ? 'not_recorded' as const : 'not_known' as const
  const mic = asset ? asset.mic : entry?.exchange_mic ?? null
  // The summary writes pence (GBp) as pounds. The registry has the unit as it is.
  const pounds = asset?.currency === 'GBP' && !entry
  return { mic, exchange: exchangeName(asset ?? { mic, exchange: entry?.exchange ?? null }), currency: entry?.currency ?? (pounds ? null : asset?.currency ?? null), missing, currencyMissing: pounds ? 'not_known' : missing }
}

export function tickerName(symbol: string, { index, entity }: Pick<TickerReadings, 'index' | 'entity'>): string {
  const listed = index.state === 'ok' ? index.data.items.find(item => item.symbol === symbol)?.name : null
  return listed ?? (entity.state === 'ok' ? entity.data?.legalName : null) ?? symbol
}

const US = ['XNYS', 'XNAS', 'XASE', 'ARCX', 'BATS', 'XNGS', 'XNMS', 'XNCM', 'OTCM', 'XOTC', 'IEXG']
const SAME_CALENDAR = new Map([...US.map(mic => [mic, 'XNYS'] as const), ['XNSE', 'XBOM'], ['XSHE', 'XSHG']])

// The backend says `unknown_exchange_calendar` when it does not know the calendar. An older one
// uses the calendar of New York there, where a holiday of another country would look like a gap.
export function isCalendarProven(calendar: string, mic: string | null): boolean {
  if (!mic) return false
  const own = SAME_CALENDAR.get(mic) ?? mic
  return calendar === `${own.toLowerCase()}_trading_sessions_v1` || (calendar === 'us_market_trading_days_v1' && own === 'XNYS')
}

export type SessionDay = Session & { close: number | null }
export type SessionsView = {
  /** From the first stored session, at most 60. Empty: none is stored in the window. */
  days: SessionDay[]
  proven: boolean
  /** The last published session, when the window goes past it. */
  end: string | null
  missing: string[]
}

/** Each expected session with its close. Null when neither answer was read. */
export function sessionsView({ sessions, closes, mic, firstPrice, now }: { sessions: Sessions | null; closes: readonly Close[] | null; mic: string | null; firstPrice: string | null; now: string }): SessionsView | null {
  if (!sessions && !closes) return null
  const proven = sessions !== null && isCalendarProven(sessions.calendar, mic), today = now.slice(0, 10), end = sessions?.end ?? null
  // Nothing says that these days were sessions. One with a close comes back below.
  const isUnplaced = (date: string, status: string) => status === 'unknown' && (sessions?.calendar === 'unknown_exchange_calendar' || (end !== null && date > end))
  const days = new Map<string, SessionDay>()
  for (const { date, status } of sessions?.days ?? []) {
    if (status === 'not_expected' || isUnplaced(date, status)) continue
    days.set(date, { date, state: status === 'ok' ? 'stored' : status === 'missing' && proven && date < today ? 'missing' : 'unknown', close: null })
  }
  // A close is a stored session, whatever the calendar expects. Without the calendar nothing says where the gaps are.
  for (const { date, close } of closes ?? []) days.set(date, { date, close, state: sessions ? 'stored' : 'unknown' })
  const all = [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
  const first = sessions ? all.findIndex(({ state }) => state === 'stored') : 0
  // Before the first price the ticker may not have been listed.
  const from = first >= 0 && firstPrice && firstPrice < all[0].date ? 0 : first
  const shown = first < 0 ? [] : all.slice(from).slice(-SHOWN_SESSIONS)
  return { days: shown, proven, end, missing: shown.filter(({ state }) => state === 'missing').map(({ date }) => date) }
}

/** The sentence at the right of the chart. */
export function sessionsNote(days: readonly SessionDay[]): string {
  const closes = days.filter(({ close }) => close !== null).length, unread = days.some(({ state, close }) => state === 'stored' && close === null)
  return unread ? `${closes} close${closes === 1 ? '' : 's'} in ${days.length} sessions` : `${days.length} session${days.length === 1 ? '' : 's'}`
}

export const dayText = (value: string | null, now: string): string | null => {
  const read = formatTimestamp(value, { format: 'day', now })
  return read.state === 'ok' ? read.text : null
}

const STATES = new Map<string, StatusView>([['pending_validation', { status: 'queued', label: 'Pending validation' }], ['rejected', { status: 'refused', label: 'Rejected' }]])

// No session is stored in the window. The summary decides, and without it only sessions that were
// each read as missing prove it.
function isWithoutPrices({ summary, sessions }: TickerReadings, now: string): boolean {
  if (summary.state === 'ok') return summary.data.lastPrice === null || summary.data.lastPrice < windowStart(now)
  const due = sessions.state === 'ok' ? sessions.data.days.filter(({ status }) => status !== 'not_expected') : []
  return due.length > 0 && due.every(({ status }) => status === 'missing')
}

/** The marks of the header, and in `unread` what it cannot say. */
export function tickerStatuses(readings: TickerReadings, now: string): { statuses: StatusView[]; unread: string[] } {
  const { tracked, sessions, summary } = readings, state = registryState(readings), name = registryName(state)
  const statuses: StatusView[] = [], unread: string[] = []
  if (!name) statuses.push({ status: 'unknown', label: 'Registry state not known' })
  else if (state !== 'active') statuses.push(STATES.get(state ?? '') ?? { status: 'partial', label: name })

  const row = tracked.state === 'ok' ? tracked.data.row : null
  if (row) {
    const missing = LIST_DOMAINS.filter(domain => row.domains[domain].state === 'missing' && row.domains[domain].coverageClass === 'required')
    if (missing.length) statuses.push({ status: 'missing', label: missing.length === 1 ? `${DOMAIN_NAMES[missing[0]]} missing` : `${missing.length} domains missing` })
    if (missingRequired(row) === null) unread.push('Not every required domain was verified')
  } else unread.push(tracked.state === 'ok' && tracked.data.whole ? 'Not in the tracked list' : 'Coverage not known')

  const view = sessionsView({ sessions: sessions.state === 'ok' ? sessions.data : null, closes: null, mic: tickerListing(readings).mic, firstPrice: summary.state === 'ok' ? summary.data.firstPrice : null, now })
  if (!view) unread.push('Sessions not known')
  else if (view.missing.length) statuses.push({ status: 'missing', label: view.missing.length === 1 ? `${dayText(view.missing[0], now)} price missing` : `${view.missing.length} prices missing` })
  else if (!view.days.length) unread.push(isWithoutPrices(readings, now) ? `No price stored in ${WINDOW_DAYS} days` : 'Sessions not known')
  else if (!view.proven || view.end !== null) unread.push('Sessions not verified')
  return { statuses, unread }
}

/** Under the header of a suspended ticker. Null for any other. */
export function suspensionLine(readings: Pick<TickerReadings, 'summary' | 'registry'>, now: string): { text: string; overdue: boolean } | null {
  if (registryState(readings) !== 'suspended') return null
  const entry = onlyEntry(readings), summary = readings.summary.state === 'ok' && readings.summary.data.lifecycle === 'suspended' ? readings.summary.data : null
  if (!summary && !entry) return null
  const since = summary?.suspendedAt ?? entry?.suspended_at ?? null, review = summary?.reviewBy ?? entry?.review_by ?? null
  const reason = summary ? reasonText(summary.suspensionReason) : suspensionReason(entry!.suspension_reason)
  return { text: `Suspended since ${dayText(since, now) ?? 'a date not recorded'}. ${reason === 'Not recorded' ? 'Reason not recorded' : reason === 'Not recognised' ? 'Reason not recognised' : reason}. Review by ${dayText(review, now) ?? 'a date not recorded'}.`,
    overdue: reviewOverdue({ review_overdue: entry?.review_overdue ?? undefined, review_by: review }, new Date(now)) === true }
}

/** The reason of a suspension in the answers that send only its code. */
export const reasonText = (reason: string | null): string => suspensionReason(reason === null ? { state: 'not_recorded' } : { state: 'known', code: reason })
