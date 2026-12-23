import { absent, code, count, day, flag, instant, list, MalformedAnswer, nullable, row, text, type Reader } from '../answers/shape'
import type { RowRecord } from '../payload'
import { readCuts, type HistoryCut } from './history-cuts'

// GET /v1/admin/data-control/quality. It answers 200 also when a part of it failed, so each
// section has its own state and a section that cannot be read takes nothing from the others.

export type PartCode = 'truncated' | 'newer_build_unfinished' | 'other'
export type Section<T> =
  // `part`: why the numbers are not the whole answer. Null when the section was read whole.
  | { state: 'read'; data: T; part: PartCode | null }
  // The source should have rows and gave none. Never a zero. `data` is what came beside the rows.
  | { state: 'no_rows'; data: T }
  // `not_served`: this backend is older than the section.
  | { state: 'not_recorded' | 'unavailable' | 'malformed' | 'not_served' }

// Null: not known.
export type PriceDay = { date: string; rows: number | null; dayState: string; weekdayWithoutRows: boolean | null }
export type CoverageSession = { date: string; state: string; expected: number | null; usablePrice: number | null; written: number | null }
export type UnjudgedGroup = { group: string; companies: number | null; reason: string }
export type TechnicalCoverage = {
  build: { endedAt: string | null; settlement: string; newerWithoutCoverage: string | null }
  unrecognizedGroups: number | null
  exchanges: { group: string; sessions: CoverageSession[] }[]
  unjudgedGroups: UnjudgedGroup[] | null
}
export type PriceQueue = { total: number | null; blocked: number | null; logicalDate: string | null; observedAt: string | null; buildStatus: string; newerUnfinished: string | null }
export type DerivedHistory = { years: { year: number; failures: number | null; interruptions: number | null }[]; coversTwoLaps: boolean | null }
export type SettledPrices = {
  exchanges: { mic: string; session: string | null; active: number | null; withPrice: number | null; withoutPrice: number | null }[]
  exchangeNotRecorded: number | null; exchangeNotMapped: number | null; symbolNotRecorded: number | null
}
export type ScorecardDates = { latestCompanies: number; fullestCompanies: number; latestIsPartial: boolean | null; previousIsPartial: boolean | null }

export type Quality = {
  // The backend keeps its answer for a minute, so this is the hour of the reading.
  generatedAt: string
  prices: Section<PriceDay[]>
  coverage: Section<TechnicalCoverage>
  queue: Section<PriceQueue>
  history: Section<DerivedHistory>
  settled: Section<SettledPrices>
  scorecard: Section<ScorecardDates>
  cuts: Section<HistoryCut[]>
}

// A value the block can show without: what cannot be read is not known.
const known = <T>(read: Reader<T>): Reader<T | null> => value => {
  try { return absent(read)(value) } catch { return null }
}

export function parseQuality(payload: unknown): Quality {
  const answer = row(payload), entries = list(value => value)(answer.sections)
  const section = <T>(key: string, read: Reader<T>) => readSection(answer, entries, key, read)
  return {
    generatedAt: instant(answer.generated_at),
    prices: section('prices_by_day', value => list(readDay)(value).sort((a, b) => b.date.localeCompare(a.date))),
    coverage: section('technical_coverage', readCoverage),
    queue: section('adjusted_price_queue', readQueue),
    history: section('derived_history', readHistory),
    settled: section('settled_prices', readSettled),
    scorecard: section('scorecard_dates', readScorecard),
    // An older backend sends neither the entry nor the field. One without the other is an answer that can't be read.
    cuts: answer[CUTS] === undefined && !entries.some(value => known(row)(value)?.key === CUTS) ? { state: 'not_served' } : section(CUTS, readCuts),
  }
}
const CUTS = 'history_cuts'

function readSection<T>(answer: RowRecord, entries: unknown[], key: string, read: Reader<T>): Section<T> {
  try {
    const entry = entries.map(value => known(row)(value)).find(value => value?.key === key)
    if (!entry) return { state: 'malformed' }
    const status = text(entry.status), error = nullable(code)(entry.error_code)
    if (status === 'unavailable') return { state: error === 'not_recorded' ? 'not_recorded' : 'unavailable' }
    if (status !== 'ok' && status !== 'partial') throw new MalformedAnswer('Unknown state of a section.')
    const data = read(answer[key])
    if (error === 'empty') return { state: 'no_rows', data }
    if (status === 'ok' && error === null) return { state: 'read', data, part: null }
    return { state: 'read', data, part: error === 'truncated' || error === 'newer_build_unfinished' ? error : 'other' }
  } catch { return { state: 'malformed' } }
}

const readDay: Reader<PriceDay> = value => {
  const item = row(value)
  return { date: day(item.date), rows: known(count)(item.rows), dayState: known(code)(item.day_state) ?? 'unknown', weekdayWithoutRows: known(flag)(item.weekday_without_rows) }
}

const readSession: Reader<CoverageSession> = value => {
  const item = row(value), state = known(code)(item.state) ?? 'unknown', judged = state === 'judged'
  const counted = (value: unknown) => judged ? known(count)(value) : null
  return { date: day(item.date), state, expected: counted(item.expected), usablePrice: counted(item.usable_price), written: counted(item.written) }
}

const readCoverage: Reader<TechnicalCoverage> = value => {
  const item = row(value), build = row(item.technical_build)
  return {
    build: { endedAt: known(instant)(build.ended_at), settlement: known(code)(build.settlement) ?? 'unknown', newerWithoutCoverage: absent(code)(build.newer_without_coverage) },
    unrecognizedGroups: known(count)(item.unrecognized_groups),
    exchanges: list(value => { const group = row(value); return { group: text(group.group), sessions: list(readSession)(group.sessions) } })(item.exchange_coverage),
    unjudgedGroups: known(list(readUnjudged))(item.unjudged_groups),
  }
}

const readUnjudged: Reader<UnjudgedGroup> = value => {
  const item = row(value)
  return { group: text(item.group), companies: known(count)(item.companies), reason: known(code)(item.reason) ?? 'unknown' }
}

const readQueue: Reader<PriceQueue> = value => {
  const item = row(value)
  return { total: known(count)(item.queue_total), blocked: known(count)(item.blocked_in_queue), logicalDate: known(day)(item.logical_date), observedAt: known(instant)(item.observed_at),
    buildStatus: known(code)(item.build_status) ?? 'unknown', newerUnfinished: absent(code)(item.newer_unfinished) }
}

const readHistory: Reader<DerivedHistory> = value => {
  const item = row(value)
  return { coversTwoLaps: known(flag)(item.covers_two_laps), years: list(value => {
    const year = row(value)
    return { year: count(year.year), failures: known(count)(year.failed_since_success), interruptions: known(count)(year.interrupted_since_success) }
  })(item.years) }
}

const readSettled: Reader<SettledPrices> = value => {
  const item = row(value)
  return {
    exchanges: list(value => {
      const exchange = row(value), session = known(day)(exchange.session)
      const counted = (value: unknown) => session === null ? null : known(count)(value)
      return { mic: text(exchange.mic), session, active: known(count)(exchange.active), withPrice: counted(exchange.with_price), withoutPrice: counted(exchange.without_price) }
    })(item.exchanges),
    exchangeNotRecorded: known(count)(item.exchange_not_recorded), exchangeNotMapped: known(count)(item.exchange_not_mapped), symbolNotRecorded: known(count)(item.symbol_not_recorded),
  }
}

const readScorecard: Reader<ScorecardDates> = value => {
  const item = row(value)
  return { latestCompanies: count(item.latest_companies), fullestCompanies: count(item.fullest_companies), latestIsPartial: known(flag)(item.latest_is_partial), previousIsPartial: known(flag)(item.previous_is_partial) }
}
