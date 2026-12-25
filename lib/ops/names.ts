import type { CoverageDomain } from '../answers/data-control-coverage'
import type { Reason } from '../answers/tickers-requests'

// The words of the backoffice for the codes of the backend. A code that is not here is
// never translated to the nearest one.

// `code`: it is the served value, to show in Mono.
export type Name = { text: string; code: boolean }
const named = (names: ReadonlyMap<string, string>, value: string): Name => ({ text: names.get(value) ?? value, code: !names.has(value) })

// The regions a request or a repair can ask for.
export const REGIONS = [['us', 'US'], ['eu', 'Europe'], ['apac', 'Asia-Pacific']] as const
const REGION_NAMES = new Map<string, string>(REGIONS)
// Null: not recorded, here and in `exchangeName`.
export const regionName = (region: string | null): Name | null => region ? named(REGION_NAMES, region) : null

export const DOMAIN_NAMES: Record<CoverageDomain, string> = { financialStatements: 'Statements', marketMetrics: 'Metrics', earningsEvents: 'Earnings', corporateActions: 'Corporate actions', filings: 'Filings' }
const JOB_DOMAINS = new Map([['market', 'Prices'], ['fundamentals', 'Statements'], ['earnings', 'Earnings'], ['macro', 'Macro'], ['release-calendar', 'Release calendar']])
export const jobDomainName = (domain: string): Name => named(JOB_DOMAINS, domain)

// By MIC. An exchange is never taken from the suffix of a symbol.
const EXCHANGES = new Map([
  ['XNYS', 'NYSE'], ['XASE', 'NYSE American'], ['ARCX', 'NYSE Arca'], ['BATS', 'Cboe BZX'], ['XNAS', 'Nasdaq'], ['XNGS', 'Nasdaq'], ['XNMS', 'Nasdaq'], ['XNCM', 'Nasdaq'],
  ['XPAR', 'Paris'], ['XAMS', 'Amsterdam'], ['XLIS', 'Lisbon'], ['XLON', 'London'], ['XETR', 'Xetra'], ['XCSE', 'Copenhagen'], ['XMIL', 'Milan'], ['XSWX', 'SIX Swiss'],
  ['XASX', 'Australia'], ['XHKG', 'Hong Kong'], ['XTKS', 'Tokyo'], ['XSHG', 'Shanghai'], ['XSHE', 'Shenzhen'], ['XNSE', 'NSE India'], ['XBOM', 'BSE India'],
  ['XKRX', 'Korea'], ['XKOS', 'Kosdaq'], ['XTAI', 'Taiwan'], ['ROCO', 'Taipei Exchange'], ['XTAE', 'Tel Aviv'], ['BVMF', 'São Paulo'], ['XTSE', 'Toronto'],
])
export function exchangeName({ mic, exchange }: { mic: string | null; exchange: string | null }): Name | null {
  if (mic) return named(EXCHANGES, mic)
  return exchange ? { text: exchange, code: true } : null
}

const REGISTRY = new Map([['active', 'Active'], ['pending_validation', 'Pending validation'], ['rejected', 'Rejected'], ['suspended', 'Suspended'], ['removed', 'Removed'], ['inactive', 'Inactive'], ['legacy_unregistered', 'Not registered']])
// `lifecycle_state` or `status`. Null: not known, here and below.
export const registryName = (state: string | null): string | null => REGISTRY.get(state ?? '') ?? null

const NEEDS = new Map([['required', 'Required'], ['observational', 'Optional']])
export const needName = (coverageClass: string): string | null => NEEDS.get(coverageClass) ?? null

export const readinessName = (state: string | null): string | null => state && state !== 'unknown' ? state[0].toUpperCase() + state.slice(1) : null

const SUSPENSIONS = new Map([['provider_unavailable', 'Provider unavailable'], ['identity_migration_pending', 'Identity migration pending'], ['invalid_source_data', 'Invalid source data']])
const NOT_CODES = { not_recorded: 'Not recorded', not_recognised: 'Not recognised' }
export const suspensionReason = (reason: Reason): string => reason.state === 'known' ? SUSPENSIONS.get(reason.code) ?? NOT_CODES.not_recognised : NOT_CODES[reason.state]
// The code of a validation has no translation.
export const validationReason = (reason: Reason): Name => reason.state === 'known' ? { text: reason.code, code: true } : { text: NOT_CODES[reason.state], code: false }

const SITE = 'https://www.vesconte.com'
// The address the public page would have. It does not say that the page exists.
export const siteTickerUrl = (symbol: string): string => `${SITE}/stocks/${encodeURIComponent(symbol)}`
