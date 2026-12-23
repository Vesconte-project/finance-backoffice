import type { ReadFailure } from '@/lib/ops/read'
import styles from './MissingValue.module.css'

export type MissingReason = 'not_known' | 'not_recorded' | 'not_read' | 'not_available'

const WORDS: Record<MissingReason, string> = {
  not_known: 'Not known',
  not_recorded: 'Not recorded',
  not_read: 'Not read here',
  not_available: 'Not available',
}

type MissingValueProps = { reason: MissingReason; /** Replaces the words of the reason, 1 to 3 words. */ label?: string }

/** In the place of a value we do not have. Never a dash, a blank or a zero. */
export default function MissingValue({ reason, label }: MissingValueProps) {
  return <span className={styles.missing} data-missing={reason}>{label?.trim() || WORDS[reason]}</span>
}

// `not_found` is a reading that brought nothing here: an object that does not exist has its own page.
const UNREAD: Record<ReadFailure['state'], string> = {
  not_served: 'Not on this backend yet', no_permission: 'No permission', malformed: 'Not readable', rate_limited: 'Not read yet', unavailable: 'Not read', not_found: 'Not read', invalid: 'Not read',
}

/** In the place of a value whose reading failed: why, in one label. `permissions`: the ones it needs, when nothing else says them. */
export function NotRead({ state, permissions }: { state: ReadFailure['state']; permissions?: readonly string[] }) {
  const label = <MissingValue reason="not_available" label={UNREAD[state]} />
  return permissions?.length ? <>{label} <span className={styles.permission}>{permissions.join(', ')}</span></> : label
}

/**
 * A known absence, in quiet text: `None` was read and is zero, `Not measured` has no
 * measurement to read, `Not counted` is a dry run. A value that could not be read is a MissingValue.
 */
export function QuietFact({ fact }: { fact: 'None' | 'Not measured' | 'Not counted' }) {
  return <span className={styles.quiet}>{fact}</span>
}
