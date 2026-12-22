import type { ReactNode } from 'react'
import PromptPanel from '@/components/ui/PromptPanel'
import type { ReadFailure } from '@/lib/ops/read'
import ReadAgain from './ReadAgain'

/** Why the main reading of a page is missing. `name`: what was read, as in "Tickers". */
export default function ReadFailurePanel({ failure, name, clear }: { failure: ReadFailure; name: string; /** The way out of an address the backend refused. */ clear?: ReactNode }) {
  switch (failure.state) {
    case 'no_permission':
      return <PromptPanel tone="warning" icon="lock" label="No permission" title="You can't open this page" description="Ask the owner for this permission." detail={failure.permissions.join(', ')} />
    case 'not_served':
      return <PromptPanel tone="empty" icon="minus" label="Not served" title="Not on this backend yet" description="This backend does not serve this page." />
    case 'malformed':
      return <PromptPanel tone="error" label="Error" title="The answer could not be read" description="Nothing is shown, because it may be wrong." action={<ReadAgain />} />
    case 'rate_limited':
      return <PromptPanel tone="warning" icon="wait" label="Wait" title={failure.retryAfter === null ? 'Wait a minute' : `Wait ${failure.retryAfter} seconds`} description="The backend had too many requests." action={<ReadAgain wait={failure.retryAfter ?? 60} />} />
    case 'invalid':
      return <PromptPanel tone="error" label="Refused" title="The backend refused these filters" description={failure.message ?? undefined} action={clear} />
    default:
      return <PromptPanel tone="error" label="Error" title={`${name} could not be read`} description="The backend could not answer." action={<ReadAgain />} />
  }
}
