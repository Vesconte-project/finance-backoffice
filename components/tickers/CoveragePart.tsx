import DataTable from '@/components/ui/DataTable'
import { TextLink } from '@/components/ui/LinkButton'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import PageSection from '@/components/ui/PageSection'
import { CoverageCell } from '@/components/universe/TickerPanel'
import type { CoverageDomain } from '@/lib/answers/data-control-coverage'
import { coverageCell } from '@/lib/ops/coverage'
import { DOMAIN_NAMES, needName } from '@/lib/ops/names'
import type { TickerReadings } from '@/lib/universe/ticker'
import { tabHref, type SectionId } from '@/lib/universe/ticker-tabs'
import { LIST_DOMAINS } from '@/lib/universe/tickers'
import Unread from '@/components/ui/Unread'
import styles from './Tickers.module.css'

const TAB_OF: Record<CoverageDomain, SectionId> = { financialStatements: 'statements', marketMetrics: 'metrics', earningsEvents: 'earnings', filings: 'filings', corporateActions: 'actions' }

export default function CoveragePart({ symbol, tracked, now }: { symbol: string; tracked: TickerReadings['tracked']; now: string }) {
  const row = tracked.state === 'ok' ? tracked.data.row : null
  return (
    <PageSection title="Coverage">
      {tracked.state !== 'ok' ? <Unread form="line" name="Coverage" reading={tracked} />
        : !row ? <p className={styles.quiet}>{tracked.data.whole ? `${symbol} is not in the tracked list.` : `The tracked list was cut before ${symbol}. Its coverage is not known.`}</p>
          : <DataTable
            embedded caption="Coverage" rows={LIST_DOMAINS} rowKey={domain => domain}
            columns={[
              { key: 'domain', label: 'Domain', rowHeader: true, render: domain => <TextLink kind="object" className={styles.wrap} href={tabHref(symbol, TAB_OF[domain])}>{DOMAIN_NAMES[domain]}</TextLink> },
              { key: 'newest', label: 'Newest record', width: 185, mono: true, render: domain => <CoverageCell domain={row.domains[domain]} now={now} /> },
              { key: 'records', label: 'Records', width: 136, align: 'end', mono: true, render: domain => row.domains[domain].recordCount?.toLocaleString('en-US') ?? null },
              { key: 'source', label: 'Source', width: 168, hideBelow: 720, phone: 'hidden', render: domain => row.domains[domain].sources.join(', ')
                || (coverageCell(row.domains[domain]).kind === 'unknown' ? <MissingValue reason="not_known" /> : <QuietFact fact="None" />) },
              { key: 'needed', label: 'Needed', width: 134, hideBelow: 520, muted: true, phone: 'hidden', render: domain => needName(row.domains[domain].coverageClass) },
            ]}
          />}
    </PageSection>
  )
}
