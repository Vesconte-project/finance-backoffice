import type { ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { AdminRequestError } from '../admin-api/client'
import { registryName } from '../ops/names'

// What is known of a write that did not end well. Only an answer that proves that nothing
// started is a failure. Anything else is "we don't know", and is never sent again.
export function writeFailure(error: unknown, bulk = false): ConfirmOutcome {
  if (!(error instanceof AdminRequestError)) return { outcome: 'unknown' }
  const { statusCode: status, message } = error
  // A bulk request says it with 409.
  if (status === 503 || (bulk && status === 409)) return { outcome: 'failed', message: "Nothing was started. The run service can't be reached." }
  return status >= 400 && status < 500 ? { outcome: 'refused', message } : { outcome: 'unknown' }
}

/** The same for a rejection, which the backend can refuse with a reason. */
export function rejectionFailure(error: unknown, ticker: string): ConfirmOutcome {
  const failure = writeFailure(error)
  const [code, reason, detail = ''] = failure.outcome === 'refused' ? failure.message.split(' ') : []
  if (code !== 'ticker_removal_not_allowed') return failure
  if (reason === 'onboarding_not_over') return { outcome: 'refused', message: `The onboarding of ${ticker} is not over and would undo the rejection. Reject it again when its run ends.`, code: detail || undefined }
  const state = registryName(detail)
  if (reason === 'status_not_removable') return { outcome: 'refused', message: `Only a pending ticker can be rejected. ${state ? `${ticker} is ${state.toLowerCase()}.` : `The state of ${ticker} is not known.`}` }
  return { outcome: 'refused', message: `The backend refused to reject ${ticker}.` }
}
