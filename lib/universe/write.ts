import type { ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { AdminRequestError } from '../admin-api/client'

// What is known of a write that did not end well. Only an answer that proves that nothing
// started is a failure. Anything else is "we don't know", and is never sent again.
export function writeFailure(error: unknown, bulk = false): ConfirmOutcome {
  if (!(error instanceof AdminRequestError)) return { outcome: 'unknown' }
  const { statusCode: status, message } = error
  // A bulk request says it with 409.
  if (status === 503 || (bulk && status === 409)) return { outcome: 'failed', message: "Nothing was started. The run service can't be reached." }
  return status >= 400 && status < 500 ? { outcome: 'refused', message } : { outcome: 'unknown' }
}
