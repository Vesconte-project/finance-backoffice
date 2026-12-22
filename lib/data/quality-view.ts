import type { StatusView } from '../ui/status'
import type { CoverageSession, DerivedHistory, PriceDay, Quality, ScorecardDates, Section, TechnicalCoverage, UnjudgedGroup } from './quality'
import type { DomainRow } from './domains'

// What the quality answer lets the page say. None of it is a verdict on the data.

// The sessions of every exchange, the newest first.
export type SessionRow = CoverageSession & { key: string; group: string; view: StatusView | { word: 'Settled' } }

export function sessionRows({ exchanges, build }: Pick<TechnicalCoverage, 'exchanges' | 'build'>): SessionRow[] {
  return exchanges
    .flatMap(({ group, sessions }) => sessions.map(session => ({ ...session, group, key: `${group}~${session.date}`, view: sessionView(session.state, build.settlement) })))
    .sort((a, b) => b.date.localeCompare(a.date) || a.group.localeCompare(b.group))
}

function sessionView(state: string, settlement: string): SessionRow['view'] {
  if (state === 'judged' && settlement === 'ok') return { word: 'Settled' }
  if (state === 'provisional') return { status: 'unknown', label: 'Provisional' }
  return state === 'not_judged' ? { status: 'unknown', label: 'Not judged' } : { status: 'unknown' }
}

export function dayNote({ dayState, weekdayWithoutRows }: PriceDay): { text: string; muted: boolean } | null {
  if (dayState === 'in_progress') return { text: 'Still running', muted: true }
  if (dayState !== 'closed' || weekdayWithoutRows === null) return { text: 'Not verified', muted: false }
  return weekdayWithoutRows ? { text: 'No rows on a weekday', muted: false } : null
}

// The largest day is the whole bar. Without one there are no bars.
export const largestDay = (days: readonly PriceDay[]): number => Math.max(0, ...days.map(({ rows }) => rows ?? 0))

export type YearsFailing = { kind: 'years'; years: string[] } | { kind: 'none' } | { kind: 'short_history' } | { kind: 'not_known' }
export function yearsFailing({ years, coversTwoLaps }: DerivedHistory): YearsFailing {
  const failing = years.filter(({ failures }) => failures !== null && failures >= 2)
  if (failing.length > 0) return { kind: 'years', years: failing.map(({ year, failures }) => `${year} (${failures} failures)`) }
  if (coversTwoLaps === null || years.some(({ failures }) => failures === null)) return { kind: 'not_known' }
  return coversTwoLaps ? { kind: 'none' } : { kind: 'short_history' }
}

export const interruptedYears = ({ years }: DerivedHistory): string[] =>
  years.filter(({ interruptions }) => interruptions !== null && interruptions > 0).map(({ year, interruptions }) => `${year} was interrupted ${interruptions} ${interruptions === 1 ? 'time' : 'times'}.`)

const STOPPED = 'too_few_expected_on_settled_session'
const REASONS = new Map([
  ['too_few_companies', 'Below the minimum to judge'], ['only_provisional_sessions', 'Only provisional sessions'],
  [STOPPED, 'Too few companies had recent prices to judge this exchange. Its prices may have stopped.'],
])
export const unjudgedReason = (reason: string): string => REASONS.get(reason) ?? 'Reason not known'
// An exchange whose prices may have stopped comes first.
export const unjudgedFirst = (groups: readonly UnjudgedGroup[]): UnjudgedGroup[] =>
  [...groups].sort((a, b) => Number(b.reason === STOPPED) - Number(a.reason === STOPPED))

export function newerQueueBuild(newer: string | null): string | null {
  if (newer === null) return null
  if (newer === 'running') return 'A newer build is running.'
  if (newer === 'running_stale') return 'A newer build stopped without an end.'
  return newer === 'failed' || newer === 'abandoned' ? 'A newer build failed.' : 'A newer build has not finished.'
}

// Null also when the scorecard was not read: the page then says nothing of it.
export function scorecardWarning(section: Section<ScorecardDates>): { title: string; description: string } | null {
  if (section.state !== 'read') return null
  const { latestIsPartial, previousIsPartial, latestCompanies, fullestCompanies } = section.data
  if (latestIsPartial) return { title: `The newest scorecard covers ${latestCompanies} of ${fullestCompanies} companies.`, description: 'Rankings may be incomplete.' }
  return previousIsPartial ? { title: 'The previous scorecard was partial.', description: 'The market briefing may be incomplete.' } : null
}

// Prices, active tickers and domains all read, and all at zero: a missing privilege looks like this.
export function everythingZero({ prices, settled }: Pick<Quality, 'prices' | 'settled'>, domains: readonly DomainRow[]): boolean {
  return (prices.state === 'no_rows' || prices.state === 'read') && prices.data.every(({ rows }) => rows === 0)
    && (settled.state === 'no_rows' || settled.state === 'read') && settled.data.exchanges.every(({ active }) => active === 0)
    && domains.every(({ newest }) => newest.kind === 'none')
}
