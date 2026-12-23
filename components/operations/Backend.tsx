import DataTable, { type Column } from '@/components/ui/DataTable'
import FactList from '@/components/ui/FactList'
import Unread from '@/components/ui/Unread'
import { readConfiguration, readContract } from '@/lib/operations/readings'
import { notGranted, notServed, type Setting } from '@/lib/operations/system'
import { Commit } from './HostSections'
import { SystemSection } from './SystemLoading'
import styles from './System.module.css'

function Names({ title, names, none }: { title: string; names: readonly string[]; none: string }) {
  return (
    <>
      <h3 className={styles.subtitle}>{title}{names.length ? ` (${names.length})` : null}</h3>
      {names.length ? <ul className={styles.names}>{names.map(name => <li key={name} className={styles.mono}>{name}</li>)}</ul> : <span className={styles.muted}>{none}</span>}
    </>
  )
}

/** What the backoffice uses against what this backend serves and this person may call. */
export async function ContractSection({ permissions }: { permissions: readonly string[] }) {
  const reading = await readContract()
  return (
    <SystemSection part="contract">
      {reading.state === 'ok' ? (
        <>
          <FactList items={[
            { label: 'Contract', value: reading.data.contract_version, mono: true }, { label: 'API', value: reading.data.api_version, mono: true },
            { label: 'Paths', value: reading.data.path_count, mono: true }, { label: 'Operations', value: reading.data.operation_count, mono: true },
          ]} />
          <Names title="Not on this backend yet" names={notServed(reading.data)} none="Every operation used here is served." />
        </>
      ) : <div data-notices><Unread form="line" name="Backend contract" reading={reading} /></div>}
      <Names title="Not granted to you" names={notGranted(permissions)} none="Every permission used here is granted." />
    </SystemSection>
  )
}

const settingColumns: Column<Setting>[] = [
  { key: 'key', label: 'Setting', mono: true, rowHeader: true, wrap: true, phone: 'title', render: ({ key }) => key },
  { key: 'value', label: 'Value', width: 180, mono: true, phone: 'start', phoneLabel: '', render: ({ key, value, set, commit }) => commit ? <Commit sha={value} subject={`Commit of ${key}`} /> : set ? value : <span className={styles.muted}>Not set</span> },
]

export async function ConfigurationSection() {
  const reading = await readConfiguration()
  if (reading.state !== 'ok') return <SystemSection part="configuration"><div data-notices><Unread form="line" name="Configuration" reading={reading} /></div></SystemSection>
  const groups = reading.data
  return (
    <SystemSection part="configuration">
      {groups.length ? (
        <DataTable
          embedded caption="Settings of the backend" columns={settingColumns} rows={groups.flatMap(({ settings }) => settings)} rowKey={({ key }) => key}
          groups={groups.map(({ key, label }) => ({ key, label }))} groupOf={({ group }) => group}
        />
      ) : <span className={styles.muted}>No settings returned</span>}
      <p className={styles.note}>Values of the backend process that answered.</p>
    </SystemSection>
  )
}
