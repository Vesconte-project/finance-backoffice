import AtlasWeek from '@/components/operations/Atlas'
import { ReadingLine } from '@/components/operations/Reading'
import Recovery from '@/components/operations/Recovery'
import CoverageBar from '@/components/ui/CoverageBar'
import { HomeSection } from '@/components/ui/HomePage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import RowList from '@/components/ui/RowList'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { readCoverage } from '@/lib/home/readings'
import { domainCount } from '@/lib/ops/coverage'
import { DOMAIN_NAMES } from '@/lib/ops/names'
import { isPartial, otherAlarms } from '@/lib/operations/host'
import type { HostState } from '@/lib/operations/operational-state'
import { readAtlas, readHostState } from '@/lib/operations/readings'
import { writtenAt } from '@/lib/operations/written'
import { sectionOf } from './HomeLoading'
import styles from './Home.module.css'

// The three domains that every tracked ticker needs.
const REQUIRED = ['financialStatements', 'marketMetrics', 'earningsEvents'] as const

export async function Coverage() {
  const coverage = await readCoverage()
  if (coverage.state !== 'ok') return <HomeSection {...sectionOf('coverage')}><ReadingLine name="Coverage" failure={coverage} /></HomeSection>
  const { data } = coverage
  if (!data.total) return <HomeSection {...sectionOf('coverage')}><p className={styles.fact}>No tracked tickers</p></HomeSection>
  return (
    <HomeSection {...sectionOf('coverage')} note={`${data.total} tickers`}>
      {REQUIRED.map(domain => {
        const counted = domainCount(data, domain)
        return <CoverageBar key={domain} label={DOMAIN_NAMES[domain]} covered={counted && counted.total - counted.missing} total={counted?.total} />
      })}
    </HomeSection>
  )
}

export async function RecoverySection({ now }: { now: string }) {
  const host = await readHostState()
  if (host.state !== 'ok') return <HomeSection {...sectionOf('recovery')}><ReadingLine name="Host state" failure={host} /></HomeSection>
  if (!host.data) return <HomeSection {...sectionOf('recovery')}><div data-notices><PromptPanel size="line" tone="warning" title="No host state received." description="Nothing arrived since the backend started, or for 24 hours." /></div></HomeSection>
  const { backups, fresh, generatedAt } = host.data, { time } = writtenAt(now)
  return (
    <HomeSection {...sectionOf('recovery')} note={backups.observedAt ? <>Read <Timestamp value={backups.observedAt} format="time" now={now} /></> : null}>
      <div data-notices>
        {fresh ? null : <PromptPanel size="line" tone="warning" title={`Host last read at ${time(generatedAt)}.`} description="It may have changed." />}
        {isPartial(backups) ? <PromptPanel size="line" tone="warning" title="Only part was read" description={<span className={styles.mono}>{backups.code}</span>} /> : null}
        {backups.data ? null : <PromptPanel size="line" tone="error" title="Recovery could not be read" description={<span className={styles.mono}>{backups.code}</span>} />}
      </div>
      {backups.data ? <Recovery backups={backups.data} now={now} /> : null}
    </HomeSection>
  )
}

function HostUnits({ host: { failedUnits, fresh } }: { host: HostState }) {
  const count = failedUnits.data?.count
  if (count) return <StatusBadge status="failed" label={`${count} failed`} />
  return count === 0 && fresh && !isPartial(failedUnits) ? <span className={styles.muted}>None failed</span> : <MissingValue reason="not_known" />
}

function HostAlarms({ alarms }: { alarms: ReturnType<typeof otherAlarms> }) {
  if (alarms.state === 'alarm') return <StatusBadge status="failed" label={alarms.kinds.join(', ')} />
  if (alarms.state === 'waiting') return <span className={styles.muted}>Older alert waiting to be sent</span>
  return <MissingValue reason="not_known" />
}

export async function OutsidePipelines({ now }: { now: string }) {
  const [atlas, reading] = await Promise.all([readAtlas(), readHostState()])
  const host = reading.state === 'ok' ? reading.data : null
  const alarms = host ? otherAlarms(host) : { state: 'not_read' as const }
  return (
    <HomeSection {...sectionOf('outside')}>
      <RowList items={[
        { label: 'Atlas, weekly', href: '/data/atlas', value: <AtlasWeek reading={atlas} now={now} /> },
        { label: 'Host units', href: '/operations/system', value: host ? <HostUnits host={host} /> : null },
        ...(alarms.state === 'none' ? [] : [{ label: 'Host alarms', href: '/operations/system', value: <HostAlarms alarms={alarms} /> }]),
        { label: 'Alerts', value: <MissingValue reason="not_read" /> },
      ]} />
      {atlas.state === 'ok' ? null : <ReadingLine name="Weekly Atlas" failure={atlas} />}
    </HomeSection>
  )
}
