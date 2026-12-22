import LinkButton from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import type { ReadFailure } from '@/lib/ops/read'
import TryAgain from './TryAgain'

type ReadPromptProps = {
  failure: ReadFailure
  /** What was being read, as in "Accounts". */
  name: string
  /** The clock of the reading. */
  now: string
  /** The page without its filters. */
  clearHref: string
  /** For a reading that the backend records: it is repeated only by a click. */
  recorded?: boolean
  /** Replaces the sentence of a source that did not answer. */
  unavailable?: string
  /** What the backend refused, with the words of the page for its parameters. */
  invalid?: string
  headingLevel?: 1 | 2
}

/** Why a page of this group has nothing to show. An object that does not exist has its own words. */
export default function ReadPrompt({ failure, name, now, clearHref, recorded = false, unavailable = 'The backend could not answer.', invalid, headingLevel = 2 }: ReadPromptProps) {
  const home = <LinkButton href="/">Go home</LinkButton>
  switch (failure.state) {
    case 'no_permission':
      return <PromptPanel tone="warning" icon="lock" label="No permission" title="You can't open this page" description="Ask the owner for this permission." detail={failure.permissions.join(', ')} action={home} headingLevel={headingLevel} />
    case 'not_served':
    case 'not_found':
      return <PromptPanel tone="empty" icon="minus" label="Not available" title="Not on this backend yet" description="This backend does not serve this page." action={home} headingLevel={headingLevel} />
    case 'unavailable':
      return <PromptPanel tone="error" label="Unavailable" title={`${name} could not be read`} description={unavailable} action={<TryAgain at={now} />} headingLevel={headingLevel} />
    case 'malformed':
      return <PromptPanel tone="error" label="Unreadable" title="The answer could not be read" description="Nothing is shown, because it may be wrong." action={<TryAgain at={now} />} headingLevel={headingLevel} />
    case 'rate_limited': {
      const seconds = failure.retryAfter
      return <PromptPanel tone="warning" icon="wait" label="Too many requests" title={seconds === null ? 'Wait a minute' : `Wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`}
        action={<TryAgain at={now} wait={seconds ?? 60} automatic={!recorded} />} headingLevel={headingLevel} />
    }
    case 'invalid':
      return <PromptPanel tone="warning" label="Not valid" title="These filters can't be used" description={invalid ?? failure.message} action={<LinkButton href={clearHref}>Clear filters</LinkButton>} headingLevel={headingLevel} />
  }
}
