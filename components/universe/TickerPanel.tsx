import Button from '@/components/ui/Button'
import DataTable from '@/components/ui/DataTable'
import LinkButton from '@/components/ui/LinkButton'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import type { DomainCoverage } from '@/lib/answers/data-control-coverage'
import { coverageCell } from '@/lib/ops/coverage'
import { needName, readinessName } from '@/lib/ops/names'
import { domainLabel, gapSentence, isRepairable, LIST_DOMAINS, repairHref, storedDay, tickerHref, type Ticker } from '@/lib/universe/tickers'
import TickerIdentity from './TickerIdentity'
import styles from './Universe.module.css'

export function CoverageCell({ domain, now }: { domain: DomainCoverage; now: string }) {
  const cell = coverageCell(domain)
  switch (cell.kind) {
    case 'missing': return <StatusBadge status="missing" />
    case 'none': return <QuietFact fact="None" />
    case 'not_recorded': return <MissingValue reason="not_recorded" />
    case 'unknown': return <MissingValue reason="not_known" label="Not verified" />
    default: return <Timestamp value={storedDay(cell.show)} format="day" now={now} />
  }
}

/** `repair`: the permission a repair needs, when this administrator does not have it. */
export default function TickerPanel({ ticker, open, repair, now }: { ticker: Ticker; open: boolean; repair: string | null; now: string }) {
  const { symbol, name, exchange, coverage } = ticker
  const gaps = gapSentence(coverage)
  return (
    <SidePanel
      title={name ?? symbol} identifier={symbol} meta={exchange ? <span className={exchange.code ? styles.mono : undefined}>{exchange.text}</span> : <MissingValue reason={ticker.exchangeMissing} label={ticker.exchangeMissing === 'not_known' ? 'Exchange not known' : 'Exchange not recorded'} />}
      status={gaps.missing ? { status: 'missing', label: `${gaps.missing} missing` } : undefined}
      next={{
        text: gaps.text, clearsWhen: gaps.missing ? 'A record is stored' : undefined,
        action: <LinkButton variant="primary" href={tickerHref(symbol)}>Open ticker</LinkButton>,
        secondary: !isRepairable(symbol) ? undefined : repair === null ? <LinkButton href={repairHref(symbol)}>Dry run repair</LinkButton>
          : <><Button disabled>Dry run repair</Button><p className={styles.why}>Needs <span className={styles.mono}>{repair}</span></p></>,
      }}
    >
      <PanelSection title="Coverage">
        <p className={styles.note}>This is coverage, not freshness.</p>
        <DataTable
          embedded density={28} caption="Coverage" rows={LIST_DOMAINS} rowKey={domain => domain}
          columns={[
            { key: 'domain', label: 'Domain', rowHeader: true, render: domainLabel },
            { key: 'newest', label: 'Newest', width: 98, mono: true, render: domain => <CoverageCell domain={coverage.domains[domain]} now={now} /> },
            { key: 'needed', label: 'Needed', width: 77, muted: true, render: domain => needName(coverage.domains[domain].coverageClass) },
            { key: 'records', label: 'Records', width: 75, align: 'end', mono: true, render: domain => coverage.domains[domain].recordCount ?? <span className={styles.uncounted}>Not known</span> },
          ]}
        />
      </PanelSection>
      <PanelSection title="Identity"><TickerIdentity symbol={symbol} open={open} readiness={readinessName(coverage.readinessState)} /></PanelSection>
    </SidePanel>
  )
}
