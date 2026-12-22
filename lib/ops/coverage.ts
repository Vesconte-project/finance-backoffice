import { COVERAGE_DOMAINS, type Coverage, type CoverageDomain, type CoverageRow, type DomainCoverage } from '../answers/data-control-coverage'

// What the coverage of the tracked tickers proves, for Home, Universe and Data. It speaks
// of records that exist, not of how recent they are. Null always means not known.

export type CoverageCell = { kind: 'date'; show: string } | { kind: 'missing'; show: 'Missing' } | { kind: 'none'; show: 'None' } | { kind: 'not_recorded'; show: 'Not recorded' } | { kind: 'unknown'; show: 'Not verified' }

// From the state only: the count is 0 also when the domain was not read.
export function coverageCell({ state, latestKnownAt }: Pick<DomainCoverage, 'state' | 'latestKnownAt'>): CoverageCell {
  if (state === 'missing') return { kind: 'missing', show: 'Missing' }
  if (state === 'not_observed') return { kind: 'none', show: 'None' }
  if (!['healthy', 'candidate_only'].includes(state)) return { kind: 'unknown', show: 'Not verified' }
  return latestKnownAt ? { kind: 'date', show: latestKnownAt } : { kind: 'not_recorded', show: 'Not recorded' }
}

const isRead = (domain: DomainCoverage) => coverageCell(domain).kind !== 'unknown'

// Every tracked ticker is in the answer. Without it no count is made. `total` is what a
// search found, so it does not say how many are tracked.
export const isWhole = ({ rows, total, summary }: Coverage): boolean => rows.length === total && total === summary.trackedTickers

// "409 of 412", over the whole list.
export function domainCount(coverage: Coverage, domain: CoverageDomain): { covered: number; missing: number; total: number } | null {
  const cells = coverage.rows.map(({ domains }) => domains[domain])
  if (!isWhole(coverage) || coverage.unavailableDomains.includes(domain) || !cells.every(isRead)) return null
  return { covered: cells.filter(({ state }) => ['healthy', 'candidate_only'].includes(state)).length, missing: cells.filter(({ state }) => state === 'missing').length, total: coverage.total }
}

// The required domains that a ticker has no record of. Null when one was not read, or when
// it does not say whether it is required.
export function missingRequired({ domains }: CoverageRow): CoverageDomain[] | null {
  const needed = COVERAGE_DOMAINS.filter(key => domains[key].coverageClass !== 'observational')
  if (!needed.every(key => isRead(domains[key]) && domains[key].coverageClass === 'required')) return null
  return needed.filter(key => domains[key].state === 'missing')
}

// The backend's own count of this is 0 when a domain was not read.
export function tickersWithGaps(coverage: Coverage): number | null {
  const gaps = coverage.rows.map(missingRequired)
  return isWhole(coverage) && !gaps.includes(null) ? gaps.filter(missing => missing?.length).length : null
}
