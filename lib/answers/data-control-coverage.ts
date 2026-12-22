import { absent, code, count, flag, list, row, text, UnavailableAnswer, type Reader } from './shape'

// GET /v1/admin/data-control/coverage. `rows` has no schema in the contract.

export const COVERAGE_DOMAINS = ['financialStatements', 'marketMetrics', 'earningsEvents', 'corporateActions', 'filings'] as const
export type CoverageDomain = typeof COVERAGE_DOMAINS[number]

export type DomainCoverage = {
  // healthy, candidate_only, missing, not_observed or unavailable. Any other is not verified.
  state: string
  coverageClass: string
  // Null when the domain could not be read: the backend sends 0 then.
  recordCount: number | null
  // A day or an instant, as the backend has it.
  latestKnownAt: string | null; latestIngestedAt: string | null
  sources: string[]
}
export type CoverageRow = { symbol: string; readinessState: string | null; coreStatus: string; domains: Record<CoverageDomain, DomainCoverage> }

export type Coverage = {
  total: number
  summary: { trackedTickers: number; coreHealthy: number; coreMissing: number; coreUnavailable: number }
  // These were not read, for any ticker.
  unavailableDomains: string[]
  // Fewer than `total` when the list was cut.
  rows: CoverageRow[]
}

const READ_STATES = ['healthy', 'candidate_only', 'missing', 'not_observed']

export function parseCoverage(payload: unknown): Coverage {
  const answer = row(payload)
  if (!flag(answer.available)) throw new UnavailableAnswer('The coverage could not be read.')
  const summary = row(answer.summary)
  return {
    total: count(answer.total),
    summary: { trackedTickers: count(summary.trackedTickers), coreHealthy: count(summary.coreHealthy), coreMissing: count(summary.coreMissing), coreUnavailable: count(summary.coreUnavailable) },
    unavailableDomains: list(code)(summary.unavailableDomains),
    rows: list(readRow)(answer.rows),
  }
}

const readRow: Reader<CoverageRow> = value => {
  const item = row(value), domains = row(item.domains)
  return { symbol: text(item.symbol), readinessState: absent(code)(item.readinessState), coreStatus: code(item.coreStatus),
    domains: Object.fromEntries(COVERAGE_DOMAINS.map(key => [key, readDomain(domains[key])])) as Record<CoverageDomain, DomainCoverage> }
}

const readDomain: Reader<DomainCoverage> = value => {
  const domain = row(value), state = code(domain.state)
  return { state, coverageClass: code(domain.coverageClass), recordCount: READ_STATES.includes(state) ? count(domain.recordCount) : null,
    latestKnownAt: absent(moment)(domain.latestKnownAt), latestIngestedAt: absent(moment)(domain.latestIngestedAt), sources: list(text)(domain.sources) }
}

// Some of these columns have a time and no zone, so only the start is checked. What does
// not begin with a day is not a date.
const moment: Reader<string | null> = value => /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(text(value)) ? value as string : null
