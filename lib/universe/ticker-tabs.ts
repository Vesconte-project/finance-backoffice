import { date, text } from '../admin-api/input'
import type { FilterOption, FilterSpec } from '../ui/filters'
import { cleanAddress, first, kept, type Params } from './address'
import type { StatementRow } from './ticker-answers'
import { tickerHref } from './tickers'

// The views of one ticker and their addresses. Every filter goes to the server.

export const TABS = [
  { id: 'overview', label: 'Overview' }, { id: 'metrics', label: 'Metrics' }, { id: 'statements', label: 'Statements' },
  { id: 'filings', label: 'Filings' }, { id: 'earnings', label: 'Earnings' }, { id: 'actions', label: 'Corporate actions' },
] as const
export type TabId = typeof TABS[number]['id']
export type SectionId = Exclude<TabId, 'overview'>
export const tabOf = (params: Params): TabId => TABS.find(({ id }) => id === first(params.tab))?.id ?? 'overview'
export const tabHref = (symbol: string, tab: TabId): string => `${tickerHref(symbol)}${tab === 'overview' ? '' : `?tab=${tab}`}`

export const LIMITS: Record<SectionId, number> = { metrics: 1000, statements: 1000, filings: 500, earnings: 1000, actions: 500 }

const SHOW: FilterOption[] = [{ value: 'latest', label: 'Latest' }, { value: 'history', label: 'History' }]
export const STATEMENTS: FilterOption[] = [{ value: 'income_statement', label: 'Income statement' }, { value: 'balance_sheet', label: 'Balance sheet' }, { value: 'cash_flow', label: 'Cash flow' }]
const PERIODS: FilterOption[] = [{ value: '', label: 'Any' }, { value: 'annual', label: 'Annual' }, { value: 'quarterly', label: 'Quarterly' }]
export const EVENT_STATES: FilterOption[] = [{ value: 'reported', label: 'Reported' }, { value: 'estimated', label: 'Estimated' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'unknown', label: 'Unknown' }]
export const ACTION_TYPES: FilterOption[] = [{ value: 'dividend', label: 'Dividend' }, { value: 'split', label: 'Split' }]

// `options`: the closed values, the first one the default. Without it the value is one that the
// backend compares as it is. `show` is not `view`: the list uses `view` for its own panels.
type Filter = { param: string; label: string; options?: FilterOption[]; segments?: true }
const any = (options: FilterOption[]) => [{ value: '', label: 'Any' }, ...options]
const show: Filter = { param: 'show', label: 'Show', options: SHOW, segments: true }
const FILTERS: Record<SectionId, Filter[]> = {
  metrics: [show, { param: 'metric', label: 'Metric' }],
  statements: [{ param: 'statement', label: 'Statement', options: STATEMENTS }, { param: 'period', label: 'Period', options: PERIODS }],
  filings: [{ param: 'form', label: 'Form' }],
  earnings: [show, { param: 'status', label: 'Status', options: any(EVENT_STATES) }, { param: 'period', label: 'Period' }],
  actions: [{ param: 'type', label: 'Type', options: any(ACTION_TYPES) }],
}
export const hasDate = (tab: SectionId): boolean => tab === 'filings' || tab === 'actions'
export const DATE_PARAM = 'asOf'
/** A year being typed is a valid date of the first century. */
export const readDate = (value: string | null): string | null => value !== null && value >= '1900' ? kept(date, value) : null

export type SectionAddress = { values: Record<string, string>; asOf: string | null; /** By more than the history, which hides nothing. */ filtered: boolean }

export function readSectionAddress(tab: SectionId, params: Params): SectionAddress {
  // A link can say `view=history`.
  const given = (param: string) => first(params[param]) ?? (param === 'show' ? first(params.view) : null)
  const values = Object.fromEntries(FILTERS[tab].map(({ param, options }) => {
    const value = given(param)
    return [param, options ? (options.find(option => option.value === value) ?? options[0]).value : (value && kept(text(), value)) || '']
  }))
  const asOf = hasDate(tab) ? readDate(first(params[DATE_PARAM])) : null
  return { values, asOf, filtered: asOf !== null || FILTERS[tab].some(({ param, options, segments }) => !segments && values[param] !== (options?.[0].value ?? '')) }
}

/** Where to go instead, when the address has something the tab does not use. */
export function cleanTabAddress(symbol: string, tab: TabId, params: Params): string | null {
  if (tab === 'overview') return cleanAddress(tickerHref(symbol), params, { cursor: first(params.cursor) || null })
  const { values, asOf } = readSectionAddress(tab, params)
  const written = FILTERS[tab].map(({ param, options }) => [param, values[param] === (options?.[0].value ?? '') ? null : values[param]])
  return cleanAddress(tickerHref(symbol), params, { tab, ...Object.fromEntries(written), [DATE_PARAM]: asOf, selected: first(params.selected) || null })
}

/** `found`: the values of the rows read, for the filters without a closed list. */
export function sectionFilters(tab: SectionId, { values }: SectionAddress, found: readonly (string | null)[] = []): FilterSpec {
  const filters = FILTERS[tab], segments = filters.find(filter => filter.segments)
  return {
    selects: filters.filter(filter => !filter.segments).map(({ param, label, options }) => ({ param, label,
      options: options ?? any([...new Set([values[param], ...found])].filter((value): value is string => Boolean(value)).sort().map(value => ({ value, label: value }))) })),
    segments: segments && { param: segments.param, label: segments.label, options: segments.options! },
  }
}

/** What a tab says when nothing is stored, and its page before this one. */
export const SECTIONS: Record<SectionId, { name: string; oldPage: string; empty: (symbol: string) => string }> = {
  metrics: { name: 'Metrics', oldPage: '/market-metrics', empty: symbol => `No metric is stored for ${symbol}.` },
  statements: { name: 'Statements', oldPage: '/financial-statements', empty: symbol => `No income statement is stored for ${symbol}.` },
  filings: { name: 'Filings', oldPage: '/filings', empty: () => 'Filings are optional.' },
  earnings: { name: 'Earnings', oldPage: '/earnings-events', empty: symbol => `No earnings event is stored for ${symbol}.` },
  actions: { name: 'Corporate actions', oldPage: '/corporate-actions', empty: () => 'Corporate actions are optional.' },
}

/** A number as it is stored, with at most six decimals. */
export function numberText(value: number): string {
  return value !== 0 && Math.abs(value) < 0.000001 ? value.toExponential(3) : value.toLocaleString('en-US', { maximumFractionDigits: 6 })
}

export const periodOf = ({ year, quarter }: Pick<StatementRow, 'year' | 'quarter'>): string | null => [year, quarter].filter(part => part !== null).join(' ') || null
