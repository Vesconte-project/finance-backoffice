import type { ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { AdminRequestError } from '../admin-api/client'
import { waitText } from '../ui/unread'
import { forget, keep, kept } from '../universe/follow'
import type { StatusView } from '../ui/status'
import type { HistoryCut } from './history-cuts'

// A decision this browser sent and that the page may not show yet: the backend keeps its answer
// for a minute, and an answer can be lost. It is kept in the session of the tab.

// The table of operations stays on the server. A test keeps the two equal.
export const DECISION_PERMISSION = 'POST /v1/admin/analyst/data-ops/history-restorations'
export const REASON_LIMIT = 500

// `question`: what the open question says. `page`: what the page says until the backend makes a new answer.
const CONFLICTS = {
  restoration_plan_changed: { question: 'The plan changed after this page was read. Close this and read the new one.', page: 'This plan is out of date. This page can take a minute to show the new one.' },
  restoration_in_progress: { question: 'Another decision on this plan is still in progress. Wait for it to end.', page: 'Another decision on this plan is in progress. This page can take a minute to show it.' },
  restoration_already_done: { question: 'These prices are already restored. Nothing was started.', page: 'These prices are already restored. This page can take a minute to show it.' },
  restoration_attempts_exhausted: { question: 'This plan was decided too many times. It can’t be decided again.', page: 'This plan was decided too many times. This page can take a minute to show it.' },
}
type Conflict = keyof typeof CONFLICTS
const isConflict = (value: unknown): value is Conflict => typeof value === 'string' && Object.hasOwn(CONFLICTS, value)
export const conflictOf = (error: unknown): Conflict | null => error instanceof AdminRequestError && error.statusCode === 409 && isConflict(error.message) ? error.message : null

export type SentDecision = {
  digest: string; decision: 'approve' | 'reject'
  /** The attempt that the page showed before, 0 without one. A later one is this decision, or another after it. */
  before: number
  /** By the clock of the server: when it was sent, or when it was refused. The clock of the browser can be wrong. */
  at: number
  /** Null: the answer was lost, or has not come. `taken`: the backend took the decision. The rest are its conflicts. */
  answer: 'taken' | Conflict | null
}

/** Longer than the calls of the server, of 35 s at most each: nothing that was sent arrives after it. */
export const ANSWER_SECONDS = 75

const keyOf = (symbol: string) => `vesconte:history-decision:${symbol}`
export const keepDecision = (symbol: string, sent: SentDecision): void => keep(keyOf(symbol), JSON.stringify(sent))
export const forgetDecision = (symbol: string): void => forget(keyOf(symbol))
export const keptDecision = (symbol: string): string | null => kept(keyOf(symbol))

export function parseDecision(text: string | null): SentDecision | null {
  try {
    const { digest, decision, before, at, answer } = JSON.parse(text ?? 'null') as Record<string, unknown>
    if (typeof digest !== 'string' || (decision !== 'approve' && decision !== 'reject') || typeof before !== 'number' || typeof at !== 'number') return null
    return { digest, decision, before, at, answer: answer === 'taken' || isConflict(answer) ? answer : null }
  } catch { return null }
}

/** Whether the page still can't say what became of it, or still shows what was refused. `readAt`: when the backend made its answer. */
export function isUnseen(sent: SentDecision, { plan, decision, restored }: HistoryCut, readAt: string): boolean {
  if (plan?.state !== 'ready' || plan.digest !== sent.digest || restored) return false
  return (decision?.attempt ?? 0) <= sent.before && Date.parse(readAt) <= sent.at + (isConflict(sent.answer) ? 0 : ANSWER_SECONDS * 1000)
}

/** What the page says meanwhile, in the place of a state that is old. */
export function sentView({ decision, answer }: SentDecision): { status: StatusView; text: string } {
  if (answer === null) return { status: { status: 'unknown', label: 'Not known' }, text: 'We don’t know if the decision was recorded. This page shows it if it was.' }
  if (answer !== 'taken') return { status: { status: 'unknown', label: 'Out of date' }, text: CONFLICTS[answer].page }
  return decision === 'approve' ? { status: { status: 'queued', label: 'Approved' }, text: 'Approved. This page can take a minute to show it.' }
    : { status: { status: 'refused', label: 'Rejected' }, text: 'Rejected. This page can take a minute to show it.' }
}

/** Only an answer that proves that nothing was decided. Any other is not known: a 500 can come after the job, and a 503 from any server on the way. */
export function decisionFailure(error: unknown): ConfirmOutcome {
  if (!(error instanceof AdminRequestError)) return { outcome: 'unknown' }
  const { state, statusCode, message, retryAfter } = error
  if (state === 'unauthorized') return { outcome: 'failed', message: 'Your session ended. Sign in again.' }
  if (statusCode === 401) return { outcome: 'refused', message: 'The backend did not accept your session. Nothing was decided.' }
  if (state === 'rate-limited') return { outcome: 'refused', message: `${waitText(retryAfter, retryAfter !== 0)}.`, retryAfter: retryAfter ?? 60 }
  if (state === 'forbidden') return { outcome: 'refused', message: 'You can’t decide this. Ask the owner for this permission.', code: DECISION_PERMISSION }
  if (state === 'not-found') return { outcome: 'refused', message: 'This backend does not take these decisions.' }
  if (state !== 'invalid') return { outcome: 'unknown' }
  const conflict = conflictOf(error)
  return conflict ? { outcome: 'refused', message: CONFLICTS[conflict].question } : { outcome: 'refused', message: 'The backend refused the decision. Nothing was decided.', code: message }
}
