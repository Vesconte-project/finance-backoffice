import { REPAIR_MODES, REPAIR_SCOPES, REPAIRABLE_DOMAINS, scopeRefusal } from '../data-ops-jobs'
import { REGIONS } from '../ops/names'
import {
  AdminInputError, choice, date, exchange, flag, identifier, instant, integer, list, listedTicker, month, object, oneOf,
  onlyTrue, prose, region, registryTicker, repeated, requestRegion, required, string, symbol, text, uuid, type BodyOf, type Param, type Shape,
} from './input'

// The closed table of everything the backoffice may ask finance-backend. Nothing
// outside it leaves the server. `npm run test:backend-contract` compares each line
// with the backend contract. Not here on purpose: operations the backend answers
// with 410, wipe_rebuild, /v1/model-lab/admin/* and fund rebalances.

type Params = Record<string, Param>

export type Operation = {
  access: 'read' | 'write'
  // Whether /api/admin answers it. A read goes to the browser as the backend wrote it, free
  // text included, so a read that a page makes with `readState` stays on the server.
  browser: boolean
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
  // The fields of the answer of a write that go to the browser. The backend repeats free text
  // there, such as the reason of an earlier rejection. Empty for a read and for a stream.
  answer: readonly string[]
}

const DEFAULTS = { params: {}, query: {}, fixed: {}, body: {}, maxBodyBytes: 0, stream: false, answer: [] }
type Empty = Record<never, never>

function read<const P extends Params = Empty, const Q extends Params = Empty, const B extends boolean = false>(path: Operation['path'],
  options: { browser?: B; params?: P; query?: Q; fixed?: Record<string, string>; permissions?: string[] } = {}) {
  return { ...DEFAULTS, access: 'read' as const, browser: false, method: 'GET' as const, path, permissions: [`GET ${path}`], ...options } as unknown as
    Omit<Operation, 'access' | 'browser' | 'params' | 'query' | 'body'> & { access: 'read'; browser: B; params: P; query: Q; body: Empty }
}

// A write without the fields of its answer, or `stream`, does not compile.
type Answered = { answer: readonly [string, ...string[]]; stream?: never } | { stream: true; answer?: never }

function write<const P extends Params = Empty, const B extends Shape = Empty>(path: Operation['path'],
  options: { params?: P; body?: B; maxBodyBytes?: number; permissions?: string[] } & Answered) {
  return { ...DEFAULTS, access: 'write' as const, browser: true, method: 'POST' as const, path, permissions: [`POST ${path}`], maxBodyBytes: 8192, ...options } as unknown as
    Omit<Operation, 'access' | 'params' | 'query' | 'body'> & { access: 'write'; params: P; query: Empty; body: B }
}

// Market reads have no administrative permission and count against the market data
// limits of the administrator's own account.
const market = <const Q extends Params = Empty>(resource: string, query?: Q) =>
  read<{ ticker: Param<true> }, Q, true>(`/v1/tickers/{ticker}/${resource}`, { browser: true, params: { ticker: required(symbol) }, query: query ?? {} as Q, permissions: [] })

// The same reads for administrators: no market data limits, and the backend records each
// one. It refuses `page`, `startDate` and `endDate` here.
const ticker = <const Q extends Params = Empty>(resource: string, query?: Q) =>
  read<{ ticker: Param<true> }, Q>(`/v1/admin/tickers/{ticker}/${resource}`, { params: { ticker: required(listedTicker) }, query: query ?? {} as Q })

const limit = (maximum: number) => integer(1, maximum)
const page = integer(0, 100000)
const currency = text(8)
const period = { period_days: integer(0, 25000), startDate: date, endDate: date, currency }
const jobId = { job_id: required(identifier) }
// Without a region the backend would write in `us`.
const listing = { region: required(string(region)), exchange: string(exchange) }
// A new ticker goes to a region that has a daily run. A removal names the region of an entry
// that exists, whatever it is.
const newListing = { ...listing, region: required(string(oneOf(...REGIONS.map(([code]) => code)))) }
const cursor = text(2048)
// Of TickerRequestResponse and TickerRemoveResponse, without `validation_reason`.
const entryAnswer = ['result', 'status', 'registry_key', 'ticker', 'region', 'exchange', 'normalized_symbol', 'validation_flow_run_id', 'backfill_flow_run_id'] as const
const eventStatus = oneOf('reported', 'estimated', 'scheduled', 'unknown')
const statements = { statementType: oneOf('income_statement', 'balance_sheet', 'cash_flow'), periodType: oneOf('annual', 'quarterly'), lineItemId: text(), latestOnly: flag, limit: limit(1000) }

export const OPERATIONS = {
  'contracts.read': read('/v1/admin/contracts'),
  'resource-access': write('/v1/admin/resource-access', { permissions: ['administration.resource-access'], stream: true, body: {
    resource_type: required(choice('ai_run', 'research_job', 'research_artifact', 'research_experiment', 'experiment_artifact')),
    resource_id: required(string(identifier)), reason: required(string(prose(500))) } }),

  'operational-state.read': read('/v1/admin/operational-state', { query: { level: oneOf('general', 'operational'), emitter: text(64) } }),
  'prefect.overview': read('/v1/admin/ops/prefect/overview'),
  'ops.pipelines': read('/v1/admin/ops/pipelines'),
  'ops.configuration': read('/v1/admin/ops/configuration'),

  'access.audit': read('/v1/admin/access/audit', { query: { from: instant, to: instant, event: text(64), allowed: oneOf('none', 'writes', 'all'), denied: oneOf('administrators', 'all'),
    actor_kind: oneOf('human', 'agent', 'operator'), actor_user_id: uuid, actor_agent: text(), subject_user_id: uuid, role_key: text(64), permission: text(), cursor, limit: limit(200) } }),
  'access.roles': read('/v1/admin/access/roles'),
  'accounts.list': read('/v1/admin/accounts', { query: { status: oneOf('active', 'suspended', 'closed'), type: oneOf('personal', 'organization'), cursor, limit: limit(100) } }),
  'accounts.detail': read('/v1/admin/accounts/{account_id}', { params: { account_id: required(uuid) } }),
  'usage.monthly': read('/v1/admin/usage/monthly', { query: { to_month: month, months: integer(1, 12) } }),

  'data-control.coverage': read('/v1/admin/data-control/coverage', { browser: true, query: { search: text(), limit: limit(1000), offset: integer(0, 1000000) } }),
  'data-control.sources': read('/v1/admin/data-control/sources', { browser: true, query: { domain: text(), limit: limit(500) } }),
  'data-control.domains': read('/v1/admin/data-control/domains', { browser: true }),
  'data-control.quality': read('/v1/admin/data-control/quality'),
  'data-control.calendar': read('/v1/admin/data-control/calendar', { browser: true, query: { startDate: date, endDate: date, symbol, asOf: date, latestOnly: flag, limit: limit(500) } }),
  'data-control.disclosures': read('/v1/admin/data-control/disclosures', { browser: true, query: { symbol, asOf: date, latestOnly: flag, limit: limit(500) } }),

  'data-ops.health': read('/v1/admin/analyst/data-ops/health', { query: { domains: text(), start_date: date, end_date: date, ticker: symbol } }),
  'data-ops.inventory': read('/v1/admin/analyst/data-ops/inventory', { browser: true, query: { domains: text(), limit: limit(5000) } }),
  'data-ops.coverage': read('/v1/admin/analyst/data-ops/coverage', { browser: true, query: { domain: required(text()), entity_key: required(text()), start_date: date, end_date: date } }),
  'data-ops.coverage-gaps': read('/v1/admin/analyst/data-ops/coverage-gaps', { browser: true, query: { domain: required(text()), entity_key: required(text()) } }),
  'data-ops.duplicates': read('/v1/admin/analyst/data-ops/duplicates', { query: { domain: text(), ticker: symbol, limit: limit(500) } }),
  'data-ops.jobs.list': read('/v1/admin/analyst/data-ops/rebuild-jobs', { query: { domain: text(), status: text(), limit: limit(300) } }),
  'data-ops.jobs.detail': read('/v1/admin/analyst/data-ops/rebuild-jobs/{job_id}', { params: jobId }),
  // The backend defaults are a real run over the whole domain. The backoffice only asks
  // for a preview, over a stated scope and dates.
  'data-ops.jobs.create': write('/v1/admin/analyst/data-ops/rebuild-jobs', { answer: ['job_id', 'status'], body: {
    domain: required(choice(...REPAIRABLE_DOMAINS)),
    mode: required(choice(...REPAIR_MODES)),
    dry_run: required(onlyTrue),
    requested_scope_label: string(text(300)),
    scope: required(object({ scope_type: required(choice(...REPAIR_SCOPES)),
      ticker: string(registryTicker), region: choice(...REGIONS.map(([code]) => code)), start_date: required(string(date)), end_date: required(string(date)) }, scope => {
      const refusal = scopeRefusal(scope)
      if (refusal) throw new AdminInputError(refusal)
    })),
  } }),

  'entities.resolve': read('/v1/admin/entities/resolve', { query: { symbol: required(symbol) } }),
  'entity-layer.summary': read('/v1/admin/analyst/entity-layer/summary', { browser: true }),
  'entity-layer.dedup': read('/v1/admin/analyst/entity-layer/dedup', { browser: true, query: { limit: limit(1000) } }),
  'entity-layer.tail': read('/v1/admin/analyst/entity-layer/tail', { browser: true, query: { limit: limit(1000) } }),
  'entity-layer.source-health': read('/v1/admin/analyst/entity-layer/source-health', { browser: true, query: { sample_limit: limit(100) } }),
  'entity-layer.review': read('/v1/admin/analyst/entity-layer/review', { browser: true, query: { limit: limit(1000) } }),
  'entity-layer.entities': read('/v1/admin/analyst/entity-layer/entities', { browser: true, query: { symbol: text(), entityId: text(), lei: text(), q: text(), limit: limit(1000) } }),

  'relationship-map.source-health': read('/v1/admin/relationship-map/source-health', { browser: true }),
  'relationship-map.coverage': read('/v1/admin/analyst/relationship-map/coverage', { browser: true }),
  'relationship-map.frontier': read('/v1/admin/analyst/relationship-map/frontier', { browser: true }),

  'tickers.status': read('/v1/admin/tickers/status', { browser: true, query: { ticker: required(symbol), region, exchange } }),
  'tickers.onboarding-preview': read('/v1/admin/tickers/onboarding-preview', { browser: true, query: { q: required(text()), region_hint: region } }),
  'tickers.requests': read('/v1/admin/tickers/requests', { query: { status: repeated(oneOf('pending_validation', 'rejected', 'active', 'suspended')), review: oneOf('overdue'), region: requestRegion,
    q: text(32), cursor, limit: limit(200) } }),
  'tickers.lifecycle': read('/v1/admin/tickers/lifecycle', { query: { symbol: listedTicker, cursor, limit: limit(100) } }),
  'tickers.summary': ticker('summary'),
  'tickers.ohlc': ticker('ohlc', { period_days: integer(0, 25000) }),
  'tickers.market-metrics': ticker('market-metrics', { metric: text(), latestOnly: flag, limit: limit(1000) }),
  'tickers.financial-statements': ticker('financial-statements', statements),
  'tickers.filings': ticker('filings', { formType: text(), asOf: date, latestOnly: flag, limit: limit(500) }),
  'tickers.corporate-actions': ticker('corporate-actions', { actionType: oneOf('dividend', 'split'), asOf: date, latestOnly: flag, limit: limit(500) }),
  'tickers.earnings-events': ticker('earnings-events', { eventStatus, fiscalPeriod: text(), latestOnly: flag, limit: limit(1000) }),
  'tickers.earnings-events.latest': ticker('earnings-events/latest', { eventStatus, fiscalPeriod: text(), limit: limit(1000) }),
  'tickers.request': write('/v1/admin/tickers/request', { answer: [...entryAnswer, 'onboarding_flow_run_id'], body: { ticker: required(string(registryTicker)), ...newListing } }),
  'tickers.backfill-bulk': write('/v1/admin/tickers/backfill-bulk', { answer: ['result', 'requested_count', 'flow_run_id', 'region'], body: { tickers: required(list(registryTicker, 60)), ...newListing } }),
  'tickers.remove': write('/v1/admin/tickers/remove', { answer: [...entryAnswer, 'removal_flow_run_id'], body: { ticker: required(string(registryTicker)), ...listing,
    // Fixed: the reason stays in the registry and in the public list of tickers.
    reason: required(choice('removed_by_request')) } }),

  'models.active-pointers': read('/v1/admin/analyst/registry/active-pointers', { query: { strategy_family: text(), universe: text() }, fixed: { environment: 'production' } }),
  'models.daily-inference': read('/v1/admin/analyst/production/daily-inference', { browser: true, query: { status: text(), universe: text(), limit: limit(200), offset: integer(0, 5000) },
    fixed: { environment: 'production' } }),

  'market.index': read('/v1/tickers/index', { browser: true, permissions: [] }),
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
  'market.earnings-events': market('earnings-events', { eventStatus, fiscalPeriod: text(), latestOnly: flag, limit: limit(1000), page }),
  'market.earnings-events.latest': market('earnings-events/latest', { eventStatus, fiscalPeriod: text(), limit: limit(1000), page }),
  'market.financial-statements': market('financial-statements', { ...statements, page, currency }),
  'market.market-metrics': market('market-metrics', { metric: text(), latestOnly: flag, limit: limit(1000), page, currency }),
} satisfies Record<string, Operation>

// The admission check of every request. It has no operation id, so no browser route
// reaches it.
export const ADMISSION: Operation = read('/v1/admin/me', { permissions: [] })

type Table = typeof OPERATIONS
export type OperationId = keyof Table
export type ReadOperationId = { [K in OperationId]: Table[K]['access'] extends 'read' ? K : never }[OperationId]
export type BrowserReadId = { [K in ReadOperationId]: Table[K]['browser'] extends true ? K : never }[ReadOperationId]
export type WriteOperationId = Exclude<OperationId, ReadOperationId>

type Value = string | number | boolean
type ValueOf<P extends Param> = P extends { repeated: true } ? readonly string[] : Value
type RequiredKeys<Q extends Params> = { [K in keyof Q]: Q[K] extends Param<true> ? K : never }[keyof Q]
type QueryOf<Q extends Params> = { [K in RequiredKeys<Q>]: ValueOf<Q[K]> } & { [K in Exclude<keyof Q, RequiredKeys<Q>>]?: ValueOf<Q[K]> | null }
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
