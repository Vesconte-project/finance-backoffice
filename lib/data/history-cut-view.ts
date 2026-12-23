import { registryTicker } from '../admin-api/input'
import type { StatusView } from '../ui/status'
import type { HistoryCut } from './history-cuts'
import { rangeText } from './names'
import type { Section } from './quality'

// What the pages say of a cut history: its state, the closed codes in words and what can be decided.

const REASONS = new Map([
  ['FLOOR_INVALID', 'The record of the cut is not valid.'],
  ['STORED_ROWS_BEFORE_FLOOR', 'There are stored prices from before the cut.'],
  ['CORRECTION_IN_PROGRESS', 'A price correction touches this period, or its state could not be read.'],
  ['CALENDAR_UNAVAILABLE', 'There is no trading calendar for the whole period.'],
  ['SOURCE_UNAVAILABLE', 'The source did not answer or sent nothing.'],
  ['SOURCE_INVALID_ROWS', 'The source sent invalid rows, or a split on the wrong day.'],
  ['SOURCE_MISSING_SESSIONS', 'The source does not have every session.'],
  ['OVERLAP_TOO_SHORT', 'Our own series misses sessions that the check compares.'],
  ['OVERLAP_DIFFERS', 'The source and our series differ on days that both have.'],
  ['ADJUSTMENT_JUMP_IN_PREFIX', 'Inside the period, an adjustment, dividend or split does not fit the prices.'],
  ['ADJUSTMENT_JUMP_AT_JUNCTION', 'Where the two series meet, an adjustment, dividend or split does not fit the prices.'],
  ['PRICE_JUMP_AT_JUNCTION', 'The price jumps where the two series meet.'],
  ['PRICE_JUMP_IN_PREFIX', 'Inside the period, a price is 10 times the one before it or more, or a tenth or less.'],
  ['LISTING_SUSPENDED', 'The listing is suspended, so its indicators would not be rebuilt.'],
])
/** Null for a code this page does not know: the code itself is shown. */
export const refusalText = (code: string): string | null => REASONS.get(code) ?? null

const ERRORS = new Map([
  ['PREFIX_RESTORE_INVALID_REQUEST', 'The worker refused the request as not valid.'],
  ['PREFIX_RESTORE_DECISION_NOT_FOUND', 'The worker did not find the decision.'],
  ['PREFIX_RESTORE_ADMISSION_CLOSED', 'Writes were closed at that time.'],
  ['PREFIX_RESTORE_ADMISSION_UNAVAILABLE', 'The worker could not check that writes were open.'],
  ['PREFIX_RESTORE_FLOOR_MISSING', 'The worker found no cut to undo.'],
  ['PREFIX_RESTORE_PLAN_CHANGED', 'The plan was not the same when the job ran.'],
  ['PREFIX_RESTORE_PLAN_REFUSED', 'The check refused the plan when the job ran.'],
  ['PREFIX_RESTORE_SOURCE_UNAVAILABLE', 'The source did not answer when the job ran.'],
  ['PREFIX_RESTORE_LOCK_TIMEOUT', 'Other work was using these prices.'],
  ['PREFIX_RESTORE_FAILED', 'The worker could not finish.'],
  ['worker_answer_unknown', 'The worker did not answer in time. The job may still run.'],
  ['unrecognized', 'The error of the worker is not a known one.'],
])
/** The same for the closed error of the job. */
export const restoreErrorText = (code: string): string | null => ERRORS.get(code) ?? null

const PARTS = new Map([['floor', 'The record of the cut'], ['last_floor_hit', 'The last time the source was asked'], ['plan', 'The plan'], ['decision', 'The last decision'], ['restored', 'The record of the restored prices']])
export const partName = (part: string): string => PARTS.get(part) ?? part

/** The write takes only the form of the registry, and an index such as ^GSPC has another. */
function takesDecisions(symbol: string): boolean {
  try { return registryTicker.parse(symbol) === symbol } catch { return false }
}

export type CutState = 'ready' | 'not_decidable' | 'refused' | 'not_checked' | 'queued' | 'running' | 'failed' | 'no_answer' | 'no_record' | 'rejected' | 'restored' | 'unreadable'

/** Only a record of the restored prices says that they are back: a job that ended is not one. */
export function cutState({ symbol, restored, plan, decision, malformed }: HistoryCut): CutState {
  if (restored) return 'restored'
  if (malformed.includes('restored') || malformed.includes('plan')) return 'unreadable'
  if (plan?.state === 'refused') return 'refused'
  if (malformed.includes('decision')) return 'unreadable'
  if (!decision) return !plan ? 'not_checked' : takesDecisions(symbol) ? 'ready' : 'not_decidable'
  if (decision.decision === 'reject') return 'rejected'
  if (decision.status === 'failed' && decision.error === 'worker_answer_unknown') return 'no_answer'
  return decision.status === 'completed' ? 'no_record' : decision.status
}

const INDICATORS = { pending: 'indicators pending', done: 'indicators done', unknown: 'indicators not known' } as const
/** A state of the table, or a word when nothing is left to do about the prices. */
export function cutView(cut: HistoryCut): StatusView | { word: string } {
  switch (cutState(cut)) {
    case 'ready': return { status: 'queued', label: 'Ready to decide' }
    case 'not_decidable': return { status: 'unknown', label: 'Can’t be decided here' }
    case 'refused': return { status: 'refused', label: 'Plan refused' }
    case 'not_checked': return { status: 'unknown', label: 'Not checked yet' }
    case 'queued': return { status: 'queued', label: 'Approved, waiting' }
    case 'running': return { status: 'running', label: 'Approved, running' }
    case 'failed': return { status: 'failed', label: 'Approved, failed' }
    case 'no_answer': return { status: 'unknown', label: 'Approved, not known' }
    case 'no_record': return { status: 'unknown', label: 'Ended, not verified' }
    case 'rejected': return { status: 'refused', label: 'Rejected' }
    case 'unreadable': return { status: 'unknown', label: 'Not readable' }
    case 'restored': return { word: `Restored, ${INDICATORS[cut.repair]}` }
  }
}

/** One idea per line. */
export function cutLines(cut: HistoryCut): string[] {
  const { plan, decision, malformed } = cut, period = plan?.checks.period
  switch (cutState(cut)) {
    case 'ready': return [`A plan is ready to put back the prices${period ? ` from ${rangeText(period.from, period.to)}` : ''}.`, 'One source has them.', 'No second source confirms them.', 'No price is written until you approve it.']
    case 'not_decidable': return ['A plan is ready, but the backend takes no decision on a symbol of this form.']
    case 'refused': return ['The check refused to restore this period.']
    case 'not_checked': return ['This cut has not been checked yet.']
    case 'queued': return ['Approved.', 'The job has not started.']
    case 'running': return ['Approved.', 'The job is running.']
    case 'failed': return ['Approved, but the job failed.', decision?.error == null ? 'The reason is not recorded.' : restoreErrorText(decision.error) ?? decision.error]
    case 'no_answer': return ['Approved.', 'The worker did not answer in time.', 'The job may still run.']
    case 'no_record': return ['The job ended, and the history is still cut.']
    case 'rejected': return ['Rejected.', 'The same plan can still be approved.']
    case 'restored': return ['The prices are restored.']
    case 'unreadable': return [malformed.filter(part => part === 'plan' || part === 'decision' || part === 'restored').map(partName).join('. ') + ' can’t be read.']
  }
}

export const REPAIR_TEXT = {
  pending: 'They are rebuilt in the following nights. Older composite and rank rows come later still.',
  done: 'This covers technicals and return metrics. Older composite and rank rows come later and leave no mark.',
  unknown: 'Nothing says if they were rebuilt.',
} as const

export const PROOF = 'The proof is one source, complete and continuous with our series, not confirmed by a second source.'

const MOST_ATTEMPTS = 20
const IN_FLIGHT_MS = 60 * 60_000

/** What can be decided now, as the backend would take it, or the sentence that says why nothing can. Null: nothing to say. */
export function decisions(cut: HistoryCut, now: string): { offered: readonly ('approve' | 'reject')[]; why: string | null } {
  const nothing = (why: string | null = null) => ({ offered: [], why })
  const { symbol, plan, decision, restored, malformed } = cut
  if (plan?.state !== 'ready' || restored || !takesDecisions(symbol)) return nothing()
  if (malformed.includes('restored')) return nothing('Nothing can be decided here until it can be read.')
  if (!decision) return { offered: ['approve', 'reject'], why: null }
  if (decision.attempt >= MOST_ATTEMPTS) return nothing(`This plan was decided ${decision.attempt} times. It can’t be decided again.`)
  if (decision.decision === 'reject') return { offered: ['approve'], why: null }
  if (decision.status === 'queued' || decision.status === 'running') {
    return Date.parse(now) - Date.parse(decision.at) > IN_FLIGHT_MS ? { offered: ['approve', 'reject'], why: 'It was approved more than an hour ago and has not ended.' } : nothing()
  }
  return { offered: ['approve', 'reject'], why: null }
}

/** Something for the owner to do or to look at. The rest is quiet. */
export const needsAttention = (cut: HistoryCut, now: string): boolean => cutState(cut) !== 'rejected' && (decisions(cut, now).offered.length > 0 || cutState(cut) === 'unreadable')
const ORDER: readonly CutState[] = ['ready', 'unreadable', 'failed', 'no_answer', 'no_record', 'running', 'queued', 'not_decidable', 'refused', 'not_checked', 'rejected', 'restored']
export const inOrder = (cuts: readonly HistoryCut[]): HistoryCut[] => [...cuts].sort((a, b) => ORDER.indexOf(cutState(a)) - ORDER.indexOf(cutState(b)) || a.symbol.localeCompare(b.symbol))

export const cutKey = (symbol: string): string => `cut~${symbol}`
export const cutHref = (symbol: string): string => `/data?selected=${encodeURIComponent(cutKey(symbol))}`

/** The plans that wait for a decision. Null: not known. An older backend has none to read. */
export function plansToDecide(section: Section<HistoryCut[]>): { count: number; more: boolean; symbol: string | null } | null {
  if (section.state === 'not_served') return { count: 0, more: false, symbol: null }
  if (section.state !== 'read') return null
  const ready = section.data.filter(cut => cutState(cut) === 'ready')
  // A plan or a decision that can't be read may be one more, and so may a cut that was left out.
  const unnamed = section.part !== null && section.data.every(({ malformed }) => malformed.length === 0)
  const more = section.part === 'truncated' || unnamed || section.data.some(cut => cutState(cut) === 'unreadable')
  return more && ready.length === 0 ? null : { count: ready.length, more, symbol: ready.length === 1 && !more ? ready[0].symbol : null }
}

/** A share as a percentage. A small one keeps its digits, so that it is never a zero. */
export function changeText(share: number, signed = true): string {
  const digits = Math.abs(share) >= 0.0001 ? 2 : 7
  return share.toLocaleString('en-US', { style: 'percent', maximumFractionDigits: digits, signDisplay: signed ? 'exceptZero' : 'auto' })
}
const SOURCES = new Map([['yahoo_finance', 'Yahoo Finance']])
export const sourceName = (source: string): string => SOURCES.get(source) ?? source
