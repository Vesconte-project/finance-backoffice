import PromptPanel from '@/components/ui/PromptPanel'
import ReadAgain from '@/components/universe/ReadAgain'
import type { ReadFailure } from '@/lib/ops/read'
import styles from './Tickers.module.css'

/** Why one part of the page is missing. The others stay. `name`: "Prices". */
export default function PartFailure({ name, failure }: { name: string; failure: ReadFailure }) {
  switch (failure.state) {
    case 'not_served': return <PromptPanel size="line" tone="empty" mark="unknown" title={`${name}: not on this backend yet.`} />
    case 'no_permission': return <PromptPanel size="line" tone="warning" title={`${name}: no permission.`} description={<>Needs <span className={styles.mono}>{failure.permissions.join(', ')}</span></>} />
    case 'malformed': return <PromptPanel size="line" tone="error" title={`${name}: the answer could not be read.`} action={<ReadAgain />} />
    case 'rate_limited': return <PromptPanel size="line" tone="warning" title={`${name}: wait ${failure.retryAfter === null ? 'a minute' : `${failure.retryAfter} seconds`}.`} description="The backend had too many requests." action={<ReadAgain />} />
    default: return <PromptPanel size="line" tone="error" title={`${name} could not be read.`} action={<ReadAgain />} />
  }
}
