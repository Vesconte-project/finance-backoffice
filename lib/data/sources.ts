import { code, count, day, flag, instant, list, MalformedAnswer, nullable, oneOf, optional, row, text, type Reader } from '../answers/shape'
import { exchangeName } from '../ops/names'
import type { StatusView } from '../ui/status'

// GET /v1/admin/data-control/sources. It answers 200 also when a part of it was not read: `parts`
// says which. The names and the sentences are the ones of the register, never of this app.

// Undefined: the backend does not send it yet. Null: not known.
export type Newest = {
  status: string; date: string | null; checkedAt: string | null; oldestCheckedAt?: string | null; lines: number | null; late: number | null
  // Not late, with some of the data missing. `partialDate`: the oldest day among their last good figures, null when one of them has none.
  partial?: number | null; partialDate?: string | null
}
export type Right = { status: string; display: string | null; storage: string | null; models: string | null; evidence: string | null; checkedOn: string | null }
export type DataSource = { id: string; name: string; url: string | null; cost: string; lastResort: boolean; endedOn: string | null; right: Right }
export type DataKind = {
  id: string
  // `series`: a group of economic series of one source. Nobody writes for it since when, or what it feeds.
  origin: 'register' | 'series'
  name: string; markets: string[]; fields: string; standing: string
  // Ids, in the order they are used.
  sources: string[]
  how: string | null
  // Null in the register: from the start.
  since: string | null
  next: { from: string; sources: string[] } | null
  // Null only when the data is missing.
  newest: Newest | null
  // Null in the register: nothing.
  feedsSite: string | null; feedsModels: string | null
  candidates: { source: string; missing: string }[]
  noneKnown: string | null
}

export type PartKey = 'rights' | 'freshness' | 'series'
// `empty`: the read worked and nobody has written a row.
export type PartState = 'read' | 'empty' | 'unavailable'
export type SourceRegister = {
  generatedAt: string
  parts: Record<PartKey, PartState>
  // Null when nothing else can be said: the register was not read, or has no row.
  register: {
    rows: DataKind[]; sources: DataSource[]
    // Ids of the lines that could not be read. They are not in `rows`.
    unreadLines: string[]
    // `attention`: with a line that is late, partial or never recorded. Undefined and null as in Newest.
    summary: { free: number; lastResort: number; missing: number; attention?: number | null } | null
  } | null
  // Why there is no `register`.
  registerState: PartState
}

const PARTS: readonly PartKey[] = ['rights', 'freshness', 'series']

const readNewest: Reader<Newest> = value => {
  const item = row(value)
  return {
    status: code(item.status), date: nullable(day)(item.date), checkedAt: nullable(instant)(item.checked_at), oldestCheckedAt: optional(nullable(instant))(item.oldest_checked_at),
    lines: nullable(count)(item.lines), late: nullable(count)(item.late), partial: optional(nullable(count))(item.partial), partialDate: optional(nullable(day))(item.partial_date),
  }
}

const readRight: Reader<Right> = value => {
  const item = row(value)
  return { status: code(item.status), display: nullable(code)(item.display), storage: nullable(code)(item.storage), models: nullable(code)(item.models), evidence: nullable(text)(item.evidence), checkedOn: nullable(day)(item.checked_on) }
}

const readSource: Reader<DataSource> = value => {
  const item = row(value), url = text(item.url)
  return { id: text(item.id), name: text(item.name), url: URL.canParse(url) && new URL(url).protocol === 'https:' ? url : null, cost: text(item.cost), lastResort: flag(item.last_resort), endedOn: nullable(day)(item.ended_on), right: readRight(item.right) }
}

const readKind: Reader<DataKind> = value => {
  const item = row(value), ids = list(text), words = nullable(text)
  return {
    id: text(item.id), origin: oneOf('register', 'series')(item.origin), name: text(item.name), markets: ids(item.markets), fields: text(item.fields), standing: code(item.standing),
    sources: ids(item.sources), how: words(item.how), since: nullable(day)(item.since), newest: nullable(readNewest)(item.newest),
    next: nullable(value => { const next = row(value); return { from: day(next.from), sources: ids(next.sources) } })(item.next),
    feedsSite: words(item.feeds_site), feedsModels: words(item.feeds_models), noneKnown: words(item.none_known),
    candidates: list(value => { const candidate = row(value); return { source: text(candidate.source), missing: text(candidate.missing) } })(item.candidates),
  }
}

export function parseSources(payload: unknown): SourceRegister {
  const answer = row(payload), sections = list(row)(answer.sections)
  const stateOf = (key: string): PartState => {
    const section = sections.find(item => item.key === key)
    if (!section) throw new MalformedAnswer(`The answer has no part ${key}.`)
    const status = text(section.status)
    return section.error_code === 'empty' ? 'empty' : status === 'ok' ? 'read' : 'unavailable'
  }
  const registerState = stateOf('register')
  return {
    generatedAt: instant(answer.generated_at),
    parts: Object.fromEntries(PARTS.map(key => [key, stateOf(key)])) as Record<PartKey, PartState>,
    registerState,
    register: registerState !== 'read' ? null : {
      rows: list(readKind)(answer.rows), sources: list(readSource)(answer.sources), unreadLines: optional(list(text))(answer.unread_lines) ?? [],
      summary: nullable(value => { const summary = row(value); return { free: count(summary.free), lastResort: count(summary.last_resort), missing: count(summary.missing), attention: optional(nullable(count))(summary.attention) } })(answer.summary),
    },
  }
}

const STANDINGS = new Map<string, StatusView>([
  ['free', { status: 'normal', label: 'Free' }], ['last_resort', { status: 'partial', label: 'Last resort' }], ['missing', { status: 'missing' }],
])
export const standingView = (standing: string): StatusView => STANDINGS.get(standing) ?? { status: 'unknown' }

const TERMS = new Map([['public', 'Allowed'], ['internal', 'Internal only'], ['allowed', 'Allowed'], ['no_licence', 'No licence'], ['forbidden', 'Forbidden']])
/** One use of the figures of a source. Null: a word that is not known here. "Not checked" is not a permission. */
export function termName(right: Right, use: 'display' | 'storage' | 'models'): { text: string; missing: boolean } | null {
  if (right.status === 'unavailable') return { text: 'Not read', missing: true }
  if (right.status === 'not_written') return { text: 'Not checked', missing: true }
  const term = right.status === 'ok' ? right[use] : null
  if (term === 'not_checked') return { text: 'Not checked', missing: true }
  const known = term === null ? undefined : TERMS.get(term)
  return known === undefined ? null : { text: known, missing: false }
}

const marketName = (market: string): string | null => {
  if (market === 'US') return 'United States'
  const name = exchangeName({ mic: market, exchange: null })
  return name && !name.code ? name.text : null
}
/** Null: every market without a line of its own. An exchange without a name here is counted, never shown as its code. */
export function marketsText({ markets }: Pick<DataKind, 'markets'>): string | null {
  if (markets.includes('*')) return null
  const names = [...new Set(markets.flatMap(market => marketName(market) ?? []))], others = markets.filter(market => marketName(market) === null).length
  const rest = others === 0 ? null : names.length === 0 ? `${others} ${others === 1 ? 'exchange' : 'exchanges'}` : `${others} more ${others === 1 ? 'exchange' : 'exchanges'}`
  return [names.join(', '), rest].filter(Boolean).join(' and ')
}

/** Beside the name in the list: what tells the line apart from the others with the same name. */
export function kindDetail(kind: DataKind, kinds: readonly DataKind[]): string | null {
  if (kind.origin === 'series') return kind.fields
  return marketsText(kind) ?? (kinds.some(other => other !== kind && other.origin === 'register' && other.name === kind.name) ? 'Other markets' : null)
}

/** Null: not known. */
export const ofLines = (some: number | null, lines: number | null): string | null => lines === null || some === null ? null : `${some === 0 ? 'None' : some} of ${lines}`

const minuteOf = (instant: string | null) => instant === null ? null : Math.floor(Date.parse(instant) / 60_000)
/** Undefined: nothing to add to the last check, which the page writes to the minute. */
export const oldestCheck = ({ checkedAt, oldestCheckedAt }: Newest): string | null | undefined =>
  oldestCheckedAt === undefined || minuteOf(oldestCheckedAt) === minuteOf(checkedAt) ? undefined : oldestCheckedAt

/** After the counts of the top line. A count that is not known is not zero. */
export function attentionText(attention: number | null | undefined): string {
  if (attention === undefined) return ''
  if (attention === null) return ' How many need attention is not known.'
  return attention === 0 ? ' None needs attention.' : ` ${attention} ${attention === 1 ? 'needs' : 'need'} attention.`
}
