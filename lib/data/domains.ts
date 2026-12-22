import { absent, code, count, flag, instant, isCode, list, MalformedAnswer, nullable, row, text, UnavailableAnswer, type Reader } from '../answers/shape'
import { COVERAGE_DOMAINS, type CoverageDomain } from '../answers/data-control-coverage'
import { DOMAIN_NAMES } from '../ops/names'
import type { RowRecord } from '../payload'

// GET /v1/admin/data-control/domains. The rows have no schema in the contract. Their counts,
// freshness and the text of a failed build are left out: none of them proves anything here.

export type Newest = { kind: 'date'; date: string } | { kind: 'none' } | { kind: 'not_recorded' } | { kind: 'not_verified' }
export type LastBuild = { kind: 'build'; status: string; endedAt: string | null } | { kind: 'none' } | { kind: 'not_known' }
// `domain` is null for one that the backoffice does not know: it has no coverage to show.
export type DomainRow = { key: string; name: string; domain: CoverageDomain | null; newest: Newest; build: LastBuild }

// Some of these columns have a time and no zone. Of those only the day is certain.
const moment: Reader<string> = value => {
  const written = text(value)
  if (!/^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(written)) throw new MalformedAnswer('Not a date.')
  try { return instant(written) } catch { return written.slice(0, 10) }
}

/** One row for each domain that was served, and one for each that should have been. No rows at all: none. */
export function parseDomains(payload: unknown): DomainRow[] {
  const answer = row(payload)
  if (!flag(answer.available)) throw new UnavailableAnswer('The domains could not be read.')
  const rows = list(readRow)(answer.rows)
  if (rows.length === 0) return []
  const absentOnes = COVERAGE_DOMAINS.filter(domain => !rows.some(({ key }) => key === domain))
  return [...rows, ...absentOnes.map((domain): DomainRow => ({ key: domain, name: DOMAIN_NAMES[domain], domain, newest: { kind: 'not_verified' }, build: { kind: 'not_known' } }))]
}

const readRow: Reader<DomainRow> = value => {
  const item = row(value), key = code(item.domain), domain = COVERAGE_DOMAINS.find(name => name === key) ?? null
  return { key, name: domain ? DOMAIN_NAMES[domain] : key, domain, newest: readNewest(item), build: readBuild(item) }
}

function readNewest(item: RowRecord): Newest {
  if (!flag(item.available)) return { kind: 'not_verified' }
  if (code(item.state) === 'no_observations') return { kind: 'none' }
  const date = nullable(moment)(item.latestObservationKnownAt)
  return date ? { kind: 'date', date } : { kind: 'not_recorded' }
}

function readBuild(item: RowRecord): LastBuild {
  // Null when the domain itself was not read.
  if (!absent(flag)(item.buildTelemetryAvailable)) return { kind: 'not_known' }
  const build = nullable(row)(item.latestBuild)
  return build ? { kind: 'build', status: code(build.status), endedAt: nullable(moment)(build.endedAt) } : { kind: 'none' }
}

// GET /v1/admin/analyst/data-ops/duplicates, for prices. `sample_rows` and every reason are
// raw values of the database and stay here.

export const DUPLICATES_QUERY = { domain: 'market', limit: 50 }
// `not_verified`: a part of it was not read, whatever it found.
export type Duplicates = { state: 'not_verified' } | { state: 'read'; total: number; groups: { key: string | null; rows: number }[] }

export function parseDuplicates(payload: unknown): Duplicates {
  const answer = row(payload)
  if (code(answer.status) !== 'ok') return { state: 'not_verified' }
  return { state: 'read', total: count(row(answer.summary).duplicate_groups), groups: list(value => {
    const group = row(value), parts = Object.values(row(group.key))
    return { key: parts.length > 0 && parts.every(isCode) ? parts.join(', ') : null, rows: count(group.duplicate_count) }
  })(answer.groups) }
}
