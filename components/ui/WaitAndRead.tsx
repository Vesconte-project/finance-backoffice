import type { ReadState } from '@/lib/ops/read'
import { waitOf } from '@/lib/ui/unread'
import { ReadOnceAfter } from './ReadAgain'

/**
 * Reads the page again when the longest wait of its readings ends, once in each visit. One for
 * each page, always in the same place of it, or it forgets that it was done. A page whose
 * readings are recorded has none: there only a person reads again.
 */
export default function WaitAndRead({ readings }: { readings: readonly ReadState<unknown>[] }) {
  return <ReadOnceAfter waits={readings.map(waitOf).filter(seconds => seconds > 0)} />
}

/** The same for readings that the page does not wait for. Inside a Suspense. */
export async function WaitAndReadLater({ readings }: { readings: readonly Promise<ReadState<unknown>>[] }) {
  return <WaitAndRead readings={await Promise.all(readings)} />
}
