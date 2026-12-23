import { parseCoverage, type CoverageRow } from '../answers/data-control-coverage'
import { absent, code, count, flag, instant, list, MalformedAnswer, nullable, row, text, UnavailableAnswer, type Reader } from '../answers/shape'
import { asRecord } from '../payload'

// The answers about one ticker. A value the page does not use is not read, above all the free
// texts of the providers and of the registry.

const malformed = (): never => { throw new MalformedAnswer('The answer does not have the expected format.') }

/** A day, or a time that may have no zone. What does not begin with a day is not a date. */
const moment: Reader<string> = value => {
  const given = text(value)
  return /^\d{4}-\d{2}-\d{2}(?:[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(given) ? given : malformed()
}
const day: Reader<string> = value => moment(value).slice(0, 10)
const number: Reader<number> = value => typeof value === 'number' && Number.isFinite(value) ? value : malformed()
// The registry and the providers store an empty text where they know nothing.
const known = <T>(read: Reader<T>): Reader<T | null> => value => value === '' ? null : absent(read)(value)

// GET /v1/admin/tickers/{ticker}/summary

export type Listing = { registryKey: string | null; region: string | null; exchange: string | null; mic: string | null; currency: string | null }
export type SiblingListing = { symbol: string; exchange: string | null; mic: string | null; country: string | null }
export type TickerSummary = {
  lifecycle: string | null; suspensionReason: string | null; suspendedAt: string | null; reviewBy: string | null
  // The first and the last day with a stored price.
  firstPrice: string | null; lastPrice: string | null
  // Null: the ticker has no registry entry.
  asset: Listing | null
  // Null: the listings were not read.
  listings: SiblingListing[] | null
}

export function parseTickerSummary(payload: unknown): TickerSummary {
  const answer = row(payload), listings = absent(row)(answer.listings), prices = row(answer.coverage)
  return {
    lifecycle: known(code)(answer.lifecycle_state), suspensionReason: known(code)(answer.suspension_reason), suspendedAt: known(moment)(answer.suspended_at), reviewBy: known(moment)(answer.review_by),
    firstPrice: known(day)(prices.firstPriceDate), lastPrice: known(day)(prices.lastPriceDate),
    asset: absent((value: unknown) => {
      const asset = row(value)
      return { registryKey: known(text)(asset.registryKey), region: known(code)(asset.region), exchange: known(text)(asset.exchange), mic: known(text)(asset.exchangeMic), currency: known(text)(asset.currency) }
    })(answer.asset),
    listings: listings && flag(listings.available) ? list(value => {
      const item = row(value)
      return { symbol: text(item.symbol), exchange: known(text)(item.exchange), mic: known(text)(item.exchangeMic), country: known(text)(item.country) }
    })(listings.items) : null,
  }
}

// GET /v1/admin/data-control/coverage, searched by symbol. The search finds other symbols too.

/** `whole`: every match was read, so a symbol that is not there is not tracked. */
export type TrackedReading = { row: CoverageRow | null; whole: boolean }
export const parseTracked = (symbol: string) => (payload: unknown): TrackedReading => {
  const { rows, total } = parseCoverage(payload)
  return { row: rows.find(found => found.symbol === symbol) ?? null, whole: rows.length >= total }
}

// GET /v1/admin/entities/resolve

export type TickerEntity = { id: string | null; legalName: string | null; country: string | null; lei: string | null; method: string | null; confidence: number | null }
/** Null: the ticker has no entity. */
export function parseTickerEntity(payload: unknown): TickerEntity | null {
  const answer = row(payload)
  if (!flag(answer.available)) throw new UnavailableAnswer('The entities could not be read.')
  if (!flag(answer.resolved)) return null
  const entity = row(answer.entity), provenance = absent(row)(answer.provenance)
  return { id: known(text)(entity.entityId), legalName: known(text)(entity.legalName), country: known(text)(entity.homeCountry), lei: known(text)(entity.lei),
    method: known(code)(provenance?.attachMethod), confidence: absent(number)(provenance?.resolutionConfidence) }
}

// GET /v1/admin/tickers/{ticker}/ohlc

export type Close = { date: string; close: number | null }
export const parseCloses = (payload: unknown): Close[] =>
  list(value => ({ date: day(row(value).date), close: nullable(number)(row(value).close) }))(payload).sort((a, b) => a.date.localeCompare(b.date))

// GET /v1/admin/analyst/data-ops/coverage

/** `end`: the last session the exchange has published, when the days go past it. Nobody knows the ones after it. */
export type Sessions = { calendar: string; days: { date: string; status: string }[]; end?: string | null }
// The only reason that is read. Any other one is text, and does not go on.
const CALENDAR_END = /^The published calendar of this exchange ends on (\d{4}-\d{2}-\d{2})\.$/
export function parseSessions(payload: unknown): Sessions {
  const answer = row(payload)
  const days = list(value => {
    const { date, status, reason } = row(value)
    return { date: day(date), status: code(status), end: status === 'unknown' && typeof reason === 'string' ? CALENDAR_END.exec(reason)?.[1] ?? null : null }
  })(answer.days)
  return { calendar: code(answer.expected_calendar), days: days.map(({ date, status }) => ({ date, status })), end: days.find(({ end }) => end !== null)?.end ?? null }
}

// GET /v1/admin/tickers/lifecycle

export type LifecycleEvent = { key: string; at: string; outcome: string; reason: string | null; reviewBy: string | null; failure: string | null; origin: string }
export type Lifecycle = { events: LifecycleEvent[]; running: { key: string; at: string; action: string }[]; runningCut: boolean; next: string | null }
export function parseLifecycle(payload: unknown): Lifecycle {
  const page = row(payload)
  return {
    events: list(value => {
      const item = row(value), at = instant(item.recorded_at), outcome = code(item.outcome)
      return { key: `${text(item.registry_key)} ${at} ${outcome}`, at, outcome, reason: nullable(code)(item.reason), reviewBy: nullable(instant)(item.review_by), failure: nullable(code)(item.failure_code), origin: code(item.origin) }
    })(page.items),
    running: list(value => {
      const item = row(value), at = instant(item.started_at), action = code(item.action)
      return { key: `${text(item.registry_key)} ${at} ${action}`, at, action }
    })(page.running),
    runningCut: flag(page.running_truncated), next: nullable(text)(page.next_cursor),
  }
}

// The five sections. `cut`: the backend says that there are more rows than the ones it sent.

export type Section<Row> = { rows: (Row & { key: string })[]; cut: boolean }

const section = <Row>(keyOf: (row: Row) => string, read: Reader<Row>) => (payload: unknown): Section<Row> => {
  const answer = row(payload)
  if (!flag(answer.available)) throw new UnavailableAnswer('The section could not be read.')
  const seen = new Map<string, number>()
  return { cut: absent(flag)(answer.truncated) ?? false, rows: list(read)(answer.rows).map(item => {
    // The backend does not promise that these are unique.
    const key = keyOf(item), times = (seen.get(key) ?? 0) + 1
    seen.set(key, times)
    return { ...item, key: times === 1 ? key : `${key}|${times}` }
  }) }
}

export type MetricRow = {
  metric: string; value: number | null; currency: string | null; observed: string | null; source: string | null
  knownAt: string | null; sourceUpdatedAt: string | null; ingestedAt: string | null; methodology: string | null; flags: string[]
}
/** The names of the flags. What is written in them can be any text. */
const flagNames = (value: unknown): string[] => {
  const names = Array.isArray(value) ? value : Object.entries(asRecord(value) ?? (value ? { [String(value)]: true } : {})).flatMap(([name, on]) => on === false || on === null ? [] : [name])
  return [...new Set(names.map(name => typeof name === 'string' && /^[a-z][a-zA-Z0-9_.]{0,63}$/.test(name) ? name : 'Not recognised'))]
}
export const parseMetrics = section<MetricRow>(({ metric, observed, knownAt }) => `${metric}|${observed}|${knownAt}`, value => {
  const item = row(value)
  return { metric: text(item.metric), value: absent(number)(item.value), currency: known(text)(item.currency), observed: known(moment)(item.observationDate), source: known(text)(item.source),
    knownAt: known(moment)(item.knownAt), sourceUpdatedAt: known(moment)(item.sourceUpdatedAt), ingestedAt: known(moment)(item.ingestedAt), methodology: known(text)(item.methodologyVersion), flags: flagNames(item.dataQualityFlags) }
})

export type StatementRow = {
  line: string; value: number | null; currency: string | null; annual: boolean; year: number | null; quarter: string | null; periodEnd: string | null
  knownAt: string | null; source: string | null; accession: string | null; concept: string | null; definition: string | null; emptyReason: string | null; growthReason: string | null
}
export const parseStatements = section<StatementRow & { item: string }>(({ item, annual, periodEnd }) => `${item}|${annual ? 'annual' : 'quarterly'}|${periodEnd}`, value => {
  const item = row(value)
  return { item: text(item.lineItemId), line: known(text)(item.displayLabel) ?? text(item.lineItemId), value: absent(number)(item.value), currency: known(text)(item.currency),
    annual: item.periodType === 'annual', year: absent(count)(item.fiscalYear), quarter: known(text)(item.fiscalQuarter), periodEnd: known(moment)(item.periodEnd), knownAt: known(moment)(item.knownAt),
    source: known(text)(item.source), accession: known(text)(item.accession), concept: known(text)(item.concept), definition: known(text)(item.definitionId),
    emptyReason: known(code)(item.emptyReason), growthReason: known(code)(item.growthReason) }
})

export type FilingRow = {
  form: string; filed: string | null; reportDate: string | null; description: string | null; source: string | null
  accession: string | null; cik: string | null; accepted: string | null; knownAt: string | null; url: string | null
}
const webAddress = (value: unknown): string | null => {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}
export const parseFilings = section<FilingRow & { id: string }>(({ id }) => id, value => {
  const item = row(value)
  return { id: text(item.eventId), form: text(item.formType), filed: known(moment)(item.filingDate), reportDate: known(moment)(item.reportDate), description: known(text)(item.primaryDocDescription), source: known(text)(item.source),
    accession: known(text)(item.accessionNumber), cik: known(text)(item.cik), accepted: known(moment)(item.acceptanceDatetime), knownAt: known(moment)(item.knownAt), url: webAddress(item.filingUrl) }
})

export type EarningsRow = {
  period: string | null; reportDate: string | null; status: string; epsActual: number | null; epsEstimate: number | null; revenueActual: number | null
  time: string | null; zone: string | null; confirmed: boolean | null; revenueEstimate: number | null; epsSurprise: number | null; epsSurprisePercent: number | null; revenueSurprise: number | null; revenueSurprisePercent: number | null
  source: string | null; knownAt: string | null
}
export const parseEarnings = section<EarningsRow & { id: string }>(({ id, knownAt }) => `${id}|${knownAt}`, value => {
  const item = row(value)
  return { id: text(item.eventId), period: known(text)(item.fiscalPeriod), reportDate: known(moment)(item.reportDate), status: known(code)(item.eventStatus) ?? 'unknown', epsActual: absent(number)(item.epsActual), epsEstimate: absent(number)(item.epsEstimate),
    revenueActual: absent(number)(item.revenueActual), time: known(text)(item.reportTime), zone: known(text)(item.timezone), confirmed: absent(flag)(item.isConfirmed), revenueEstimate: absent(number)(item.revenueEstimate),
    epsSurprise: absent(number)(item.epsSurprise), epsSurprisePercent: absent(number)(item.epsSurprisePercent), revenueSurprise: absent(number)(item.revenueSurprise), revenueSurprisePercent: absent(number)(item.revenueSurprisePercent),
    source: known(text)(item.source), knownAt: known(moment)(item.knownAt) }
})

export type ActionRow = {
  type: string; exDate: string | null; cash: number | null; currency: string | null; ratio: string | null; paymentDate: string | null; source: string | null
  recordDate: string | null; declarationDate: string | null; adjustedCash: number | null; frequency: string | null; dividendYield: number | null; splitFactor: number | null; knownAt: string | null
}
export const parseActions = section<ActionRow & { id: string }>(({ id }) => id, value => {
  const item = row(value)
  return { id: text(item.eventId), type: known(code)(item.actionType) ?? 'unknown', exDate: known(moment)(item.exDate), cash: absent(number)(item.cashAmount), currency: known(text)(item.currency), ratio: known(text)(item.splitRatioText),
    paymentDate: known(moment)(item.paymentDate), source: known(text)(item.source), recordDate: known(moment)(item.recordDate), declarationDate: known(moment)(item.declarationDate), adjustedCash: absent(number)(item.adjustedCashAmount),
    frequency: known(text)(item.frequency), dividendYield: absent(number)(item.dividendYield), splitFactor: absent(number)(item.splitFactor), knownAt: known(moment)(item.knownAt) }
})
