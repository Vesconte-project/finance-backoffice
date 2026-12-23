import FactList from '@/components/ui/FactList'
import MissingValue from '@/components/ui/MissingValue'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import { toColumnViews, toRowViews, type Column } from '@/components/ui/table-view'
import type { WeeklyCountryCoverage, WeeklyCoverage } from '@/lib/atlas-weekly-admin'
import { countryName } from '@/lib/data/names'
import { regionName } from '@/lib/ops/names'
import type { ReadState } from '@/lib/ops/read'
import PagedTable, { TableFilterField, type TableFilter } from './PagedTable'
import styles from './Data.module.css'

const regionText = (region: string) => regionName(region)?.text ?? 'Not recorded'
const filterOf = ({ countries }: WeeklyCoverage): TableFilter => ({ param: 'region', label: 'Region', options: [{ value: '', label: 'All' }, ...[...new Set(countries.map(({ region }) => region))].filter(Boolean).map(value => ({ value, label: regionText(value) }))] })

/** What the map has of the tickers tracked today. Without a map the backend sends 0, which counts nothing. */
export default function AtlasCoverage({ coverage, now }: { coverage: ReadState<WeeklyCoverage>; now: string }) {
  if (coverage.state !== 'ok') return <PageSection title="Coverage"><Unread name="Map coverage" reading={coverage} /></PageSection>
  const { data } = coverage, filter = filterOf(data)
  const onMap = (value: number | null) => data.asOf === null ? null : value
  const columns: Column<WeeklyCountryCoverage>[] = [
    { key: 'country', label: 'Country', phone: 'title', render: ({ country, region }) => <>{countryName(country) ?? <MissingValue reason="not_recorded" />}<span className={styles.onPhone}>, {regionText(region)}</span></> },
    { key: 'region', label: 'Region', width: 130, hideBelow: 720, phone: 'hidden', render: ({ region }) => regionText(region) },
    { key: 'tracked', label: 'Tracked', width: 100, align: 'end', mono: true, phone: 'hidden', render: ({ universeCount }) => universeCount },
    { key: 'map', label: 'On the map', width: 116, align: 'end', mono: true, phone: 'start', render: ({ nodeCount, universeCount }) => {
      const count = onMap(nodeCount)
      return <><span className={styles.onPhone}>{count === null ? `${universeCount} tracked, map not known` : `${count} of ${universeCount} on the map`}</span><span className={styles.offPhone}>{count ?? <MissingValue reason="not_known" />}</span></>
    } },
    { key: 'left', label: 'Left out', width: 100, hideBelow: 640, align: 'end', mono: true, phone: 'hidden', render: ({ excludedCount }) => onMap(excludedCount) },
    { key: 'share', label: 'Share', width: 92, hideBelow: 520, align: 'end', mono: true, phone: 'hidden', render: ({ coverageRatio }) => {
      const share = onMap(coverageRatio)
      return share === null ? null : `${Math.round(share * 100)}%`
    } },
  ]
  return (
    <>
      <PageSection title="Coverage" note={data.asOf ? <>This compares today’s tickers with the map of <Timestamp value={data.asOf} format="day" now={now} />.</> : 'No map to compare with.'}>
        <FactList items={[
          { label: 'Tracked now', value: data.universeCount, mono: true },
          { label: 'On the map', value: onMap(data.nodeCount), mono: true },
          { label: 'Left out', value: onMap(data.excludedCount), mono: true },
          ...(data.exclusionReasonsAvailable ? [] : [{ label: 'Why', value: 'Reasons are not recorded.' }]),
        ]} />
      </PageSection>
      <PageSection title="Countries" note={filter.options.length > 2 ? <TableFilterField filter={filter} /> : null}>
        <PagedTable
          caption="Tracked tickers and tickers on the map, by country" filter={filter} columns={toColumnViews(columns)}
          rows={toRowViews({ columns, rows: data.countries, rowKey: ({ country, region }) => `${country} ${region}` }, ({ region }) => ({ values: { region } }))}
          empty={<PromptPanel tone="warning" label="No rows" title="No countries were returned" description="Check permissions." />}
        />
      </PageSection>
    </>
  )
}
