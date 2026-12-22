import { COVERAGE_DOMAINS, type Coverage, type CoverageDomain, type CoverageRow } from '../answers/data-control-coverage'
import type { IndexedTicker, TickerIndex } from '../answers/tickers-index'
import { coverageCell, domainCount, isWhole, missingRequired, tickersWithGaps } from '../ops/coverage'
import { DOMAIN_NAMES, exchangeName, registryName } from '../ops/names'
import type { ReadState } from '../ops/read'
import { matchesFilters, readFilters, type FilterSpec, type FilterValues } from '../ui/filters'
import { OFFSET_PARAM, readOffset } from '../ui/pagination'
import { readSort, SORT_PARAM, sortRows, writeSort, type Sort } from '../ui/table'
import type { ParamChanges } from '../ui/url'
import { cleanAddress, first, type Params } from './address'

// The list of tracked tickers. "Tracked" says nothing of the registry, so no word here is
// "active". Null always means not known.

export const READ_LIMIT = 1000
export const PAGE_SIZE = 25
const SEARCH_MAX = 100

// The columns of the approved list, which is not the order of the answer.
export const LIST_DOMAINS = ['financialStatements', 'marketMetrics', 'earningsEvents', 'filings', 'corporateActions'] as const satisfies readonly CoverageDomain[]
export const domainLabel = (domain: CoverageDomain) => domain === 'corporateActions' ? 'Corp. actions' : DOMAIN_NAMES[domain]

const MISSING: Record<string, CoverageDomain> = { statements: 'financialStatements', metrics: 'marketMetrics', earnings: 'earningsEvents' }
export const SORTABLE = ['symbol', 'company', 'exchange'] as const

// `names`: the index was read. `cut`: the backend has more tickers than one reading brings, so
// it searches and pages by itself, and nothing can be counted, filtered or ordered.
export function tickerFilters({ names, cut, counts }: { names: boolean; cut: boolean; counts?: { all: number | null; gaps: number | null } }): FilterSpec {
  const search = { param: 'q', label: 'Filter tickers', placeholder: names && !cut ? 'Symbol or name' : 'Symbol' }
  return cut ? { search } : {
    search,
    selects: [{ param: 'missing', label: 'Missing', options: [{ value: 'any', label: 'Any' }, ...Object.entries(MISSING).map(([value, domain]) => ({ value, label: DOMAIN_NAMES[domain] }))] }],
    // `view` is taken: the list uses it for its own panels.
    segments: { param: 'show', label: 'Show', options: [{ value: 'all', label: 'All', count: counts?.all }, { value: 'gaps', label: 'With gaps', count: counts?.gaps }] },
  }
}

export type TickersAddress = { values: FilterValues; sort: Sort | null; offset: number; selected: string | null }

export function readTickersAddress(params: Params, spec: FilterSpec): TickersAddress {
  // The links of the other pages say `view=gaps`.
  const get = (name: string) => first(params[name]) ?? (name === 'show' ? first(params.view) : null)
  const values = readFilters(spec, { get })
  if (values.q.length > SEARCH_MAX) values.q = ''
  return { values, sort: spec.selects ? readSort({ get }, SORTABLE) : null, offset: readOffset(first(params[OFFSET_PARAM])), selected: get('selected') }
}

export function cleanTickersAddress(params: Params, spec: FilterSpec, { values, sort }: TickersAddress, shown: { offset: number; selected: string | null }): string | null {
  const wanted: ParamChanges = {
    // As typed: a space at the end is the start of the next word.
    q: values.q ? first(params.q) : null,
    missing: values.missing && values.missing !== 'any' ? values.missing : null,
    show: values.show === 'gaps' ? 'gaps' : null,
    [SORT_PARAM]: writeSort(sort),
    [OFFSET_PARAM]: shown.offset ? String(shown.offset) : null,
    selected: shown.selected,
  }
  return cleanAddress('/universe', params, wanted)
}

export type Ticker = {
  symbol: string
  // Why there is no name or exchange: the index has none, or it does not say.
  name: string | null; nameMissing: 'not_recorded' | 'not_known'
  exchange: { text: string; code: boolean } | null; exchangeMissing: 'not_recorded' | 'not_known'
  // Only a state that was served and is not active. Without one the index proves nothing.
  registry: string | null
  coverage: CoverageRow
}

export function joinNames(rows: readonly CoverageRow[], index: ReadState<TickerIndex>): Ticker[] {
  const own = new Map<string, IndexedTicker>(), siblings = new Map<string, IndexedTicker>()
  if (index.state === 'ok') for (const item of index.data.items) {
    own.set(item.symbol, item)
    for (const symbol of item.sibling_symbols) if (!siblings.has(symbol)) siblings.set(symbol, item)
  }
  return rows.map(coverage => {
    const { symbol } = coverage, exact = own.get(symbol), named = exact ?? siblings.get(symbol)
    return {
      symbol, coverage,
      name: named?.name ?? null, nameMissing: named ? 'not_recorded' : 'not_known',
      // Another listing of the company is on another exchange.
      exchange: exact ? exchangeName({ mic: exact.exchangeMic, exchange: exact.exchange }) : null, exchangeMissing: exact ? 'not_recorded' : 'not_known',
      registry: exact && exact.lifecycle_state !== 'active' ? registryName(exact.lifecycle_state) : null,
    }
  })
}

const VALUES = { symbol: (ticker: Ticker) => ticker.symbol, company: (ticker: Ticker) => ticker.name, exchange: (ticker: Ticker) => ticker.exchange?.text ?? null }

const domainsAsked = ({ missing, show }: FilterValues): readonly CoverageDomain[] => MISSING[missing] ? [MISSING[missing]] : show === 'gaps' ? Object.values(MISSING) : []

export function filterTickers(tickers: readonly Ticker[], { values, sort }: Pick<TickersAddress, 'values' | 'sort'>, spec: FilterSpec): Ticker[] {
  const { missing, show } = values, domain = MISSING[missing]
  const found = tickers.filter(({ symbol, name, coverage: { domains } }) =>
    matchesFilters({ search: spec.search }, { q: values.q }, { text: `${symbol} ${name ?? ''}` })
    && (!domain || domains[domain].state === 'missing')
    && (show !== 'gaps' || COVERAGE_DOMAINS.some(key => domains[key].coverageClass === 'required' && domains[key].state === 'missing')))
  return sortRows(found, sort, (ticker, column) => VALUES[column as keyof typeof VALUES](ticker))
}

/** The domains a filter asks about that were not read for every ticker: nothing found proves nothing. */
export function unprovenDomains(coverage: Coverage, values: FilterValues): CoverageDomain[] {
  return domainsAsked(values).filter(domain => coverage.unavailableDomains.includes(domain) || coverage.rows.some(({ domains }) => coverageCell(domains[domain]).kind === 'unknown'))
}

/** The first row of the page asked for, or of the last one. */
export const pageOffset = (offset: number, total: number): number => Math.min(Math.floor(offset / PAGE_SIZE), Math.max(0, Math.ceil(total / PAGE_SIZE) - 1)) * PAGE_SIZE

export const isCut = ({ rows, total }: Coverage): boolean => total > rows.length

export function tickerCounts(coverage: Coverage): { all: number | null; gaps: number | null; domains: Record<CoverageDomain, { covered: number; total: number } | null> } {
  return { all: isWhole(coverage) ? coverage.total : null, gaps: tickersWithGaps(coverage),
    domains: Object.fromEntries(COVERAGE_DOMAINS.map(domain => [domain, domainCount(coverage, domain)])) as Record<CoverageDomain, { covered: number; total: number } | null> }
}

const joined = (words: readonly string[]) => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
/** "Statements and earnings". */
export const domainList = (domains: readonly CoverageDomain[], later: 'lower' | 'same' = 'lower') =>
  joined(domains.map((domain, index) => index && later === 'lower' ? DOMAIN_NAMES[domain].toLowerCase() : DOMAIN_NAMES[domain]))

/** The line above the table for the domains that no ticker has. */
export function unreadDomainsText({ unavailableDomains }: Pick<Coverage, 'unavailableDomains'>): string | null {
  const unread = LIST_DOMAINS.filter(domain => unavailableDomains.includes(domain))
  if (!unread.length) return null
  return unread.length === LIST_DOMAINS.length ? 'No coverage domain could be read.' : `${domainList(unread, 'same')} could not be read. ${LIST_DOMAINS.length - unread.length === 1 ? 'The other domain was.' : 'The other domains were.'}`
}

/** What the coverage of one ticker says first. `missing` has only required domains. */
export function gapSentence(row: CoverageRow): { missing: number; text: string } {
  const missing = LIST_DOMAINS.filter(domain => row.domains[domain].coverageClass === 'required' && row.domains[domain].state === 'missing')
  const known = missingRequired(row) !== null
  if (missing.length) return { missing: missing.length, text: `${domainList(missing)} have no stored record.${known ? '' : ' Another required domain was not verified.'}` }
  return { missing: 0, text: known ? 'No required domain is missing.' : 'Not every required domain was verified.' }
}

/** Some of these times have no zone. Their day is still the one stored. */
export const storedDay = (value: string): string => /\d[T ].*(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : value.slice(0, 10)

/** The repair form takes only these symbols. */
export const isRepairable = (symbol: string): boolean => /^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(symbol)
export const repairHref = (symbol: string): string => `/data/jobs?new=1&target=ticker&ticker=${encodeURIComponent(symbol)}`
export const tickerHref = (symbol: string): string => `/tickers/${encodeURIComponent(symbol)}`
