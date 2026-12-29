import { readState, type ReadState } from '../ops/read'
import { versionOf } from '../result-versions'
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
    case 'earnings': {
      const query = { eventStatus: given('status'), fiscalPeriod: given('period'), limit }
      if (values.show === 'latest') return { tab, reading: withVersions(await readState('tickers.earnings-events.latest', { params, query }, parseEarnings), () => 'in_force') }
      const [every, latest] = await Promise.all([false, true].map(latestOnly => readState('tickers.earnings-events', { params, query: { ...query, latestOnly } }, parseEarnings)))
      const inForce = latest.state === 'ok' ? new Set(latest.data.rows.map(({ id }) => id)) : null
      return { tab, reading: withVersions(every, id => versionOf(id, inForce)) }
    }
    case 'actions': return { tab, reading: await readState('tickers.corporate-actions', { params, query: { actionType: given('type'), asOf, limit } }, parseActions) }
  }
}

const withVersions = (reading: ReadState<ReturnType<typeof parseEarnings>>, version: (id: string) => EarningsRow['version']): ReadState<Section<EarningsRow>> =>
  reading.state === 'ok' ? { state: 'ok', data: { ...reading.data, rows: reading.data.rows.map(row => ({ ...row, version: version(row.id) })) } } : reading
