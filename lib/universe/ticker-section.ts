import { readState, type ReadState } from '../ops/read'
import { parseActions, parseEarnings, parseFilings, parseMetrics, parseStatements, type ActionRow, type EarningsRow, type FilingRow, type MetricRow, type Section, type StatementRow } from './ticker-answers'
import { LIMITS, type SectionAddress, type SectionId } from './ticker-tabs'

export type SectionReading =
  | { tab: 'metrics'; reading: ReadState<Section<MetricRow>> } | { tab: 'statements'; reading: ReadState<Section<StatementRow>> } | { tab: 'filings'; reading: ReadState<Section<FilingRow>> }
  | { tab: 'earnings'; reading: ReadState<Section<EarningsRow>> } | { tab: 'actions'; reading: ReadState<Section<ActionRow>> }

/** The one reading of a tab. */
export async function readSection(tab: SectionId, symbol: string, { values, asOf }: SectionAddress): Promise<SectionReading> {
  const params = { ticker: symbol }, limit = LIMITS[tab], given = (param: string) => values[param] || null
  switch (tab) {
    case 'metrics': return { tab, reading: await readState('tickers.market-metrics', { params, query: { metric: given('metric'), latestOnly: values.show === 'latest', limit } }, parseMetrics) }
    case 'statements': return { tab, reading: await readState('tickers.financial-statements', { params, query: { statementType: given('statement'), periodType: given('period'), limit } }, parseStatements) }
    case 'filings': return { tab, reading: await readState('tickers.filings', { params, query: { formType: given('form'), asOf, limit } }, parseFilings) }
    case 'earnings': return { tab, reading: await readState(values.show === 'latest' ? 'tickers.earnings-events.latest' : 'tickers.earnings-events', { params, query: { eventStatus: given('status'), fiscalPeriod: given('period'), limit } }, parseEarnings) }
    case 'actions': return { tab, reading: await readState('tickers.corporate-actions', { params, query: { actionType: given('type'), asOf, limit } }, parseActions) }
  }
}
