import type { ReactNode } from 'react'
import FactList from '@/components/ui/FactList'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import { buildView, dayText, groupName } from '@/lib/data/names'
import type { DerivedHistory, PriceQueue, Quality, Section, UnjudgedGroup } from '@/lib/data/quality'
import { interruptedYears, newerQueueBuild, unjudgedFirst, unjudgedReason, yearsFailing } from '@/lib/data/quality-view'
import { PartLine } from './QualityPart'
import styles from './Data.module.css'

/** Three sections in one list. Each one can be missing without the others. */
export default function Queues({ quality, now }: { quality: Quality; now: string }) {
  const { queue, history, coverage } = quality
  const prices = queue.state === 'read' ? queue.data : null
  const groups = coverage.state === 'read' || coverage.state === 'no_rows' ? coverage.data.unjudgedGroups : null
  return (
    <>
      <PartNotice name="The price queue" section={queue} date={prices?.observedAt ? dayText(now)(prices.observedAt) : null} />
      <PartNotice name="The yearly history" section={history} />
      <div className={styles.facts}><FactList items={[
        ...queueFacts(prices, queue.state, now),
        { label: 'Years failing twice', value: history.state === 'read' ? <Years history={history.data} /> : <Unknown state={history.state} /> },
        { label: 'Groups not judged', value: groups ? <Groups groups={groups} /> : <Unknown state={coverage.state} /> },
      ]} /></div>
    </>
  )
}

const Unknown = ({ state }: { state: Section<unknown>['state'] }) => <MissingValue reason={state === 'not_recorded' ? 'not_recorded' : 'not_known'} />
const Lines = ({ children }: { children: ReactNode }) => <span className={styles.lines}>{children}</span>
const Count = ({ value, children }: { value: number | null; children?: ReactNode }) => value === null ? <MissingValue reason="not_known" /> : <Lines><span className={styles.mono}>{value}</span><small>{children}</small></Lines>

function PartNotice({ name, section, date }: { name: string; section: Section<unknown>; date?: string | null }) {
  if (section.state === 'read') return section.part ? <PartLine part={section.part} date={date} /> : null
  if (section.state === 'no_rows') return <PromptPanel size="line" tone="warning" title={`${name} returned no rows.`} description="Check permissions." />
  return section.state === 'not_recorded' ? null : <Unread form="line" name={name} reading={{ state: section.state }} />
}

function queueFacts(queue: PriceQueue | null, state: Section<unknown>['state'], now: string) {
  const newer = queue && newerQueueBuild(queue.newerUnfinished)
  return [
    { label: 'Adjusted prices waiting', value: queue ? <Count value={queue.total}>{queue.logicalDate ? <>at the end of the {dayText(now)(queue.logicalDate)} build</> : 'at the end of the build'}</Count> : <Unknown state={state} /> },
    // Counted at another moment, so the two are never added or subtracted.
    { label: 'Blocked in this queue', value: queue ? <Count value={queue.blocked}>when that build started</Count> : <Unknown state={state} /> },
    { label: 'Queue build', value: queue ? (
      <Lines><StatusBadge {...buildView(queue.buildStatus)} /><Timestamp value={queue.observedAt} format="time" now={now} muted />{newer ? <small>{newer}</small> : null}</Lines>
    ) : <Unknown state={state} /> },
  ]
}

function Years({ history }: { history: DerivedHistory }) {
  const failing = yearsFailing(history), interrupted = interruptedYears(history)
  return (
    <Lines>
      {failing.kind === 'years' ? failing.years.map(year => <span key={year}>{year}</span>) : null}
      {failing.kind === 'none' ? <QuietFact fact="None" /> : null}
      {failing.kind === 'short_history' ? 'Not enough history' : null}
      {failing.kind === 'not_known' ? <MissingValue reason="not_known" /> : null}
      {interrupted.map(year => <small key={year}>{year}</small>)}
    </Lines>
  )
}

function Groups({ groups }: { groups: readonly UnjudgedGroup[] }) {
  if (groups.length === 0) return <QuietFact fact="None" />
  return (
    <Lines>
      {unjudgedFirst(groups).map(({ group, companies, reason }) => (
        <span key={group} className={styles.lines}>
          <span>{groupName(group).text}: {companies === null ? 'companies not known' : `${companies} ${companies === 1 ? 'company' : 'companies'}`}</span>
          <small>{unjudgedReason(reason)}</small>
        </span>
      ))}
    </Lines>
  )
}
