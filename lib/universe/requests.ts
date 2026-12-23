import type { OperationInput } from '../admin-api/operations'
import { exchange as exchangeRule, region as regionRule, registryTicker } from '../admin-api/input'
import type { TickerRequest } from '../answers/tickers-requests'
import { exchangeName, regionName, REGIONS } from '../ops/names'
import { CHECKED, readFilters, type FilterSpec, type FilterValues } from '../ui/filters'
import { CURSOR_PARAM, readCursor } from '../ui/pagination'
import { cleanAddress, first, kept, type Params } from './address'

// The registry of requested tickers: what the address asks for, and which entries can be
// rejected from here.

export const PAGE_LIMIT = 50
export const SEARCH_MAX = 32

export const EVERY_STATUS = ['pending_validation', 'rejected', 'active', 'suspended'] as const
export const VIEWS = { open: ['pending_validation', 'rejected'], suspended: ['suspended'], active: ['active'], all: EVERY_STATUS } as const
export type View = keyof typeof VIEWS

// `review`: whether the filter works. A backend that ignores it would answer with every
// suspended ticker. Null: the list was not read, so nobody knows.
export const requestFilters = ({ view, review }: { view: View; review: boolean | null }): FilterSpec => ({
  search: { param: 'q', label: 'Symbol starts with', placeholder: 'Symbol starts with' },
  selects: [{ param: 'region', label: 'Region', options: [{ value: '', label: 'Any' }, ...REGIONS.map(([value, label]) => ({ value, label }))] }],
  checks: view === 'suspended' ? [{ param: 'review', label: 'Review overdue', ...(review ? {} : { unavailable: review === null ? 'The list was not read' : 'Not on this backend yet' }) }] : [],
  segments: { param: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }, { value: 'suspended', label: 'Suspended' }, { value: 'active', label: 'Active' }, { value: 'all', label: 'All' }] },
})

export type RequestsAddress = { values: FilterValues; view: View; overdue: boolean; cursor: string | null; selected: string | null; follow: string | null }

export function readRequestsAddress(params: Params): RequestsAddress {
  // The links of the other pages say `review=overdue`.
  const get = (name: string) => name === 'review' && first(params.review) === 'overdue' ? CHECKED : first(params[name])
  const view = readFilters(requestFilters({ view: 'all', review: false }), { get }).status as View
  const values = readFilters(requestFilters({ view, review: true }), { get }), follow = get('follow')
  return { values, view, overdue: values.review === CHECKED, cursor: readCursor(params[CURSOR_PARAM]), selected: get('selected'), follow: follow && isRegistryKey(follow) ? follow : null }
}

export function cleanRequestsAddress(params: Params, { values, view, overdue, follow }: RequestsAddress, selected: string | null): string | null {
  return cleanAddress('/universe/requests', params, {
    q: values.q ? first(params.q) : null, region: values.region || null, status: view === 'open' ? null : view, review: overdue ? CHECKED : null,
    [CURSOR_PARAM]: params[CURSOR_PARAM] ?? null, selected, follow,
  })
}

export const requestsQuery = ({ values, view, overdue, cursor }: RequestsAddress): OperationInput<'tickers.requests'>['query'] =>
  ({ status: [...VIEWS[view]], review: overdue ? 'overdue' : null, region: values.region || null, q: values.q || null, cursor, limit: PAGE_LIMIT })

export const isRegistryKey = (value: string) => /^[A-Z0-9][A-Z0-9.-]{0,15}\|[a-z][a-z0-9_-]{0,31}\|(?:default|[A-Z0-9][A-Z0-9 ._-]{0,31})$/.test(value)

export const listingText = ({ region, exchange, exchange_mic }: Pick<TickerRequest, 'region' | 'exchange' | 'exchange_mic'>): string =>
  `${regionName(region)?.text ?? 'region not recorded'}, ${exchangeName({ mic: exchange_mic, exchange })?.text ?? 'default exchange'}`

export type Rejection = { registryKey: string; ticker: string; listing: string; body: OperationInput<'tickers.remove'>['body'] }

// Null: this entry is not offered at all. An active entry may still be loading, and nothing
// served tells it from one that ended, so only a pending one can be rejected.
export function rejection(entry: TickerRequest): Rejection | { refused: string } | null {
  if (entry.status !== 'pending_validation') return null
  if (!entry.region || entry.region === 'unknown') return { refused: 'The region is not recorded.' }
  const ticker = kept(registryTicker, entry.input_symbol), region = kept(regionRule, entry.region), exchange = entry.exchange === null ? undefined : kept(exchangeRule, entry.exchange)
  // The flow finds the entry by this same key. With another one it would write a new entry.
  if (!ticker || !region || exchange === null || `${ticker}|${region}|${exchange ?? 'default'}` !== entry.registry_key) return { refused: "This registry entry can't be rejected here." }
  return { registryKey: entry.registry_key, ticker, listing: listingText(entry), body: { ticker, region, ...(exchange ? { exchange } : {}), reason: 'removed_by_request' } }
}
