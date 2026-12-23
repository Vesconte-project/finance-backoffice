import { ShellData } from '@/components/shell/ShellContext'
import DataTable, { type Column } from '@/components/ui/DataTable'
import FactList from '@/components/ui/FactList'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import type { WorkPool } from '@/lib/answers/prefect-overview'
import { readConfiguration, readContract, readSystemState, readWorkPools } from '@/lib/operations/readings'
import type { ReadState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { SystemSection } from './SystemLoading'
import styles from './System.module.css'

const WORDS: Record<ReadState<unknown>['state'], string> = {
  ok: 'Read, without a time', not_served: 'Not on this backend yet', no_permission: 'No permission', malformed: 'Not readable', rate_limited: 'Not read yet', unavailable: 'Not read', not_found: 'Not read', invalid: 'Not read',
}

/** When each source of the page was read. Only two of them say it. */
export async function Readings({ now }: { now: string }) {
  const [host, prefect, contract, configuration] = await Promise.all([readSystemState(), readWorkPools(), readContract(), readConfiguration()])
  const system = host.state === 'ok' ? host.data.system : null, others = host.state === 'ok' ? host.data.others : 0
  const word = (reading: ReadState<unknown>) => reading.state === 'ok' ? <span className={styles.muted}>{WORDS.ok}</span> : <MissingValue reason="not_available" label={WORDS[reading.state]} />
  const time = (value: string) => <Timestamp value={value} format="time" now={now} />
  return (
    <SystemSection part="readings">
      <ShellData sources={[
        system ? { id: 'host-state', label: 'Host state', state: system.fresh ? 'read' : 'unavailable', readAt: system.generatedAt } : { ...answerSource('host-state', 'Host state', host), ...(host.state === 'ok' ? { state: 'unavailable' as const } : {}) },
        prefect.state === 'ok' ? { id: 'work-pools', label: 'Work pools', state: prefect.data.pools ? 'read' : 'partial', readAt: prefect.data.generatedAt } : answerSource('work-pools', 'Work pools', prefect),
        answerSource('contract', 'Contract', contract), answerSource('configuration', 'Configuration', configuration),
      ]} />
      <FactList items={[
        { label: 'Host state', value: system ? time(system.generatedAt) : host.state === 'ok' ? <MissingValue reason="not_available" label="Not received" /> : word(host) },
        { label: 'Prefect', value: prefect.state === 'ok' ? time(prefect.data.generatedAt) : word(prefect) },
        { label: 'Contract', value: word(contract) }, { label: 'Configuration', value: word(configuration) },
      ]} />
      {others ? <p className={styles.note}>{others} other {others === 1 ? 'emitter' : 'emitters'} not shown.</p> : null}
    </SystemSection>
  )
}

const poolColumns: Column<WorkPool>[] = [
  { key: 'state', label: 'State', width: 150, phone: 'badge', render: ({ isPaused, status }) => isPaused ? <StatusBadge status="unknown" label="Paused" /> : status && status !== 'unknown' ? <span className={styles.mono}>{status}</span> : <MissingValue reason="not_known" /> },
  { key: 'name', label: 'Work pool', strong: true, rowHeader: true, wrap: true, phone: 'title', render: ({ name }) => name },
  { key: 'type', label: 'Type', width: 150, mono: true, phone: 'start', render: ({ type }) => type },
]

export async function WorkPoolsSection({ now }: { now: string }) {
  const reading = await readWorkPools()
  if (reading.state !== 'ok') return <SystemSection part="pools"><div data-notices><Unread form="line" name="Work pools" reading={reading} /></div></SystemSection>
  const { pools, missing, unnamed, generatedAt } = reading.data
  return (
    <SystemSection part="pools" note={<>Read <Timestamp value={generatedAt} format="time" now={now} /></>}>
      {missing.length || unnamed ? (
        <ul className={styles.names}>
          {missing.map(name => <li key={name}><StatusBadge status="failed" label="Deployment not found" /><span className={styles.mono}>{name}</span></li>)}
          {unnamed ? <li><StatusBadge status="failed" label={unnamed === 1 ? 'A deployment is missing' : `${unnamed} deployments are missing`} /></li> : null}
        </ul>
      ) : null}
      {pools
        ? <DataTable embedded caption="Work pools of Prefect" columns={poolColumns} rows={pools} rowKey={({ name }) => name} empty={<span className={styles.muted}>No work pools returned</span>} />
        : <div data-notices><PromptPanel size="line" tone="error" title="Work pools could not be read." /></div>}
    </SystemSection>
  )
}
