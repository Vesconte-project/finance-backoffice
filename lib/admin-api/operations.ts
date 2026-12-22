import { parseDataOpsJob, REPAIRABLE_DOMAINS, retryRefusal } from '../data-ops-jobs'
import {
  AdminInputError, boolean, choice, date, exchange, flag, identifier, integer, list, number, object, oneOf,
  prose, region, registryTicker, required, string, symbol, text, type BodyOf, type Param, type Shape,
} from './input'

// The closed table of everything the backoffice may ask finance-backend. Nothing
// outside it leaves the server. `npm run test:backend-contract` compares each line
// with the backend contract. Not here on purpose: operations the backend answers
// with 410, wipe_rebuild, /v1/model-lab/admin/* and fund rebalances.

type Params = Record<string, Param>
// Why the backoffice does not send a write, read from another operation first.
type Precondition = { operation: 'data-ops.jobs.detail'; refusal: (payload: unknown) => string | null }

export type Operation = {
  access: 'read' | 'write'
  method: 'GET' | 'POST'
  // Template exactly as in the backend contract.
  path: `/v1/${string}`
  // Required besides backoffice.access. Empty: any admitted administrator.
  permissions: readonly string[]
  params: Params
  query: Params
  // Sent on every call; the caller cannot name them.
  fixed: Readonly<Record<string, string>>
  body: Shape
  maxBodyBytes: number
  // The answer goes through as it comes, with its audit headers.
  stream: boolean
  precondition?: Precondition
}

const DEFAULTS = { params: {}, query: {}, fixed: {}, body: {}, maxBodyBytes: 0, stream: false }
type Empty = Record<never, never>

function read<const P extends Params = Empty, const Q extends Params = Empty>(path: Operation['path'],
  options: { params?: P; query?: Q; fixed?: Record<string, string>; permissions?: string[] } = {}) {
  return { ...DEFAULTS, access: 'read' as const, method: 'GET' as const, path, permissions: [`GET ${path}`], ...options } as unknown as
    Omit<Operation, 'access' | 'params' | 'query' | 'body'> & { access: 'read'; params: P; query: Q; body: Empty }
}

function write<const P extends Params = Empty, const B extends Shape = Empty>(path: Operation['path'],
  options: { params?: P; body?: B; maxBodyBytes?: number; permissions?: string[]; stream?: boolean; precondition?: Precondition } = {}) {
  return { ...DEFAULTS, access: 'write' as const, method: 'POST' as const, path, permissions: [`POST ${path}`], maxBodyBytes: 8192, ...options } as unknown as
    Omit<Operation, 'access' | 'params' | 'query' | 'body'> & { access: 'write'; params: P; query: Empty; body: B }
}

// Market reads have no administrative permission and count against the market data
// limits of the administrator's own account.
const market = <const Q extends Params = Empty>(resource: string, query?: Q) =>
  read<{ ticker: Param<true> }, Q>(`/v1/tickers/{ticker}/${resource}`, { params: { ticker: required(symbol) }, query: query ?? {} as Q, permissions: [] })

const limit = (maximum: number) => integer(1, maximum)
const page = integer(0, 100000)
const currency = text(8)
const period = { period_days: integer(0, 25000), startDate: date, endDate: date, currency }
const jobId = { job_id: required(identifier) }
const listing = { region: string(region), exchange: string(exchange) }
const window = { start: string(date), end: string(date) }

export const OPERATIONS = {
  'contracts.read': read('/v1/admin/contracts'),
  'resource-access': write('/v1/admin/resource-access', { permissions: ['administration.resource-access'], stream: true, body: {
    resource_type: required(choice('ai_run', 'research_job', 'research_artifact', 'research_experiment', 'experiment_artifact')),
    resource_id: required(string(identifier)), reason: required(string(prose(500))) } }),

  'operational-state.read': read('/v1/admin/operational-state', { query: { level: oneOf('general', 'operational'), emitter: text(64) } }),
  'operational-state.restricted': read('/v1/admin/operational-state', { query: { emitter: text(64) }, fixed: { level: 'restricted' },
    permissions: ['GET /v1/admin/operational-state', 'operational-state.restricted'] }),
  'prefect.overview': read('/v1/admin/ops/prefect/overview'),

  'data-control.coverage': read('/v1/admin/data-control/coverage', { query: { search: text(), limit: limit(1000), offset: integer(0, 1000000) } }),
  'data-control.sources': read('/v1/admin/data-control/sources', { query: { domain: text(), limit: limit(500) } }),
  'data-control.domains': read('/v1/admin/data-control/domains'),
  'data-control.calendar': read('/v1/admin/data-control/calendar', { query: { startDate: date, endDate: date, symbol, asOf: date, latestOnly: flag, limit: limit(500) } }),
  'data-control.disclosures': read('/v1/admin/data-control/disclosures', { query: { symbol, asOf: date, latestOnly: flag, limit: limit(500) } }),

  'data-ops.health': read('/v1/admin/analyst/data-ops/health', { query: { domains: text(), start_date: date, end_date: date, ticker: symbol } }),
  'data-ops.inventory': read('/v1/admin/analyst/data-ops/inventory', { query: { domains: text(), limit: limit(5000) } }),
  'data-ops.coverage': read('/v1/admin/analyst/data-ops/coverage', { query: { domain: required(text()), entity_key: required(text()), start_date: date, end_date: date } }),
  'data-ops.coverage-gaps': read('/v1/admin/analyst/data-ops/coverage-gaps', { query: { domain: required(text()), entity_key: required(text()) } }),
  'data-ops.jobs.list': read('/v1/admin/analyst/data-ops/rebuild-jobs', { query: { domain: text(), status: text(), limit: limit(300) } }),
  'data-ops.jobs.detail': read('/v1/admin/analyst/data-ops/rebuild-jobs/{job_id}', { params: jobId }),
  // The backend defaults are a real run over the whole domain, so both the dry run
  // and the scope must be stated. A series_key scope is not offered: for these
  // domains the worker ignores the key and takes every active symbol.
  'data-ops.jobs.create': write('/v1/admin/analyst/data-ops/rebuild-jobs', { body: {
    domain: required(choice(...REPAIRABLE_DOMAINS)),
    mode: required(choice('rebuild_missing_only', 'rebuild_from_start_date')),
    dry_run: required(boolean),
    requested_scope_label: string(text(300)),
    scope: required(object({ scope_type: required(choice('ticker', 'region', 'date_range', 'whole_domain')),
      ticker: string(registryTicker), region: string(region), start_date: string(date), end_date: string(date) }, scope => {
      if ((scope.scope_type === 'ticker') !== Boolean(scope.ticker)) throw new AdminInputError('scope.ticker goes with the ticker scope, and only with it.')
      if ((scope.scope_type === 'region') !== Boolean(scope.region)) throw new AdminInputError('scope.region goes with the region scope, and only with it.')
      if (scope.scope_type === 'date_range' && !(scope.start_date && scope.end_date)) throw new AdminInputError('scope.start_date and scope.end_date are required for a date range.')
    })),
  } }),
  // A retry repeats the stored parameters, so the job is read first: repeating a
  // wipe would be the same as offering one.
  'data-ops.jobs.retry': write('/v1/admin/analyst/data-ops/rebuild-jobs/{job_id}/retry', { params: jobId,
    permissions: ['POST /v1/admin/analyst/data-ops/rebuild-jobs/{job_id}/retry', 'GET /v1/admin/analyst/data-ops/rebuild-jobs/{job_id}'],
    precondition: { operation: 'data-ops.jobs.detail', refusal: payload => retryRefusal(parseDataOpsJob(payload)) } }),

  'entities.resolve': read('/v1/admin/entities/resolve', { query: { symbol: required(symbol) } }),
  'entity-layer.summary': read('/v1/admin/analyst/entity-layer/summary'),
  'entity-layer.dedup': read('/v1/admin/analyst/entity-layer/dedup', { query: { limit: limit(1000) } }),
  'entity-layer.tail': read('/v1/admin/analyst/entity-layer/tail', { query: { limit: limit(1000) } }),
  'entity-layer.source-health': read('/v1/admin/analyst/entity-layer/source-health', { query: { sample_limit: limit(100) } }),
  'entity-layer.review': read('/v1/admin/analyst/entity-layer/review', { query: { limit: limit(1000) } }),
  'entity-layer.entities': read('/v1/admin/analyst/entity-layer/entities', { query: { symbol: text(), entityId: text(), lei: text(), q: text(), limit: limit(1000) } }),

  'relationship-map.source-health': read('/v1/admin/relationship-map/source-health'),
  'relationship-map.coverage': read('/v1/admin/analyst/relationship-map/coverage'),
  'relationship-map.frontier': read('/v1/admin/analyst/relationship-map/frontier'),

  'tickers.status': read('/v1/admin/tickers/status', { query: { ticker: required(symbol), region, exchange } }),
  'tickers.onboarding-preview': read('/v1/admin/tickers/onboarding-preview', { query: { q: required(text()), region_hint: region } }),
  'tickers.request': write('/v1/admin/tickers/request', { body: { ticker: required(string(registryTicker)), ...listing, ...window,
    instrument_type_hint: string(text(64)), history_limit: number(1, 1000) } }),
  'tickers.backfill-bulk': write('/v1/admin/tickers/backfill-bulk', { maxBodyBytes: 16384, body: { tickers: required(list(registryTicker, 500)), ...listing, ...window,
    history_limit: number(1, 1000) } }),
  'tickers.remove': write('/v1/admin/tickers/remove', { body: { ticker: required(string(registryTicker)), ...listing, reason: string(prose(500)) } }),

  'models.active-pointers': read('/v1/admin/analyst/registry/active-pointers', { query: { strategy_family: text(), universe: text() }, fixed: { environment: 'production' } }),
  'models.daily-inference': read('/v1/admin/analyst/production/daily-inference', { query: { status: text(), universe: text(), limit: limit(200), offset: integer(0, 5000) },
    fixed: { environment: 'production' } }),

  'market.index': read('/v1/tickers/index', { permissions: [] }),
  'market.profile': market('profile', { currency }),
  'market.summary': market('summary', { currency }),
  'market.readings': market('readings'),
  'market.scorecard': market('scorecard'),
  'market.history': market('history', period),
  'market.ohlc': market('ohlc', period),
  'market.technical-series': market('technical-series', { indicators: required(text()), ...period }),
  'market.events': market('events', { startDate: date, endDate: date, asOf: date, latestOnly: flag, limit: limit(500), page }),
  'market.disclosures': market('disclosures', { asOf: date, latestOnly: flag, limit: limit(500), page }),
  'market.filings': market('filings', { formType: text(), asOf: date, latestOnly: flag, limit: limit(500), page }),
  'market.corporate-actions': market('corporate-actions', { actionType: oneOf('dividend', 'split'), asOf: date, latestOnly: flag, limit: limit(500), page, currency }),
  'market.earnings-events': market('earnings-events', { eventStatus: oneOf('reported', 'estimated', 'scheduled', 'unknown'), fiscalPeriod: text(), latestOnly: flag, limit: limit(1000), page }),
  'market.earnings-events.latest': market('earnings-events/latest', { eventStatus: oneOf('reported', 'estimated', 'scheduled', 'unknown'), fiscalPeriod: text(), limit: limit(1000), page }),
  'market.financial-statements': market('financial-statements', { statementType: oneOf('income_statement', 'balance_sheet', 'cash_flow'), periodType: oneOf('annual', 'quarterly'),
    lineItemId: text(), latestOnly: flag, limit: limit(1000), page, currency }),
  'market.market-metrics': market('market-metrics', { metric: text(), latestOnly: flag, limit: limit(1000), page, currency }),
} satisfies Record<string, Operation>

// The admission check of every request. It has no operation id, so no browser route
// reaches it.
export const ADMISSION: Operation = read('/v1/admin/me', { permissions: [] })

type Table = typeof OPERATIONS
export type OperationId = keyof Table
export type ReadOperationId = { [K in OperationId]: Table[K]['access'] extends 'read' ? K : never }[OperationId]
export type WriteOperationId = Exclude<OperationId, ReadOperationId>

type Value = string | number | boolean
type RequiredKeys<Q extends Params> = { [K in keyof Q]: Q[K] extends Param<true> ? K : never }[keyof Q]
type QueryOf<Q extends Params> = { [K in RequiredKeys<Q>]: Value } & { [K in Exclude<keyof Q, RequiredKeys<Q>>]?: Value | null }
type Part<Name extends string, T, Needed> = [keyof T] extends [never] ? { [K in Name]?: undefined } :
  [Needed] extends [never] ? { [K in Name]?: T } : { [K in Name]: T }

// What a caller gives for one operation: its path parameters, query and body.
export type OperationInput<Id extends OperationId> =
  Part<'params', { [K in keyof Table[Id]['params']]: string }, keyof Table[Id]['params']> &
  Part<'query', QueryOf<Table[Id]['query']>, RequiredKeys<Table[Id]['query']>> &
  Part<'body', BodyOf<Table[Id]['body']>, keyof Table[Id]['body']>

export function findOperation(id: string): Operation | null {
  return Object.hasOwn(OPERATIONS, id) ? OPERATIONS[id as OperationId] : null
}

// Hides or disables a control. It never authorizes: the backend decides each call.
export function isPermitted(id: OperationId, permissions: readonly string[]): boolean {
  return permissions.includes('backoffice.access') && OPERATIONS[id].permissions.every(permission => permissions.includes(permission))
}

export function permittedOperations(permissions: readonly string[]): OperationId[] {
  return (Object.keys(OPERATIONS) as OperationId[]).filter(id => isPermitted(id, permissions))
}
