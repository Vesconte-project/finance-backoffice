'use client'

import type { ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import { resultWhen, VERSION_WORDS } from '@/lib/result-versions'
import type { ActionRow, EarningsRow, FilingRow, MetricRow, StatementRow } from '@/lib/universe/ticker-answers'
import { ACTION_TYPES, EVENT_STATES, periodOf } from '@/lib/universe/ticker-tabs'
import { amount, day, option, time } from './Values'

// In the browser, because a list can have a thousand rows and only one of them is open.

export type SectionItem =
  | { tab: 'metrics'; row: MetricRow } | { tab: 'statements'; row: StatementRow } | { tab: 'filings'; row: FilingRow }
  | { tab: 'earnings'; row: EarningsRow } | { tab: 'actions'; row: ActionRow }

const code = (label: string, value: string | null): Fact => ({ label, value, mono: true, missing: 'not_recorded', copy: value })
const plain = (label: string, value: string | null): Fact => ({ label, value, missing: 'not_recorded' })
const number = (label: string, value: number | null): Fact => ({ label, value: amount(value), mono: value !== null })

function describe(item: SectionItem, now: string): { title: string; meta?: ReactNode; stored: Fact[]; origin: Fact[]; action?: ReactNode } {
  const on = (label: string, value: string | null): Fact => ({ label, value: day(value, now) }), at = (label: string, value: string | null): Fact => ({ label, value: time(value, now) })
  switch (item.tab) {
    case 'metrics': {
      const { row } = item
      return { title: row.metric, stored: [number('Value', row.value), plain('Currency', row.currency), on('Observed', row.observed)],
        origin: [plain('Source', row.source), at('Known at', row.knownAt), at('Source updated', row.sourceUpdatedAt), at('Ingested', row.ingestedAt), code('Methodology', row.methodology),
          { label: 'Quality flags', value: row.flags.join(', ') || 'None', mono: row.flags.length > 0 }] }
    }
    case 'statements': {
      const { row } = item
      return { title: row.line, meta: periodOf(row) ?? undefined, stored: [number('Value', row.value), plain('Currency', row.currency), plain('Period', periodOf(row)), on('Period end', row.periodEnd),
        // A value needs no reason.
        ...(row.value === null || row.emptyReason ? [code('Why empty', row.emptyReason)] : []), ...(row.growthReason ? [code('Why no growth', row.growthReason)] : [])],
        origin: [at('Known at', row.knownAt), plain('Source', row.source), code('Accession', row.accession), code('Concept', row.concept), code('Definition', row.definition)] }
    }
    case 'filings': {
      const { row } = item
      return { title: row.form, meta: day(row.filed, now), stored: [on('Filed', row.filed), on('Report date', row.reportDate), plain('Description', row.description)],
        origin: [plain('Source', row.source), code('Accession', row.accession), code('CIK', row.cik), at('Accepted', row.accepted), at('Known at', row.knownAt)],
        action: row.url ? <LinkButton external href={row.url}>Open filing</LinkButton> : undefined }
    }
    case 'earnings': {
      const { row } = item, when = resultWhen(row.when, row.version), version = VERSION_WORDS[row.version]
      return { title: row.period ?? 'Period not recorded', meta: when.day,
        stored: [{ label: 'When', value: <time dateTime={when.stamp}>{when.line}</time> }, ...(when.technical ? [plain('Time details', when.technical)] : []), { label: 'Status', value: option(EVENT_STATES, row.status) },
          ...(version ? [plain('Version', version)] : []),
          number('EPS actual', row.epsActual), number('EPS estimate', row.epsEstimate), number('EPS surprise', row.epsSurprise), number('EPS surprise %', row.epsSurprisePercent),
          number('Revenue actual', row.revenueActual), number('Revenue estimate', row.revenueEstimate), number('Revenue surprise', row.revenueSurprise), number('Revenue surp. %', row.revenueSurprisePercent)],
        origin: [plain('Source', row.source), at('Known at', row.knownAt)] }
    }
    case 'actions': {
      const { row } = item
      return { title: option(ACTION_TYPES, row.type) ?? 'Type not known', meta: day(row.exDate, now),
        stored: [on('Ex-date', row.exDate), on('Record date', row.recordDate), on('Declared', row.declarationDate), on('Payment date', row.paymentDate), number('Amount', row.cash), number('Adjusted amount', row.adjustedCash), plain('Currency', row.currency),
          plain('Frequency', row.frequency), number('Yield', row.dividendYield), { ...plain('Ratio', row.ratio), mono: row.ratio !== null }, number('Split factor', row.splitFactor)],
        origin: [plain('Source', row.source), at('Known at', row.knownAt)] }
    }
  }
}

export default function SectionPanel({ item, symbol, now }: { item: SectionItem; symbol: string; now: string }) {
  const { title, meta, stored, origin, action } = describe(item, now)
  return (
    <SidePanel title={title} identifier={symbol} meta={meta}>
      <PanelSection title="Record"><FactList items={stored} /></PanelSection>
      <PanelSection title="Origin"><FactList items={origin} /></PanelSection>
      {action ? <PanelSection title="Document">{action}</PanelSection> : null}
    </SidePanel>
  )
}
