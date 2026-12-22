import { absent, code, count, flag, isCode, list, MalformedAnswer, nullable, row, text, UnavailableAnswer, type Reader } from '../answers/shape'
import type { RowRecord } from '../payload'

// GET /v1/admin/analyst/entity-layer/*. The contract gives these answers no schema. `metadata`,
// `evidence`, `sampleGaps` and the market value are left out: the route does not say its currency.

// No batch was published, so there is nothing to read yet.
export type Published<T> = { published: false } | ({ published: true; batchId: string | null } & T)

const NOT_PUBLISHED = ['entity_tables_absent', 'pointer_missing']

const published = <T>(read: (answer: RowRecord) => T) => (payload: unknown): Published<T> => {
  const answer = row(payload)
  if (flag(answer.availability)) return { published: true, batchId: batchOf(answer), ...read(answer) }
  if (typeof answer.reason === 'string' && NOT_PUBLISHED.includes(answer.reason)) return { published: false }
  throw new UnavailableAnswer('The entities could not be read.')
}
const batchOf = (answer: RowRecord) => { const batch = absent(text)(answer.batchId); return isCode(batch) ? batch : null }

const symbolOf: Reader<string> = value => {
  if (!/^[A-Z0-9^][A-Z0-9.\-^=_ ]{0,31}$/.test(text(value))) throw new MalformedAnswer('Not a symbol.')
  return value as string
}

export type TailRow = { symbol: string; importance: string; reason: string }
export type Tail = {
  // Companies with two or more unmatched listings. Null: the answer does not have it.
  unresolved: number | null
  // The listings of those companies.
  rows: TailRow[]
  // Every one of them is in `rows`.
  whole: boolean
}

export const parseTail = published((answer): Tail => {
  const summary = row(answer.summary), segments = absent(row)(summary.segments)
  const unresolved = absent(count)(summary.unresolvedMultiListingEntitiesCount)
  // The backend leaves out a segment that has none.
  const listings = segments && absent(count)(segments.multi_listing)
  const rows = list(readTailRow)(answer.rows).filter(({ segment }) => segment === 'multi_listing').map(({ symbol, importance, reason }) => ({ symbol, importance, reason }))
  // The two say the same thing, so one of them at zero alone cannot be read.
  if (unresolved !== null && segments && (unresolved === 0) !== !listings) throw new MalformedAnswer('The counts contradict each other.')
  if (rows.length === 0 && unresolved === null) throw new MalformedAnswer('Nothing says that there are none.')
  return { unresolved, rows, whole: segments !== null && rows.length === (listings ?? 0) }
})

const readTailRow = (value: unknown) => {
  const item = row(value)
  return { symbol: symbolOf(item.symbol), importance: code(item.importanceBucket), reason: code(item.reason), segment: code(item.segment) }
}

export type Listing = { symbol: string; exchange: string | null; country: string | null; method: string | null; confidence: number | null; status: string | null }
// Without an id, `listings` are not known to be of one company.
export type Entity = { id: string | null; lei: string | null; name: string | null; country: string | null; listings: Listing[] }
export type Entities = { total: number; rows: Entity[] }

const amount: Reader<number> = value => { if (typeof value !== 'number' || !Number.isFinite(value)) throw new MalformedAnswer('Not a number.'); return value }
const orBlank: Reader<string | null> = value => value === '' ? null : absent(text)(value)

export const parseEntities = published((answer): Entities => ({ total: count(answer.count), rows: list((value): Entity => {
  const item = row(value)
  return { id: orBlank(item.entityId), lei: absent(text)(item.lei), name: absent(text)(item.legalName), country: absent(text)(item.homeCountry), listings: list(readListing)(item.listings) }
})(answer.rows) }))

const readListing: Reader<Listing> = value => {
  const item = row(value)
  return { symbol: symbolOf(item.symbol), exchange: absent(text)(item.exchange), country: absent(text)(item.country), method: absent(code)(item.attachMethod), confidence: absent(amount)(item.confidence), status: absent(code)(item.resolutionStatus) }
}

export type ReviewRow = { symbol: string; name: string | null; lei: string | null; reason: string | null; confidence: number | null; state: string | null }
export type Reviews = { total: number; rows: ReviewRow[] }

export const parseReviews = published((answer): Reviews => {
  if (!flag(answer.queueAvailable)) throw new UnavailableAnswer('The review queue could not be read.')
  return { total: count(answer.count), rows: list((value): ReviewRow => {
    const item = row(value)
    return { symbol: symbolOf(item.symbol), name: absent(text)(item.candidateLegalName), lei: absent(text)(item.candidateLei), reason: absent(text)(item.reason), confidence: nullable(amount)(item.confidence ?? null), state: absent(code)(item.reviewState) }
  })(answer.rows) }
})

// Null: not known.
export type SourceRow = { source: string; read: boolean; expected: number | null; found: number | null; notFound: number | null; errors: number | null; gaps: number | null }
// The sources are read also when no batch is published.
export function parseEntitySources(payload: unknown): { batchId: string | null; rows: SourceRow[] } {
  const answer = row(payload)
  return { batchId: batchOf(answer), rows: list((value): SourceRow => {
    const item = row(value), read = flag(item.available), counts = row(item.counts)
    const counted = (value: unknown) => read ? absent(count)(value) : null
    return { source: code(item.source), read, expected: counted(item.expectedCount), found: counted(counts.cachedSuccess), notFound: counted(counts.cachedNotFound), errors: counted(counts.cachedError), gaps: counted(counts.cacheGaps) }
  })(answer.sources) }
}

// One company of the main list, or one listing whose company is not known.
export type EntityRow = { key: string; entity: Entity | null; symbols: string[]; tail: TailRow[] }

/** The listings by company, in the order they were served. A company is never guessed from a name or a LEI. */
export function groupTail(rows: readonly TailRow[], entities: readonly Entity[]): EntityRow[] {
  const owner = new Map(entities.flatMap(entity => entity.id === null ? [] : entity.listings.map(({ symbol }) => [symbol, entity] as const)))
  const groups = new Map<string, EntityRow>()
  for (const item of rows) {
    const entity = owner.get(item.symbol) ?? null, key = entity ? entity.id! : `symbol:${item.symbol}`
    const group = groups.get(key) ?? { key, entity, symbols: [], tail: [] }
    group.symbols.push(item.symbol)
    group.tail.push(item)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/** Every company of the count has its listings together. */
export const isGrouped = (groups: readonly EntityRow[], unresolved: number | null): boolean =>
  groups.every(({ entity }) => entity !== null) && (unresolved === null || groups.length === unresolved)

/** What a search found. */
export const foundRows = (entities: readonly Entity[]): EntityRow[] =>
  entities.map((entity, index) => ({ key: entity.id ?? `unnamed:${index}`, entity, symbols: entity.listings.map(({ symbol }) => symbol), tail: [] }))

/** From the listings: the backend calls a company resolved as soon as one of them is. */
export function resolvedText(listings: readonly Listing[]): string | null {
  const known = listings.filter(({ status }) => status !== null && LISTING_STATES.has(status))
  if (listings.length === 0 || known.length < listings.length) return null
  const resolved = listings.filter(({ status }) => status === 'resolved').length
  return resolved === listings.length ? 'Resolved' : resolved === 0 ? 'Unresolved' : `${resolved} of ${listings.length} listings resolved`
}

const LISTING_STATES = new Map([
  ['resolved', 'Resolved'], ['provisional', 'Provisional'], ['unresolved', 'Unresolved'], ['needs_manual_review', 'Needs a manual review'], ['manual_review', 'In manual review'],
  ['conflict', 'Conflict'], ['ambiguous', 'Ambiguous'], ['rejected', 'Rejected'], ['superseded', 'Superseded'],
])
/** Of a listing or of a review. Undefined: a state that is not in the list. */
export const stateName = (state: string): string | undefined => LISTING_STATES.get(state)

const REASONS = new Map([['needs_manual_review', 'Needs a manual review'], ['provisional_only', 'Provisional match only'], ['no_anchor', 'No identifier found'], ['requires_provider_or_curated', 'Needs a provider or curated match']])
export const reasonName = (reason: string): string => REASONS.get(reason) ?? 'Not verified'
export function groupReason(rows: readonly TailRow[]): string {
  const reasons = new Set(rows.map(({ reason }) => reason))
  return reasons.size === 1 ? reasonName([...reasons][0]) : 'Several reasons'
}

const SIZES = [['mega', 'Mega'], ['large', 'Large'], ['mid', 'Mid'], ['small', 'Small']] as const
/** The largest of the group. Null: not known. */
export const largestName = (rows: readonly TailRow[]): string | null => SIZES.find(([size]) => rows.some(({ importance }) => importance === size))?.[1] ?? null

const SOURCES = new Map([['openfigiMapping', 'OpenFIGI mapping'], ['listingIsin', 'Listing ISIN'], ['gleifEntity', 'GLEIF entity'], ['gleifIsinLei', 'GLEIF ISIN to LEI'], ['gleifLeiIsin', 'GLEIF LEI to ISIN']])
export const sourceName = (source: string): string => SOURCES.get(source) ?? source
