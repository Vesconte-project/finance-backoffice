import type { Column } from '@/components/ui/table-view'
import type { ActionRow, EarningsRow, FilingRow, MetricRow, StatementRow } from '@/lib/universe/ticker-answers'
import { resultWhen, VERSION_WORDS } from '@/lib/result-versions'
import { ACTION_TYPES, EVENT_STATES, periodOf, type SectionId } from '@/lib/universe/ticker-tabs'
import { amount, day, NOT_RECORDED, option, stored } from './Values'

type Rows = { metrics: MetricRow; statements: StatementRow; filings: FilingRow; earnings: EarningsRow; actions: ActionRow }

function paid({ type, cash, currency, ratio }: ActionRow) {
  if (type === 'split' || (cash === null && ratio !== null)) return stored(ratio)
  return cash === null ? NOT_RECORDED : <>{amount(cash)} {currency ?? 'currency not recorded'}</>
}

/** The hour is in the panel. */
function resultDay({ when, version }: EarningsRow) {
  const { lead, day, stamp } = resultWhen(when, version)
  return <time dateTime={stamp}>{lead ? `${lead} ${day}` : day}</time>
}

function resultStatus({ status, version }: EarningsRow) {
  const state = option(EVENT_STATES, status), words = VERSION_WORDS[version]
  return words ? `${state ?? 'Status not known'}, ${words}` : state
}

/** On the phone each table keeps three columns. The panel has the rest. */
export const sectionColumns = (now: string): { [Tab in SectionId]: Column<Rows[Tab]>[] } => ({
  metrics: [
    { key: 'metric', label: 'Metric', mono: true, rowHeader: true, phone: 'title', render: row => row.metric },
    { key: 'value', label: 'Value', width: 170, align: 'end', mono: true, phone: 'badge', render: row => amount(row.value) },
    { key: 'currency', label: 'Currency', width: 120, hideBelow: 520, phone: 'hidden', render: row => stored(row.currency) },
    { key: 'observed', label: 'Observed', width: 120, mono: true, phone: 'start', phoneLabel: 'Observed', render: row => day(row.observed, now) },
    { key: 'source', label: 'Source', width: 190, hideBelow: 720, muted: true, phone: 'hidden', render: row => stored(row.source) },
  ],
  statements: [
    { key: 'line', label: 'Line', rowHeader: true, phone: 'title', render: row => row.line },
    { key: 'value', label: 'Value', width: 190, align: 'end', mono: true, phone: 'badge', render: row => amount(row.value) },
    { key: 'currency', label: 'Currency', width: 120, hideBelow: 520, phone: 'hidden', render: row => stored(row.currency) },
    { key: 'period', label: 'Period', width: 110, mono: true, phone: 'start', render: row => stored(periodOf(row)) },
    { key: 'end', label: 'Period end', width: 120, mono: true, hideBelow: 640, phone: 'hidden', render: row => day(row.periodEnd, now) },
  ],
  filings: [
    { key: 'form', label: 'Form', width: 110, mono: true, strong: true, rowHeader: true, phone: 'title', render: row => row.form },
    { key: 'filed', label: 'Filed', width: 120, mono: true, phone: 'badge', render: row => day(row.filed, now) },
    { key: 'report', label: 'Report date', width: 120, mono: true, hideBelow: 640, phone: 'hidden', render: row => day(row.reportDate, now) },
    { key: 'description', label: 'Description', phone: 'start', phoneLabel: '', render: row => stored(row.description) },
    { key: 'source', label: 'Source', width: 150, hideBelow: 840, muted: true, phone: 'hidden', render: row => stored(row.source) },
  ],
  earnings: [
    { key: 'period', label: 'Period', rowHeader: true, mono: true, phone: 'title', render: row => stored(row.period) },
    { key: 'when', label: 'When', width: 210, mono: true, phone: 'hidden', render: resultDay },
    { key: 'status', label: 'Status', width: 190, phone: 'badge', render: resultStatus },
    { key: 'eps', label: 'EPS actual', width: 130, align: 'end', mono: true, phone: 'start', phoneLabel: 'EPS actual', render: row => amount(row.epsActual) },
    { key: 'estimate', label: 'EPS estimate', width: 130, align: 'end', mono: true, hideBelow: 640, phone: 'hidden', render: row => amount(row.epsEstimate) },
    { key: 'revenue', label: 'Revenue actual', width: 180, align: 'end', mono: true, hideBelow: 840, phone: 'hidden', render: row => amount(row.revenueActual) },
  ],
  actions: [
    { key: 'type', label: 'Type', rowHeader: true, phone: 'title', render: row => option(ACTION_TYPES, row.type) },
    { key: 'ex', label: 'Ex-date', width: 130, mono: true, phone: 'badge', render: row => day(row.exDate, now) },
    { key: 'amount', label: 'Amount or ratio', width: 200, align: 'end', mono: true, phone: 'start', phoneLabel: '', render: paid },
    { key: 'payment', label: 'Payment date', width: 130, mono: true, hideBelow: 640, phone: 'hidden', render: row => day(row.paymentDate, now) },
    { key: 'source', label: 'Source', width: 170, hideBelow: 720, muted: true, phone: 'hidden', render: row => stored(row.source) },
  ],
})
