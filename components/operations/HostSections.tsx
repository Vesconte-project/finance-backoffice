import { Fragment, type ReactNode } from 'react'
import CopyButton from '@/components/ui/CopyButton'
import DataTable, { type Column } from '@/components/ui/DataTable'
import FactList from '@/components/ui/FactList'
import { TextLink } from '@/components/ui/LinkButton'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import { noUnitFailed } from '@/lib/operations/host'
import type { Component, FailedUnit, HostBackups, HostSection, MonitorItem, Release, SystemState } from '@/lib/operations/operational-state'
import { readSystemState } from '@/lib/operations/readings'
import { alarmKinds, capacityText, hostOrder, isOpen, matchState, releaseState, type AlarmFact, type HostSectionName } from '@/lib/operations/system'
import type { StatusView } from '@/lib/ui/status'
import { NoHostState, OldHostState, SectionLines } from './Host'
import { Backup, Restore } from './Recovery'
import { SystemSection, titleOf, type SystemPart } from './SystemLoading'
import styles from './System.module.css'

const Code = ({ children }: { children: string }) => <span className={styles.mono}>{children}</span>

/** The first characters of a commit. The copy is whole. */
export const Commit = ({ sha, subject }: { sha: string | null; subject: string }) => sha
  ? <span className={styles.commit}><span title={sha}>{sha.slice(0, 7)}</span><CopyButton text={sha} subject={subject} /></span>
  : <MissingValue reason="not_recorded" />

// A state without a mark is a word in quiet text.
const State = ({ state }: { state: StatusView | string }) => typeof state === 'string' ? <span className={styles.muted}>{state}</span> : <StatusBadge {...state} />

function HostPart<T>({ part, section, now, children }: { part: SystemPart; section: HostSection<T>; now: string; children: (data: T) => ReactNode }) {
  return (
    <SystemSection part={part} note={section.observedAt ? <>Read <Timestamp value={section.observedAt} format="time" now={now} /></> : null}>
      <SectionLines name={titleOf(part)} section={section} />
      {section.data === null ? null : children(section.data)}
    </SystemSection>
  )
}

// On a phone the names are long, so nothing goes beside them.
const unitColumns = (now: string): Column<FailedUnit>[] => [
  { key: 'state', label: 'State', width: 110, phone: 'start', phoneLabel: '', render: () => <StatusBadge status="failed" /> },
  { key: 'unit', label: 'Unit', mono: true, rowHeader: true, wrap: true, phone: 'title', render: ({ unit }) => unit === 'unknown' ? <MissingValue reason="not_known" /> : unit },
  { key: 'since', label: 'Since', width: 140, mono: true, phone: 'start', phoneLabel: 'Since', render: ({ since }) => <Timestamp value={since} format="time" now={now} missing="not_recorded" /> },
]

function Alarm({ fact: { status, text, code, at }, now }: { fact: AlarmFact; now: string }) {
  if (!status) return <span>{text} at <Timestamp value={at} format="time" now={now} /></span>
  return (
    <>
      <StatusBadge {...status} />{text ? <span>{text}</span> : null}{code ? <Code>{code}</Code> : null}
      <span className={styles.muted}>Seen <Timestamp value={at} format="time" now={now} /></span>
      {status.status === 'stuck' || status.status === 'stuck_suspected' ? <TextLink href="/operations/runs?state=running">See running runs</TextLink> : null}
    </>
  )
}

const Alarms = ({ items, now }: { items: readonly MonitorItem[]; now: string }) => (
  <FactList items={alarmKinds(items).map(({ label, facts }) => ({
    label, value: facts.length ? <span className={styles.facts}>{facts.map((fact, index) => <span key={index} className={styles.fact}><Alarm fact={fact} now={now} /></span>)}</span> : <StatusBadge status="unknown" />,
  }))} />
)

function RecoveryFacts({ backups, now }: { backups: HostBackups; now: string }) {
  const { withinLimit } = backups
  return (
    <FactList items={[
      { label: 'Last backup', value: <Backup result={backups.backup} now={now} /> },
      { label: 'Restore proven', value: <Restore backups={backups} now={now} /> },
      { label: 'Maintenance', value: <Backup result={backups.maintenance} now={now} /> },
      { label: 'Repository', value: withinLimit === null ? null : withinLimit ? 'Within limit' : <StatusBadge status="failed" label="Over limit" /> },
      { label: 'Backup size', value: null, missing: 'not_read' },
    ]} />
  )
}

function Expected({ release, now }: { release: Release; now: string }) {
  const open = isOpen(release)
  if (open === false) return <span className={styles.muted}>Not waiting</span>
  return (
    <>
      <Timestamp value={release.clearsAt} format="time" now={now} />
      {release.deadlineAt ? <span className={styles.muted}>, by <Timestamp value={release.deadlineAt} format="time" now={now} /></span> : null}
    </>
  )
}

const releaseColumns = (now: string): Column<Release>[] => [
  { key: 'state', label: 'State', width: 174, phone: 'badge', render: ({ status }) => <State state={releaseState(status)} /> },
  { key: 'component', label: 'Component', strong: true, rowHeader: true, wrap: true, phone: 'title', render: ({ component }) => component },
  { key: 'commit', label: 'Commit', width: 108, phone: 'start', phoneLabel: 'Commit', render: ({ component, commit, generation }) => <Commit sha={commit} subject={`Commit of ${component}, generation ${generation}`} /> },
  { key: 'generation', label: 'Generation', width: 100, hideBelow: 720, mono: true, phone: 'start', phoneLabel: 'Generation', render: ({ generation }) => generation },
  { key: 'at', label: 'Reported', width: 96, mono: true, phone: 'start', phoneLabel: 'Reported', render: ({ at }) => <Timestamp value={at} format="time" now={now} /> },
  { key: 'expected', label: 'Expected to clear', width: 170, mono: true, render: release => <Expected release={release} now={now} /> },
]

const componentColumns: Column<Component>[] = [
  { key: 'state', label: 'State', width: 206, phone: 'start', phoneLabel: '', render: component => <State state={matchState(component)} /> },
  { key: 'component', label: 'Component', strong: true, rowHeader: true, wrap: true, phone: 'title', render: ({ component }) => component },
  { key: 'active', label: 'Active', width: 104, phone: 'start', phoneLabel: 'Active', render: ({ component, active }) => <Commit sha={active} subject={`Active commit of ${component}`} /> },
  { key: 'receipt', label: 'Receipt', width: 104, phone: 'start', phoneLabel: 'Receipt', render: ({ component, receipt }) => <Commit sha={receipt} subject={`Receipt commit of ${component}`} /> },
  { key: 'result', label: 'Receipt says', width: 154, render: ({ receiptStatus }) => receiptStatus ? <State state={releaseState(receiptStatus)} /> : <MissingValue reason="not_recorded" /> },
]

// The code of a row, below its table: in a cell it would be cut.
const Codes = ({ rows }: { rows: readonly { component: string; code: string; generation?: number }[] }) => rows.length ? (
  <>
    <h3 className={styles.subtitle}>Codes</h3>
    <ul className={styles.names}>{rows.map(({ component, code, generation }) => <li key={`${component} ${generation}`}><span className={styles.muted}>{component}{generation === undefined ? null : `, generation ${generation}`}</span><Code>{code}</Code></li>)}</ul>
  </>
) : null

function partOf(name: HostSectionName, host: SystemState, now: string): ReactNode {
  switch (name) {
    case 'units': return <HostPart part="units" section={host.failedUnits} now={now}>{units => units.length
      ? <DataTable embedded caption="Failed units" columns={unitColumns(now)} rows={units} rowKey={({ unit, since }) => `${unit} ${since}`} />
      : noUnitFailed(host) ? <span className={styles.muted}>None failed</span> : <MissingValue reason="not_known" />}</HostPart>
    case 'alarms': return <HostPart part="alarms" section={host.monitor} now={now}>{items => <Alarms items={items} now={now} />}</HostPart>
    case 'recovery': return <HostPart part="recovery" section={host.backups} now={now}>{backups => <RecoveryFacts backups={backups} now={now} />}</HostPart>
    case 'releases': return <HostPart part="releases" section={host.releases} now={now}>{releases => <>
      <DataTable embedded caption="Release requests" columns={releaseColumns(now)} rows={releases} rowKey={({ component, commit, generation }) => `${component} ${commit} ${generation}`} empty={<span className={styles.muted}>No release requests</span>} />
      {/* A code that repeats the state says nothing more. */}
      <Codes rows={releases.filter(({ code, status }) => code.toLowerCase() !== status)} />
      <p className={styles.note}>Verified means the watch of the release ended well. It does not say what is installed.</p>
    </>}</HostPart>
    case 'components': return <HostPart part="components" section={host.components} now={now}>{components => <>
      <DataTable embedded caption="Components" columns={componentColumns} rows={components} rowKey={({ component }) => component} empty={<span className={styles.muted}>No components reported</span>} />
      <Codes rows={components.filter(({ matches }) => matches === null)} />
    </>}</HostPart>
  }
}

/** What the server says of itself, the sections with a problem first. */
export async function HostSections({ now }: { now: string }) {
  const reading = await readSystemState()
  if (reading.state !== 'ok' || !reading.data.system) return (
    <SystemSection part="host">
      {reading.state === 'ok' ? <NoHostState /> : <div data-notices><Unread form="line" name="Host state" reading={reading} /></div>}
      <p className={styles.note}>Failed units, alarms, recovery, releases, components and capacity are not known.</p>
    </SystemSection>
  )
  const { system } = reading.data
  return <><OldHostState host={system} now={now} />{hostOrder(system).map(name => <Fragment key={name}>{partOf(name, system, now)}</Fragment>)}</>
}

export async function HostAside({ now }: { now: string }) {
  const reading = await readSystemState(), system = reading.state === 'ok' ? reading.data.system : null
  if (!system) return null
  return (
    <>
      <HostPart part="capacity" section={system.capacity} now={now}>{({ disk, memory, swap }) => (
        <FactList items={[{ label: 'Disk', value: capacityText(disk) }, { label: 'Memory', value: capacityText(memory) }, { label: 'Swap', value: capacityText(swap) }]} />
      )}</HostPart>
      <HostPart part="schemas" section={system.schemas} now={now}>{schemas => schemas.length
        ? <FactList items={schemas.map(({ schema, version }) => ({ label: schema, value: version, mono: true }))} />
        : <QuietFact fact="None" />}</HostPart>
      <HostPart part="files" section={system.files} now={now}>{({ count, commit }) => (
        <FactList items={[{ label: 'Files', value: `${count} ${count === 1 ? 'file' : 'files'} reported` }, { label: 'Source commit', value: <Commit sha={commit} subject="Source commit" /> }]} />
      )}</HostPart>
    </>
  )
}
