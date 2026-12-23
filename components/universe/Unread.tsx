import type { ReactNode } from 'react'
import type { ReadFailure, ReadState } from '@/lib/ops/read'
import styles from './Universe.module.css'

/** What to say in the place of a value that was not read. Null shows as not known. */
export function missing(reading: ReadState<unknown>): ReactNode {
  if (reading.state === 'no_permission') return <>Needs <span className={styles.mono}>{reading.permissions.join(', ')}</span></>
  return reading.state === 'not_served' ? 'Not on this backend yet' : null
}

/** Why one reading is missing, in a line. `name`: "Pipelines". */
export function UnreadText({ name, failure }: { name: string; failure: ReadFailure }) {
  switch (failure.state) {
    case 'not_served': return `${name}: not on this backend yet.`
    case 'no_permission': return <>{`${name}: no permission. `}{missing(failure)}</>
    case 'malformed': return `${name}: the answer could not be read.`
    case 'rate_limited': return `${name}: too many requests. Wait ${failure.retryAfter === null ? 'a minute' : `${failure.retryAfter} seconds`}.`
    default: return `${name} could not be read.`
  }
}
