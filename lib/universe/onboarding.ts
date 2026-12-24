import { exchange as exchangeRule, registryTicker } from '../admin-api/input'
import { absent, code, count, flag, instant, list, MalformedAnswer, row, text, type Reader } from '../answers/shape'
import { registryName, REGIONS } from '../ops/names'
import { CHECKED, readFilters, type FilterSpec, type FilterValues, type RowFacets } from '../ui/filters'
import { formatTimestamp } from '../ui/format'
import { cleanAddress, first, kept, type Params } from './address'
import type { CheckedEntry } from './registry'
import { isRegistryKey, listingText } from './requests'

// The companies that can be added: where they come from, which can be asked for, and what the
// registry has to say before a request.

/** The most tickers of one request. */
export const MOST = 60
/** The search stops here. */
export const SEARCH_LIMIT = 25
export const QUERY_MAX = 200

/** What a request names. `key`: the entry it writes in the registry. */
export type Target = { key: string; ticker: string; region: typeof REGIONS[number][0]; exchange: string | null; listing: string }

export type Candidate = {
  key: string; symbol: string
  name: string | null; exchange: string | null; region: string | null; isin: string | null
  /** Where the company is from, as the registry says it. Null without a resolved listing there. */
  country: string | null
  /** The country that the list of the fund gives: where the share is listed. */
  listingCountry: string | null
  themes: string[]; etfs: string[]
  resolvedBy: string | null; confidence: number | null
  /** Its state in the registry. Undefined: this source does not say it. */
  registry: string | null | undefined
  /** `blocked`: the code of the backend, or null without one. `registry`: it already has an entry, in this state. */
  state: 'ready' | 'tracked' | 'no_region' | { blocked: string | null } | { registry: string }
  /** Only when it can be asked for. */
  target: Target | null
  /** The entry it has or would have in the registry. */
  entryKey: string | null
}
export type Search = { found: number; candidates: Candidate[] }
export type Theme = { theme: string; tracked: number; total: number; onboardable: number }
export type Frontier = { generatedAt: string; total: number; candidates: Candidate[]; themes: Theme[] }

// An empty text says the same as none.
const words: Reader<string | null> = value => value === '' ? null : absent(text)(value)
const word: Reader<string | null> = value => words(value) === null ? null : code(value)
const share: Reader<number> = value => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new MalformedAnswer('The confidence is not a number.')
  return value
}

type Row = ReturnType<typeof readRow>
const readRow = (value: unknown) => {
  const item = row(value)
  return {
    shown: text(item.display_symbol), onboard: words(item.onboard_symbol), region: word(item.onboard_region), onboardExchange: words(item.onboard_exchange), sourceExchange: words(item.source_exchange),
    name: words(item.name), country: words(item.country), listingCountry: words(item.listing_country), isin: words(item.source_isin),
    resolvedBy: word(item.resolution_source), confidence: absent(share)(item.resolution_confidence),
    onboardable: flag(item.is_onboardable), reason: word(item.not_onboardable_reason),
  }
}
type Source = Row & { tracked: boolean; themes: string[]; etfs: string[]; registry: string | null | undefined }

function targetOf({ onboard, region, onboardExchange }: Source): Target | null {
  const ticker = onboard && kept(registryTicker, onboard), known = REGIONS.find(([value]) => value === region)?.[0]
  const exchange = onboardExchange && kept(exchangeRule, onboardExchange)
  if (!ticker || !known || (onboardExchange && !exchange)) return null
  return { key: `${ticker}|${known}|${exchange ?? 'default'}`, ticker, region: known, exchange, listing: listingText({ region: known, exchange, exchange_mic: null }) }
}

const REJECTED = registryName('rejected')
const HELD = [registryName('pending_validation'), registryName('suspended'), REJECTED]

function candidate(key: string, source: Source): Candidate {
  const { shown, onboard, onboardExchange, sourceExchange, tracked, onboardable, reason, region, themes, etfs, name, country, listingCountry, isin, resolvedBy, confidence, registry } = source
  const target = targetOf(source)
  const state = tracked ? 'tracked' : !onboardable ? { blocked: reason === 'unknown' ? null : reason } : !region ? 'no_region' : !target ? { blocked: null } : registry && HELD.includes(registry) ? { registry } : 'ready'
  return { key, symbol: onboard ?? shown, name, exchange: onboardExchange ?? sourceExchange, country, listingCountry, region, isin, themes, etfs, resolvedBy, confidence, registry, state, entryKey: target?.key ?? null,
    // One that was rejected can be asked for again.
    target: state === 'ready' || (registry === REJECTED && typeof state === 'object' && 'registry' in state) ? target : null }
}

const joined = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])]

// The search repeats a company for each fund that holds it.
function merged(rows: readonly Source[]): Candidate[] {
  const found = new Map<string, Source>()
  for (const item of rows) {
    // Two companies can share a ticker. Without the symbol to ask for, what the fund says tells them apart: the ISIN or, without one, all of it.
    const parts = item.onboard ? [item.onboard, item.region, item.onboardExchange] : item.isin ? ['', item.shown, item.isin] : ['', item.shown, item.sourceExchange, item.listingCountry, item.name?.toLowerCase()]
    const key = parts.map(part => part ?? '').join('|')
    const before = found.get(key)
    found.set(key, !before ? item : { ...before, themes: joined(before.themes, item.themes), etfs: joined(before.etfs, item.etfs), name: before.name ?? item.name, country: before.country ?? item.country, listingCountry: before.listingCountry ?? item.listingCountry, isin: before.isin ?? item.isin,
      tracked: before.tracked || item.tracked, onboardable: before.onboardable && item.onboardable, reason: before.reason ?? item.reason })
  }
  return [...found].map(([key, item]) => candidate(key, item))
}
const some = (value: string | null) => value === null ? [] : [value]

export function parseSearch(payload: unknown): Search {
  const rows = list(value => {
    const item = row(value)
    return { ...readRow(value), tracked: flag(item.already_tracked), themes: some(words(item.theme)), etfs: some(words(item.source_etf)), registry: undefined }
  })(row(payload).candidates)
  return { found: rows.length, candidates: merged(rows) }
}

export function parseFrontier(payload: unknown): Frontier {
  const answer = row(payload)
  return {
    generatedAt: instant(answer.generatedAt), total: count(row(answer.summary).candidateCount),
    candidates: merged(list(value => {
      const item = row(value)
      return { ...readRow(value), tracked: false, themes: list(text)(item.themes), etfs: list(text)(item.etfs), registry: registryName(word(item.registryStatus)) }
    })(answer.adjacentCandidates)),
    themes: list(value => {
      const item = row(value)
      return { theme: text(item.theme), tracked: count(item.trackedConstituents), total: count(item.totalConstituents), onboardable: count(item.onboardableCount) }
    })(answer.untappedThemes),
  }
}

// --- The address

export const SOURCES = [{ value: 'search', label: 'Search' }, { value: 'frontier', label: 'Frontier' }] as const
export type SourceName = typeof SOURCES[number]['value']
export const PATH = '/universe/onboarding'
/** Asks the page to read the registry for these keys. It is in the address only until the answer. */
export const CHECK_PARAM = 'check'
export const FOLLOW_PARAM = 'follow'

export function onboardingFilters(source: SourceName, candidates: readonly Candidate[]): FilterSpec {
  const choice = (param: string, label: string, values: (string | null)[]) =>
    ({ param, label, options: [{ value: '', label: 'Any' }, ...[...new Set(values.flatMap(some))].sort().map(value => ({ value, label: value }))] })
  return {
    search: source === 'search' ? { param: 'q', label: 'Search companies', placeholder: 'Name or symbol' } : { param: 'q', label: 'Filter candidates', placeholder: 'Name or symbol' },
    selects: [choice('exchange', 'Exchange', candidates.map(({ exchange }) => exchange)), choice('theme', 'Theme', candidates.flatMap(({ themes }) => themes))],
    checks: [{ param: 'can', label: 'Can be added' }],
  }
}
export const facetsOf = ({ symbol, name, exchange, themes, target }: Candidate): RowFacets =>
  ({ text: `${symbol} ${name ?? ''}`, values: { exchange: exchange ?? '', theme: themes, can: target ? CHECKED : '' } })

const keysOf = (value: string | string[] | undefined) => [...new Set([value ?? []].flat())].filter(isRegistryKey).slice(0, MOST)
const sameRegion = (keys: string[]) => new Set(keys.map(key => key.split('|')[1])).size === 1 ? keys : []

export type OnboardingAddress = { source: SourceName; q: string; follow: string[]; check: string[]; selected: string | null }
export const readOnboardingAddress = (params: Params): OnboardingAddress => ({
  source: first(params.source) === 'frontier' ? 'frontier' : 'search', q: (first(params.q) ?? '').trim(),
  follow: sameRegion(keysOf(params[FOLLOW_PARAM])), check: sameRegion(keysOf(params[CHECK_PARAM])), selected: first(params.selected),
})
export const onboardingValues = (spec: FilterSpec, params: Params): FilterValues => readFilters(spec, { get: name => first(params[name]) })

/** `values`: undefined when the list was not read, so nothing says which of them exist. */
export function cleanOnboardingAddress(params: Params, { source, q, follow, check }: OnboardingAddress, values: FilterValues | undefined, selected: string | null): string | null {
  const filter = (name: string) => values ? values[name] || null : first(params[name])
  return cleanAddress(PATH, params, {
    source: source === 'search' ? null : source, q: q ? first(params.q) : null, exchange: filter('exchange'), theme: filter('theme'), can: filter('can'), selected, [FOLLOW_PARAM]: follow, [CHECK_PARAM]: check,
  })
}

// --- Before a request

/** One request names one region and one exchange. */
export const isOneListing = (targets: readonly Target[]) => new Set(targets.map(({ region, exchange }) => `${region}|${exchange ?? ''}`)).size <= 1

export type Verdict = {
  send: Target[]
  /** Already active, and so left out of the others. */
  active: Target[]
  /** While there is one, nothing is asked. */
  blocked: { ticker: string; text: string; pending: boolean }[]
  rejected: { ticker: string; updatedAt: string }[]
}

export function judge(targets: readonly Target[], entries: readonly CheckedEntry[]): Verdict {
  const verdict: Verdict = { send: [], active: [], blocked: [], rejected: [] }, known = new Map(entries.map(entry => [entry.registryKey, entry]))
  for (const target of targets) {
    const { ticker, key } = target, entry = known.get(key), block = (text: string, pending = false) => verdict.blocked.push({ ticker, text, pending })
    if (entry?.status === 'active') verdict.active.push(target)
    else if (entry?.status === 'suspended') block(`${ticker} is suspended. Onboarding does not lift a suspension.`)
    else if (entry?.status === 'pending_validation') block(`${ticker} already has a request.`, true)
    else if (entry && entry.status !== 'rejected') block(`The registry state of ${ticker} is not known.`)
    else {
      verdict.send.push(target)
      if (entry) verdict.rejected.push({ ticker, updatedAt: entry.updatedAt })
    }
  }
  if (targets.length > verdict.active.length) return verdict
  // Nothing else is left to ask for.
  return { ...verdict, active: [], blocked: targets.map(({ ticker }) => ({ ticker, pending: false, text: `${ticker} is already active. Onboarding it again would take it out of the rankings while it is checked.` })) }
}

const named = (tickers: readonly string[]) => tickers.length > 3 ? `${tickers.slice(0, 3).join(', ')}, and ${tickers.length - 3} more.` : tickers.join(', ')

/** The words of the question. */
export function onboardingQuestion({ send, active, rejected }: Verdict, now: string) {
  const [{ ticker, listing }] = send, many = send.length > 1
  const until = 'Until the next full nightly build, public rankings and the market briefing may be incomplete'
  const day = (value: string) => { const shown = formatTimestamp(value, { format: 'day', now, withYear: true }); return 'text' in shown ? shown.text : 'a date that is not known' }
  return {
    title: many ? `Onboard ${send.length} tickers (${listing})?` : `Onboard ${ticker} (${listing})?`,
    target: many ? named(send.map(item => item.ticker)) : `${ticker}, ${listing}`,
    effect: many ? 'One run starts for each ticker. Tickers already active under the same symbol, region and exchange are skipped.'
      : 'This checks the ticker with the data provider, then loads its price history, earnings, fundamentals and technicals. If the check fails, the ticker is marked as rejected.',
    warnings: [
      many ? { title: 'The runs may overlap the nightly run.', description: 'Their duration is not known.' } : { title: 'The run may overlap the nightly run.', description: 'Its duration is not known.' },
      { title: many ? `${until}.` : `${until}, and may show only this ticker.` },
      ...rejected.map(item => ({ title: `${item.ticker} is marked as rejected.`, description: `Its entry last changed on ${day(item.updatedAt)}.` })),
    ],
    note: active.length ? `${active.length} already active, not included.` : undefined,
    confirmLabel: many ? `Start ${send.length} runs` : 'Start onboarding',
  }
}
