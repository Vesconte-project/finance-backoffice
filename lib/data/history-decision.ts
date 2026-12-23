import type { ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { AdminRequestError } from '../admin-api/client'
import { waitText } from '../ui/unread'
import { forget, keep, kept } from '../universe/follow'
import type { HistoryCut } from './history-cuts'

// A decision this browser sent and that the page may not show yet: the backend keeps its answer
// for a minute, and an answer can be lost. It is kept in the session of the tab.

// The table of operations stays on the server. A test keeps the two equal.
export const DECISION_PERMISSION = 'POST /v1/admin/analyst/data-ops/history-restorations'
export const REASON_LIMIT = 500

export type SentDecision = {
  digest: string; decision: 'approve' | 'reject'
  /** The attempt that the page showed before, 0 without one. A later one is this decision, or another after it. */
  before: number
  at: number
  /** The backend said that it took the decision. */
  answered: boolean
}

/** Longer than the calls of the server, of 35 s at most each: nothing that was sent arrives after it. */
export const ANSWER_SECONDS = 75

const keyOf = (symbol: string) => `vesconte:history-decision:${symbol}`
export const keepDecision = (symbol: string, sent: SentDecision): void => keep(keyOf(symbol), JSON.stringify(sent))
export const forgetDecision = (symbol: string): void => forget(keyOf(symbol))
export const keptDecision = (symbol: string): string | null => kept(keyOf(symbol))

export function parseDecision(text: string | null): SentDecision | null {
  try {
    const { digest, decision, before, at, answered } = JSON.parse(text ?? 'null') as Record<string, unknown>
    if (typeof digest !== 'string' || (decision !== 'approve' && decision !== 'reject') || typeof before !== 'number' || typeof at !== 'number') return null
    return { digest, decision, before, at, answered: answered === true }
  } catch { return null }
}

/** Whether the page still can't say what became of it. `readAt`: when the backend made its answer. */
export function isUnseen(sent: SentDecision, { plan, decision, restored }: HistoryCut, readAt: string): boolean {
  if (plan?.state !== 'ready' || plan.digest !== sent.digest || restored) return false
  return (decision?.attempt ?? 0) <= sent.before && Date.parse(readAt) <= sent.at + ANSWER_SECONDS * 1000
}

const CONFLICTS = new Map([
  ['restoration_plan_changed', 'The plan changed after this page was read. Close this and read the new one.'],
  ['restoration_in_progress', 'Another decision on this plan is still in progress. Wait for it to end.'],
  ['restoration_already_done', 'These prices are already restored. Nothing was started.'],
  ['restoration_attempts_exhausted', 'This plan was decided too many times. It can’t be decided again.'],
])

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
  const conflict = statusCode === 409 ? CONFLICTS.get(message) : undefined
  return conflict ? { outcome: 'refused', message: conflict } : { outcome: 'refused', message: 'The backend refused the decision. Nothing was decided.', code: message }
}
