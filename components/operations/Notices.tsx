import PromptPanel from '@/components/ui/PromptPanel'
import { TextLink } from '@/components/ui/LinkButton'
import type { OpsPipelines } from '@/lib/answers/ops-pipelines'
import { stuckNotices, type StuckNotice } from '@/lib/operations/host'
import { sourceNotices } from '@/lib/operations/list'
import { writtenAt } from '@/lib/operations/written'

const RUNNING = <TextLink href="/operations/runs?state=running">See running runs</TextLink>

function HostLine({ kind, seen }: Pick<StuckNotice, 'kind'> & { seen: string | null }) {
  const at = seen ? `Seen ${seen}.` : ''
  switch (kind) {
    case 'confirmed': return <PromptPanel size="line" tone="error" mark="stuck" title="A run is stuck." description={`Pipeline not named. ${at}`} action={RUNNING} />
    case 'suspected': return <PromptPanel size="line" tone="warning" mark="stuck_suspected" title="A run may be stuck." description={seen ? `Its heartbeat stopped. ${at}` : 'The summary reports it, and no run is listed.'} action={RUNNING} />
    case 'waiting': return <PromptPanel size="line" tone="warning" mark="queued" title="An older host alert is waiting to be sent." description="It may have passed." />
    case 'not_read': return <PromptPanel size="line" tone="warning" title="Stuck runs are not checked." description={seen ? `Host last read at ${seen}.` : 'The host could not be read.'} action={RUNNING} />
  }
}

/** The alarm for stuck runs. No pipeline is named, because the monitor does not say which. */
export function StuckLines({ answer, now }: { answer: OpsPipelines; now: string }) {
  const { time } = writtenAt(now)
  return stuckNotices(answer).map(({ key, kind, seen }) => <HostLine key={key} kind={kind} seen={seen && time(seen)} />)
}

/** The sources of the answer that were not read whole. */
export function SourceLines({ answer }: { answer: OpsPipelines }) {
  return sourceNotices(answer.sources).map(({ key, title, description }) => <PromptPanel key={key} size="line" tone="warning" title={title} description={description} />)
}
