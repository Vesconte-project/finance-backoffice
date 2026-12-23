import type { OperationInput } from '../admin-api/operations'
import { date, registryTicker } from '../admin-api/input'
import { isRepairableDomain, REPAIRABLE_DOMAINS, type DataOpsJob } from '../data-ops-jobs'
import { jobDomainName, REGIONS, regionName } from '../ops/names'
import type { Clock } from '../ui/format'
import { dayText } from './names'

// The form of a dry run: its values in the address, its rules and what it sends. An empty
// text is a value that was not given.

export const DRY_RUN_FIELDS = ['domain', 'target', 'ticker', 'region', 'from', 'to'] as const
export type DryRunValues = Record<typeof DRY_RUN_FIELDS[number], string>
export type DryRunErrors = Partial<DryRunValues>

export const DOMAIN_OPTIONS = REPAIRABLE_DOMAINS.map(value => ({ value, label: jobDomainName(value).text }))
export const TARGET_OPTIONS = [{ value: 'ticker', label: 'One ticker' }, { value: 'region', label: 'Region' }, { value: 'whole', label: 'Whole domain' }] as const
export const REGION_OPTIONS = REGIONS.map(([value, label]) => ({ value, label }))

const oneOf = (options: readonly { value: string }[], value: string | null) => options.some(option => option.value === value) ? value! : ''
function accepted(rule: { parse: (value: string) => string }, value: string | null): string {
  try { return value ? rule.parse(value) : '' } catch { return '' }
}

/** Of an address. What the form does not take stays empty. */
export function readDryRun(get: (name: string) => string | null): DryRunValues {
  const ticker = accepted(registryTicker, get('ticker')), region = oneOf(REGION_OPTIONS, get('region'))
  return {
    domain: oneOf(DOMAIN_OPTIONS, get('domain')), ticker, region, from: accepted(date, get('from')), to: accepted(date, get('to')),
    // A ticker or a region says its own target.
    target: get('target') === null ? ticker ? 'ticker' : region ? 'region' : '' : oneOf(TARGET_OPTIONS, get('target')),
  }
}

const TARGET_OF: Record<string, string> = { ticker: 'ticker', region: 'region', whole_domain: 'whole', date_range: 'whole' }

/** The settings of a job, to ask for them again. */
export function copyJob({ domain, scope }: DataOpsJob): DryRunValues {
  const given: Record<string, string | null> = { domain, target: scope && (TARGET_OF[scope.type] ?? null), ticker: scope?.ticker ?? null, region: scope?.region ?? null, from: scope?.startDate ?? null, to: scope?.endDate ?? null }
  return readDryRun(name => given[name] ?? null)
}

/** The address of the form with these values. `job`: the job they come from. */
export function dryRunHref(values: Partial<DryRunValues>, job?: string): string {
  const given = Object.entries({ job, ...values }).flatMap(([name, value]) => value ? [[name, value]] : [])
  return `/data/jobs?${new URLSearchParams([['new', '1'], ...given])}`
}

export function dryRunErrors(values: DryRunValues): DryRunErrors {
  const { domain, target, ticker, region, from, to } = values, errors: DryRunErrors = {}
  if (!isRepairableDomain(domain)) errors.domain = 'Choose a domain.'
  if (!oneOf(TARGET_OPTIONS, target)) errors.target = 'Choose a target.'
  if (target === 'ticker' && !accepted(registryTicker, ticker)) errors.ticker = 'Enter a ticker symbol.'
  if (target === 'region' && !oneOf(REGION_OPTIONS, region)) errors.region = 'Choose a region.'
  if (!accepted(date, from)) errors.from = 'Choose a date.'
  if (!accepted(date, to)) errors.to = 'Choose a date.'
  else if (!errors.from && from > to) errors.to = 'From must be on or before To.'
  return errors
}
export const isComplete = (values: DryRunValues): boolean => Object.keys(dryRunErrors(values)).length === 0

const KINDS: Record<string, string> = { market: 'price', fundamentals: 'statement', earnings: 'earnings' }

/** What the confirmation says of a complete form. */
export function describeDryRun({ domain, target, ticker, region, from, to }: DryRunValues, now: Clock): { title: string; target: string; dates: string } {
  const kind = KINDS[domain], symbol = accepted(registryTicker, ticker), place = regionName(region)?.text, day = dayText(now)
  const dates = `${day(from)} to ${day(to)}`
  if (target === 'ticker') return { title: `Dry run the ${kind} repair for ${symbol}?`, target: symbol, dates }
  if (target === 'region') return { title: `Dry run the ${place} ${kind} repair?`, target: `Every active ticker in ${place}`, dates }
  return { title: `Dry run the ${kind} repair for every ticker?`, target: 'Every active ticker', dates }
}

/** What is sent. It never writes, and has only the keys of its target. */
export function dryRunBody(values: DryRunValues, now: Clock): OperationInput<'data-ops.jobs.create'>['body'] {
  const { domain, target, ticker, region, from, to } = values
  if (!isRepairableDomain(domain) || !isComplete(values)) throw new Error('The form is not complete.')
  const dates = { start_date: from, end_date: to }
  return {
    domain, mode: 'rebuild_from_start_date', dry_run: true, requested_scope_label: describeDryRun(values, now).title,
    scope: target === 'ticker' ? { scope_type: 'ticker', ticker: accepted(registryTicker, ticker), ...dates }
      : target === 'region' ? { scope_type: 'region', region: REGIONS.find(([code]) => code === region)![0], ...dates }
        : { scope_type: 'whole_domain', ...dates },
  }
}

const REFUSALS = new Map([
  ['scope_filter_required', 'The target needs a ticker, a region or dates that were not sent.'],
  ['scope_filter_ignored', 'One of these settings does not go with this target.'],
  ['scope_not_supported', 'The backend does not take this target.'],
  ['scope_date_invalid', 'One of the dates is not valid.'],
  ['scope_dates_reversed', 'The first day is after the last day.'],
  ['retry_job_not_over', 'That job has not finished.'],
  ['retry_already_requested', 'Another job already repeats this one.'],
])

/** The words for a refusal of 400, 409 or 422. The backend starts some with a code, which is not shown. Any other text is the detail. */
export function refusedSettings(message: string): { words: string; detail?: string } {
  const words = 'The backend refused these settings.', code = /^([a-z]+(?:_[a-z]+)+):/.exec(message)?.[1]
  if (code) return { words: REFUSALS.get(code) ?? words }
  // The fixed sentence of the server says nothing more than ours.
  return /^Administrative request (?:was refused|failed)\.$/.test(message) ? { words } : { words, detail: message }
}

export const repeatingJob = (message: string): string | null => /^retry_already_requested: (dataops-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/.exec(message)?.[1] ?? null
