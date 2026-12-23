import { count, day, instant, list, MalformedAnswer, nullable, oneOf, ratio, row, text, type Reader } from '../answers/shape'
import type { RowRecord } from '../payload'

// The section `history_cuts` of the quality answer: the starts of price history that were removed,
// the plan to restore each one and what was decided about it. Null: not there, or not known. What
// was there and can't be read has its name in `malformed`.

type CutPart = 'floor' | 'last_floor_hit' | 'plan' | 'decision' | 'restored'

type Days = { from: string; to: string }
/** A change is a share of the earlier price, never a price. */
export type PlanChecks = {
  source: string; checkedAt: string; period: Days; sessions: number; rows: number; excludedDays: number
  largestMove: { date: string; change: number } | null
  overlap: { sessions: number; difference: number }
  junction: { open: number; adjustment: number }
  dividends: number; splits: number
}
type Partly<T> = { [K in keyof T]: T[K] | null }
/** A refused plan has only what the check could reach. */
export type RestorationPlan = { state: 'ready'; digest: string; checks: PlanChecks } | { state: 'refused'; reasons: string[]; checks: Partly<PlanChecks> }
export type CutDecision = { decision: 'approve' | 'reject'; at: string; attempt: number; jobId: string; status: 'queued' | 'running' | 'completed' | 'failed'; error: string | null }
export type HistoryCut = {
  symbol: string
  floor: { removed: Days; firstKept: string; rows: number } | null
  /** `kept`: the days the source was asked for and that were kept out. They say nothing of rows that exist. */
  asked: { kept: Days; rows: number | null; at: string; times: number } | null
  plan: RestorationPlan | null
  decision: CutDecision | null
  restored: { at: string; period: Days; rows: number } | null
  repair: 'pending' | 'done' | 'unknown'
  malformed: readonly string[]
}

const DIGEST = /^[0-9a-f]{64}$/
// The form of the backend: one that it sends and this page refused would hide every other cut.
const TICKER = /^[A-Z0-9^][A-Z0-9.^=/-]{0,63}$/

const days = (item: RowRecord, from: string, to: string): Days => ({ from: day(item[from]), to: day(item[to]) })

const readChecks: Reader<PlanChecks> = value => {
  const plan = row(value), prefix = row(plan.prefix), overlap = row(plan.overlap), junction = row(plan.junction), actions = row(plan.corporate_actions)
  return {
    source: text(plan.source), checkedAt: instant(plan.checked_at), period: days(prefix, 'first_date', 'last_date'), sessions: count(prefix.sessions), rows: count(prefix.rows), excludedDays: count(prefix.excluded_days),
    largestMove: nullable(readMove)(prefix.largest_move), overlap: { sessions: count(overlap.sessions), difference: ratio(overlap.adj_close_max_relative_difference) },
    junction: { open: ratio(junction.open_to_close_change), adjustment: ratio(junction.adjustment_factor_change) }, dividends: count(actions.dividends), splits: count(actions.splits),
  }
}
const readMove: Reader<{ date: string; change: number }> = value => { const move = row(value); return { date: day(move.date), change: ratio(move.change) } }

/** Each value alone: a refused plan stops where the check stopped. */
const readPartly: Reader<Partly<PlanChecks>> = value => {
  const plan = row(value), part = (name: string) => nullable(row)(plan[name]) ?? {}
  const prefix = part('prefix'), overlap = part('overlap'), junction = part('junction'), actions = part('corporate_actions')
  const all = <T>(values: readonly unknown[], read: () => T): T | null => values.some(value => value === null || value === undefined) ? null : read()
  const one = <T>(value: unknown, read: Reader<T>): T | null => all([value], () => read(value))
  return {
    source: one(plan.source, text), checkedAt: one(plan.checked_at, instant), period: all([prefix.first_date, prefix.last_date], () => days(prefix, 'first_date', 'last_date')),
    sessions: one(prefix.sessions, count), rows: one(prefix.rows, count), excludedDays: one(prefix.excluded_days, count), largestMove: one(prefix.largest_move, readMove),
    overlap: all([overlap.sessions, overlap.adj_close_max_relative_difference], () => ({ sessions: count(overlap.sessions), difference: ratio(overlap.adj_close_max_relative_difference) })),
    junction: all([junction.open_to_close_change, junction.adjustment_factor_change], () => ({ open: ratio(junction.open_to_close_change), adjustment: ratio(junction.adjustment_factor_change) })),
    dividends: one(actions.dividends, count), splits: one(actions.splits, count),
  }
}

const readPlan: Reader<RestorationPlan> = value => {
  const plan = row(value), state = oneOf('ready', 'refused')(plan.state), reasons = list(text)(plan.reasons)
  if (state === 'refused') {
    if (reasons.length === 0) throw new MalformedAnswer('A refused plan has a reason.')
    return { state, reasons, checks: readPartly(plan) }
  }
  const digest = text(plan.digest)
  if (reasons.length > 0 || !DIGEST.test(digest)) throw new MalformedAnswer('A ready plan has a digest and no reason.')
  return { state, digest, checks: readChecks(plan) }
}

const readDecision: Reader<CutDecision> = value => {
  const item = row(value)
  return { decision: oneOf('approve', 'reject')(item.decision), at: instant(item.decided_at), attempt: count(item.attempt), jobId: text(item.job_id),
    status: oneOf('queued', 'running', 'completed', 'failed')(item.status), error: nullable(text)(item.error_code) }
}

const readCut: Reader<HistoryCut> = value => {
  const item = row(value), symbol = text(item.symbol)
  if (!TICKER.test(symbol)) throw new MalformedAnswer('Not a ticker.')
  const malformed = new Set(list(text)(item.malformed))
  // A field that did not come is as good as one that can't be read.
  const part = <T>(name: CutPart, read: Reader<T>): T | null => {
    try { return nullable(read)(item[name]) } catch { malformed.add(name); return null }
  }
  return {
    symbol,
    floor: part('floor', value => { const floor = row(value); return { removed: days(floor, 'first_removed_date', 'last_removed_date'), firstKept: day(floor.first_kept_date), rows: count(floor.removed_rows) } }),
    asked: part('last_floor_hit', value => { const hit = row(value); return { kept: days(hit, 'first_dropped_date', 'last_dropped_date'), rows: nullable(count)(hit.rows), at: instant(hit.last_seen_at), times: count(hit.hits) } }),
    plan: part('plan', readPlan), decision: part('decision', readDecision),
    restored: part('restored', value => { const receipt = row(value); return { at: instant(receipt.restored_at), period: days(receipt, 'first_date', 'last_date'), rows: count(receipt.rows) } }),
    repair: item.repair === 'pending' || item.repair === 'done' ? item.repair : 'unknown', malformed: [...malformed],
  }
}

export const readCuts: Reader<HistoryCut[]> = list(readCut)
