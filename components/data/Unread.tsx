import PromptPanel from '@/components/ui/PromptPanel'
import type { ReadFailure, ReadState } from '@/lib/ops/read'
import ReadAgain, { ReadOnceAfter } from './ReadAgain'

const waitText = (seconds: number | null) => seconds === null ? 'Wait a minute' : `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`

/** Reads the page again when the longest wait of its readings ends. A minute when the backend did not say how long. */
export function WaitAndRead({ readings }: { readings: readonly ReadState<unknown>[] }) {
  const waits = readings.flatMap(reading => reading.state === 'rate_limited' ? [reading.retryAfter ?? 60] : [])
  return <ReadOnceAfter seconds={waits.length > 0 ? Math.max(...waits) : null} />
}

type UnreadProps = {
  /** What was not read, as in "Map health". */
  name: string
  reading: ReadFailure
  /** The whole page depends on it. */
  page?: boolean
  /** Read by a button of its own, so the page is not read again for it. */
  asked?: boolean
}

/** In the place of a block, or of a page, that was not read. */
export default function Unread({ name, reading, page = false, asked = false }: UnreadProps) {
  const again = asked ? undefined : <ReadAgain>Try again</ReadAgain>
  switch (reading.state) {
    case 'no_permission':
      return <PromptPanel tone="warning" icon="lock" label="No permission" title={page ? 'You can’t open this page' : `You can’t read ${name}`} description="Ask the owner for this permission." detail={reading.permissions.join(', ')} />
    case 'not_served':
      return <PromptPanel tone="empty" icon="minus" label="Not served" title="Not on this backend yet" description={page ? 'This backend does not serve this page.' : undefined} />
    case 'not_found':
      return <PromptPanel tone="empty" icon="minus" label="Not found" title={`${name} not found`} />
    case 'rate_limited':
      return <PromptPanel tone="warning" icon="wait" label="Too many requests" title={waitText(reading.retryAfter)} action={again} />
    case 'malformed':
      return <PromptPanel tone="error" label="Not readable" title="The answer could not be read" description="Nothing is shown, because it may be wrong." action={again} />
    case 'invalid':
      return <PromptPanel tone="error" label="Not read" title={`${name} could not be read`} description="The backend refused what was asked." />
    default:
      return <PromptPanel tone="error" label="Not read" title={`${name} could not be read`} description="The backend could not answer." action={again} />
  }
}

/** Above content that is still useful. `rest`: what was read, as in "The other columns were." */
export function UnreadLine({ name, reading, rest }: { name: string; reading: ReadFailure; rest?: string }) {
  if (reading.state === 'no_permission') return <PromptPanel size="line" tone="warning" title={`You can’t read ${name}.`} description={`${reading.permissions.join(', ')}.${rest ? ` ${rest}` : ''}`} />
  if (reading.state === 'not_served') return <PromptPanel size="line" tone="warning" title={`${name}: not on this backend yet.`} description={rest} />
  if (reading.state === 'rate_limited') return <PromptPanel size="line" tone="warning" title={`${name} could not be read.`} description={`${rest ? `${rest} ` : ''}${waitText(reading.retryAfter)}.`} action={<ReadAgain>Try again</ReadAgain>} />
  return <PromptPanel size="line" tone="error" title={`${name} could not be read.`} description={rest} action={<ReadAgain>Try again</ReadAgain>} />
}

/** A source that should have rows and gave none. */
export const NoRows = ({ title }: { title: string }) => <PromptPanel tone="warning" label="No rows" title={title} description="Check permissions." />
