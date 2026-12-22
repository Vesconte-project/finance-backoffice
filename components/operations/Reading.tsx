import type { ReactNode } from 'react'
import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import Timestamp from '@/components/ui/Timestamp'
import type { ReadFailure } from '@/lib/ops/read'
import { lineText, pageText, readsAgainIn } from '@/lib/operations/reading-text'
import RefreshButton from './RefreshButton'
import RefreshOnce from './RefreshOnce'
import styles from './Reading.module.css'

const Permissions = ({ names }: { names: readonly string[] }) => <span className={styles.permission}>{names.join(', ')}</span>

function ReadAgain({ failure }: { failure: ReadFailure }) {
  const seconds = readsAgainIn(failure)
  return seconds === null ? null : <RefreshOnce seconds={seconds} />
}

/** Why one block has nothing to show. `quiet`: another line of the page already offers to read again. */
export function ReadingLine({ name, failure, quiet = false }: { name: string; failure: ReadFailure; quiet?: boolean }) {
  const { tone, title, description, permissions, again } = lineText(name, failure)
  return (
    <div data-notices>
      <PromptPanel size="line" tone={tone} title={title} description={permissions.length ? <Permissions names={permissions} /> : description} action={again && !quiet ? <RefreshButton /> : undefined} />
      {quiet ? null : <ReadAgain failure={failure} />}
    </div>
  )
}

const LABELS: Record<ReadFailure['state'], string> = { not_served: 'Not served', no_permission: 'No permission', rate_limited: 'Wait', not_found: 'Error', unavailable: 'Error', malformed: 'Error', invalid: 'Error' }

/** The main reading of a page failed. `children`: what the page still knows without it. */
export function ReadingPage({ name, failure, children }: { name: string; failure: ReadFailure; children?: ReactNode }) {
  const { tone, title, description, permissions, again } = pageText(name, failure)
  return (
    <div className={styles.page}>
      <div className={styles.band}>
        <PromptPanel
          tone={tone} label={LABELS[failure.state]} title={title} description={description} detail={permissions.join(', ') || undefined}
          icon={failure.state === 'no_permission' ? 'lock' : failure.state === 'rate_limited' ? 'wait' : failure.state === 'not_served' ? 'minus' : undefined}
          action={again ? <RefreshButton variant="primary" /> : <LinkButton href="/">Go home</LinkButton>}
        />
        <ReadAgain failure={failure} />
      </div>
      {children}
    </div>
  )
}

/** Where the status bar is not shown: when the answer was read, and the sources that were not. */
export function PhoneReading({ readAt, now, children }: { readAt: string | null; now: string; children?: ReactNode }) {
  return (
    <div className={styles.phone}>
      {readAt ? <p className={styles.readAt}>Read <Timestamp value={readAt} format="time" now={now} /></p> : null}
      {children ? <div data-notices>{children}</div> : null}
    </div>
  )
}
