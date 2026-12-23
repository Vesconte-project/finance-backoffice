import DataTable, { type Column } from '@/components/ui/DataTable'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import type { Coverage } from '@/lib/answers/data-control-coverage'
import type { DomainRow } from '@/lib/data/domains'
import { buildView } from '@/lib/data/names'
import { domainCount, isWhole } from '@/lib/ops/coverage'
import type { ReadState } from '@/lib/ops/read'
import NoRows from './NoRows'
import styles from './Data.module.css'

export default function DomainTable({ rows, coverage, now }: { rows: readonly DomainRow[]; coverage: ReadState<Coverage>; now: string }) {
  if (rows.length === 0) return <NoRows title="No domains were returned" />
  const read = coverage.state === 'ok' ? coverage.data : null
  const columns: Column<DomainRow>[] = [
    { key: 'domain', label: 'Domain', phone: 'title', render: ({ name }) => name },
    { key: 'newest', label: 'Newest record', width: 112, phone: 'badge', render: ({ newest }) => {
      if (newest.kind === 'none') return <QuietFact fact="None" />
      if (newest.kind === 'not_verified') return <StatusBadge status="unknown" />
      return newest.kind === 'date' ? <Timestamp value={newest.date} format="day" now={now} /> : <MissingValue reason="not_recorded" />
    } },
    { key: 'coverage', label: 'Coverage', width: 100, mono: true, phone: 'start', phoneLabel: 'Coverage', render: ({ domain }) => {
      const counted = read && domain ? domainCount(read, domain) : null
      return counted ? `${counted.covered} of ${counted.total}` : null
    } },
    { key: 'build', label: 'Last build', width: 190, phone: 'start', phoneLabel: 'Last build', render: ({ build }) => {
      if (build.kind === 'not_known') return null
      if (build.kind === 'none') return <MissingValue reason="not_recorded" label="None recorded" />
      return <span className={styles.inline}><StatusBadge {...buildView(build.status)} /><Timestamp value={build.endedAt} format="time" now={now} muted /></span>
    } },
  ]
  const unread = rows.flatMap(({ name, domain }) => domain && read?.unavailableDomains.includes(domain) ? [name] : [])
  return (
    <>
      {coverage.state === 'ok' ? null : <Unread form="line" name="Coverage" reading={coverage} rest="The other columns were read." />}
      {read && !isWhole(read) ? <PromptPanel size="line" tone="warning" title="Not every ticker was read." description="Coverage is not known." /> : null}
      {unread.length > 0 ? <PromptPanel size="line" tone="error" title={`${unread.join(' and ')} could not be read in the coverage.`} /> : null}
      <DataTable embedded caption="Newest record, coverage and last build of each domain" columns={columns} rows={rows} rowKey={({ key }) => key} empty={null} />
      <p className={styles.note}>The newest record is not proof that the data is up to date.</p>
    </>
  )
}
