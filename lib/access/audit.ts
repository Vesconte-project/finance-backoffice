import { uuid } from '../admin-api/input'
import type { OperationInput } from '../admin-api/operations'
import { absent, code, count, flag, instant, list, MalformedAnswer, nullable, oneOf, row, text, type Reader } from '../answers/shape'
import type { AiChannel } from '../answers/ai-switches'
import { jobDomainName, regionName } from '../ops/names'
import type { FilterSpec } from '../ui/filters'
import { shortId } from '../ui/palette'
import { changedSearch } from '../ui/url'
import { DOOR_NAMES } from './ai'

// GET /v1/admin/access/audit: what the address asks for, what came, and the words for it.
// A line is written before the read or the action, so none of these words says that it worked.

const KINDS = ['human', 'agent', 'operator'] as const
export type AuditActor = {
  kind: typeof KINDS[number]; user_id: string | null; agent_issuer: string | null; agent_subject: string | null
  work_key: string | null; mandate_ref: string | null; database_actor: string | null
}
export type AuditItem = { id: string; created_at: string; event: string; actor: AuditActor; subject_user_id: string | null; role_key: string | null; permission: string | null; reason: string
  /** Of a write. Null on the other lines and on a backend that does not send it. */
  target: WriteTarget | 'not_readable' | null }
export type AuditPage = {
  items: AuditItem[]; from: string; to: string; next_cursor: string | null
  allowed_filter: 'none' | 'writes' | 'all'; denied_filter: 'administrators' | 'all'; not_included: string[]
}

/** What a write was about. Each value has one form, and a line with any other one is not readable. */
const WRITE = {
  job_id: /^dataops-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, ticker: /^[A-Z0-9][A-Z0-9.\-]{0,15}$/, region: /^[a-z][a-z0-9_-]{0,31}$/, exchange: /^[A-Z0-9][A-Z0-9 ._-]{0,31}$/,
  domain: /^[a-z][a-z-]{0,31}$/, mode: /^[a-z][a-z_]{0,31}$/, scope: /^[a-z][a-z_]{0,31}$/,
  plan_digest: /^[0-9a-f]{64}$/, decision: /^(?:approve|reject)$/,
  ai_channel: /^(?:site|connector)$/, ai_kind: /^(?:tool|data)$/, ai_key: /^[a-z][a-z0-9_]{0,63}$/,
}
export type WriteTarget = Record<keyof typeof WRITE, string | null> & { dry_run: boolean | null; tickers: number | null; on: boolean | null }

function readTarget(value: unknown): AuditItem['target'] {
  if (value === undefined || value === null) return null
  try {
    const target = row(value)
    const word = (name: keyof typeof WRITE) => {
      const said = absent(text)(target[name])
      if (said !== null && !WRITE[name].test(said)) throw new MalformedAnswer('Not a value of a write.')
      return said
    }
    return { job_id: word('job_id'), ticker: word('ticker'), region: word('region'), exchange: word('exchange'), domain: word('domain'), mode: word('mode'), scope: word('scope'), plan_digest: word('plan_digest'), decision: word('decision'),
      ai_channel: word('ai_channel'), ai_kind: word('ai_kind'), ai_key: word('ai_key'), on: absent(flag)(target.on),
      dry_run: absent(flag)(target.dry_run), tickers: absent(count)(target.tickers) }
  } catch { return 'not_readable' }
}

const id: Reader<string> = value => uuid.parse(text(value))

const readItem: Reader<AuditItem> = value => {
  const item = row(value), actor = row(item.actor)
  return {
    id: id(item.id), created_at: instant(item.created_at), event: code(item.event), subject_user_id: nullable(id)(item.subject_user_id), role_key: nullable(text)(item.role_key),
    permission: nullable(text)(item.permission), reason: text(item.reason), target: readTarget(item.target),
    actor: { kind: oneOf(...KINDS)(actor.kind), user_id: nullable(id)(actor.user_id), agent_issuer: nullable(text)(actor.agent_issuer), agent_subject: nullable(text)(actor.agent_subject),
      work_key: nullable(text)(actor.work_key), mandate_ref: nullable(text)(actor.mandate_ref), database_actor: nullable(text)(actor.database_actor) },
  }
}

export function parseAudit(payload: unknown): AuditPage {
  const page = row(payload)
  return { items: list(readItem)(page.items), from: instant(page.from), to: instant(page.to), next_cursor: nullable(text)(page.next_cursor),
    allowed_filter: oneOf('none', 'writes', 'all')(page.allowed_filter), denied_filter: oneOf('administrators', 'all')(page.denied_filter), not_included: list(text)(page.not_included) }
}

/** Its reason is what the person typed. The request beside it has the ticker and the plan. */
export const RESTORATION_DECIDED = 'history_restoration.decided'
const EVENTS = new Map([
  ['access.denied', 'Request refused'], ['access.allowed', 'Request allowed'], ['account.read', 'Account page requested'], ['ticker.read', 'Ticker data requested'], ['write.requested', 'Write requested'], ['role.created', 'Role created'],
  ['grant.created', 'Access granted'], ['grant.revoked', 'Access revoked'], ['research.plan.provisioned', 'Plan set'], ['internal.plan.renewed', 'Internal plan renewed'], ['internal.plan.revoked', 'Internal plan removed'],
  [RESTORATION_DECIDED, 'Restoration decided'],
])
/** Null for an event this page does not know: its own name is shown. */
export const eventName = (event: string): string | null => EVENTS.get(event) ?? null

export const shortUser = (user: string): string => user.slice(0, 8)

const ACCOUNT = /^account=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/
const TICKER = /^ticker=([A-Z0-9^][A-Z0-9.\-^=_]{0,31})$/

export type Target = { kind: 'account'; account: string } | { kind: 'text'; text: string } | { kind: 'not_recorded' } | { kind: 'not_readable' }

const WRITE_REQUESTED = 'write.requested'
/** The write of a line, when it can be read. */
export const writeOf = ({ event, target }: AuditItem): WriteTarget | null => event === WRITE_REQUESTED && target !== 'not_readable' ? target : null

const SCOPES = new Map([['whole_domain', 'every active ticker'], ['date_range', 'every active ticker']])
/** `Prices, MC.PA, dry run`. */
function writeText({ job_id: job, ticker, tickers, region, domain, scope, dry_run: dry, decision, ai_channel: door, ai_key: key, on }: WriteTarget): string {
  if (key && door) return `${key.replaceAll('_', ' ')} ${on ? 'on' : 'off'}, ${DOOR_NAMES[door as AiChannel]}`
  const many = tickers === null ? null : `${tickers} ${tickers === 1 ? 'ticker' : 'tickers'}`
  const about = ticker ?? many ?? regionName(region)?.text ?? SCOPES.get(scope ?? '') ?? (job && `job ${shortId(job)}`)
  return [domain && jobDomainName(domain).text, about, dry ? 'dry run' : null, decision].filter(Boolean).join(', ')
}

const WRITES = new Map([
  ['POST /v1/admin/tickers/request', 'Ticker request'], ['POST /v1/admin/tickers/backfill-bulk', 'Onboarding'], ['POST /v1/admin/tickers/remove', 'Ticker removal'],
  ['POST /v1/admin/analyst/data-ops/rebuild-jobs', 'Data job'], ['POST /v1/admin/analyst/data-ops/rebuild-jobs/{job_id}/retry', 'Data job repeat'],
  ['POST /v1/admin/analyst/data-ops/history-restorations', 'History restoration'], ['POST /v1/admin/ai-access/switches', 'AI access'],
])

export function targetOf({ event, permission, role_key: role, subject_user_id: subject, reason, target }: AuditItem): Target {
  const said = (words: string | null | undefined): Target => words ? { kind: 'text', text: words } : { kind: 'not_recorded' }
  const user = subject && shortUser(subject)
  if (event === 'account.read') {
    const account = ACCOUNT.exec(reason)?.[1]
    return account ? { kind: 'account', account } : { kind: 'not_readable' }
  }
  if (event === 'ticker.read') {
    const ticker = TICKER.exec(reason)?.[1]
    return ticker ? { kind: 'text', text: ticker } : { kind: 'not_readable' }
  }
  if (event === WRITE_REQUESTED) return target === null || target === 'not_readable' ? { kind: 'not_readable' } : said(writeText(target))
  // Here the subject is the person who asked.
  if (event.startsWith('access.')) return said(permission)
  if (event === 'grant.created' || event === 'grant.revoked') return said([role, user].filter(Boolean).join(event === 'grant.created' ? ' to ' : ' from '))
  return said(permission ?? role ?? user)
}

/** For the list, which has the target beside it. The backend writes the reason of a read by itself: it only repeats that target. One without the usual form is null: it is text of unknown origin. */
export function reasonText(item: AuditItem): string | null {
  const { event, reason, permission } = item
  // The backend writes it from the target, so it says what kind of write it was.
  if (event === WRITE_REQUESTED) return WRITES.get(permission ?? '') ?? 'Administrative write'
  if (event === 'account.read' || event === 'ticker.read') return targetOf(item).kind === 'not_readable' ? null : event === 'account.read' ? 'Account read' : 'Ticker read'
  if (reason === 'administrative_rbac') return 'Permission check'
  if (reason.startsWith('agent_token:')) return 'Agent token check'
  return reason
}

/** `POST …/rebuild-jobs/{job_id}/retry`: the end of a long route tells it apart. */
export function shortRoute(route: string, most = 40): string {
  const [method, path] = route.split(' ', 2)
  if (route.length <= most || !path?.startsWith('/')) return route
  const parts = path.split('/').slice(1)
  while (parts.length > 1 && `${method} …/${parts.join('/')}`.length > most) parts.shift()
  return `${method} …/${parts.join('/')}`
}

const dayName = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' })
/** `Dec 22, Tuesday`, with the year when it is not the one of the clock. */
export function dayLabel(day: string, now: string): string {
  const date = new Date(`${day}T00:00:00Z`), year = day.slice(0, 4)
  return [dayName.format(date), ...(year === now.slice(0, 4) ? [] : [year]), weekday.format(date)].join(', ')
}
export const utcDay = (at: string): string => new Date(at).toISOString().slice(0, 10)
export const utcHour = (at: string): string => new Date(at).toISOString().slice(11, 16)

// ---------- the address

export type AuditSearch = Record<string, string | string[] | undefined>
const DAY_MS = 86_400_000
const PERIODS = ['30', '7', '90', '365']
const CUSTOM = { value: 'custom', label: 'Custom dates' }
const WHO: Record<string, typeof KINDS[number]> = { people: 'human', operator: 'operator', agents: 'agent' }
/** What a link or a chip narrows the list to, by the name of the address. */
const NARROW = { actor: 'actor_user_id', agent: 'actor_agent', subject: 'subject_user_id', role: 'role_key', permission: 'permission' } as const
export type Narrow = keyof typeof NARROW
const NARROWS = Object.keys(NARROW) as Narrow[]

const hasDates = ({ start, end }: AuditSearch) => Boolean(start || end)

/** The first period is the one that an address without `days` means: the dates, when it has them. */
export function auditFilters(asked: AuditSearch): FilterSpec {
  const periods = PERIODS.map(value => ({ value, label: `Last ${value} days` }))
  return {
    selects: [
      { param: 'event', label: 'Event', options: [{ value: '', label: 'Any' }, ...[...EVENTS].map(([value, label]) => ({ value, label }))] },
      { param: 'days', label: 'Period', options: hasDates(asked) ? [CUSTOM, ...periods] : [...periods, CUSTOM] },
    ],
    checks: [{ param: 'reads', label: 'Include allowed reads' }],
    segments: { param: 'who', label: 'Who', options: [{ value: '', label: 'Everyone' }, { value: 'people', label: 'People' }, { value: 'operator', label: 'Operator' }, { value: 'agents', label: 'Agents' }] },
  }
}

export type AuditRequest = {
  /** What to send, or what is wrong with the address. */
  input: OperationInput<'access.audit'>; invalid: string | null
  /** The days of "Custom dates", for its two fields. */
  dates: { start: string; end: string } | null
  filtered: boolean; deep: boolean
}

export function auditRequest(asked: AuditSearch, now: Date): AuditRequest {
  const wrong: string[] = []
  const one = (name: string): string | undefined => {
    const value = asked[name]
    if (!Array.isArray(value)) return value || undefined
    wrong.push(`${name} was sent more than once.`)
  }
  const among = (name: string, label: string, values: readonly string[]) => {
    const value = one(name)
    if (value !== undefined && !values.includes(value)) wrong.push(`${label} is not one of the options.`)
    return value
  }
  const event = among('event', 'Event', [...EVENTS.keys()]), who = among('who', 'Who', Object.keys(WHO)), reads = among('reads', 'Include allowed reads', ['1'])
  const days = among('days', 'Period', [...PERIODS, CUSTOM.value]) ?? (hasDates(asked) ? CUSTOM.value : PERIODS[0])
  const cursor = [asked.cursor].flat().at(-1) || undefined
  const pinned = { from: one('from'), to: one('to') }
  // Only the pages after the first one carry them.
  if (!cursor && (pinned.from || pinned.to)) wrong.push('From and to only go with a later page.')
  if (Boolean(pinned.from) !== Boolean(pinned.to)) wrong.push('From and to go together.')

  let period = { from: new Date(now.getTime() - Number(days) * DAY_MS || 0).toISOString(), to: now.toISOString() }
  let dates: AuditRequest['dates'] = null
  if (days === CUSTOM.value) {
    const today = now.toISOString().slice(0, 10)
    dates = hasDates(asked) ? { start: one('start') ?? '', end: one('end') ?? '' } : { start: new Date(now.getTime() - 29 * DAY_MS).toISOString().slice(0, 10), end: today }
    const start = readDay(dates.start), end = readDay(dates.end)
    if (start === null || end === null) wrong.push('Choose the first and the last day.')
    else if (start > end) wrong.push('The first day is after the last day.')
    else if (end + DAY_MS - start > 366 * DAY_MS) wrong.push('Choose 366 days or less.')
    // The last day is whole.
    else period = { from: new Date(start).toISOString(), to: new Date(end + DAY_MS).toISOString() }
  }
  if (cursor && pinned.from && pinned.to) period = { from: pinned.from, to: pinned.to }

  const narrowed = Object.fromEntries(NARROWS.map(name => [NARROW[name], one(name)]))
  const query = { ...period, event, allowed: reads ? 'all' : 'writes', actor_kind: who && WHO[who], ...narrowed, cursor, limit: 50 }
  return { input: { query } as OperationInput<'access.audit'>, invalid: wrong[0] ?? null, dates, deep: cursor !== undefined,
    filtered: ['event', 'days', 'start', 'end', 'reads', 'who', ...NARROWS].some(name => asked[name]) }
}

function readDay(value: string): number | null {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value) ? time : null
}

/** A refusal of the table names the parameters of the backend. The page has other words for them. */
export const auditRefusal = (message: string | null): string | undefined =>
  message?.replace(/actor_user_id/g, 'Person').replace(/actor_agent/g, 'Agent').replace(/subject_user_id|role_key|permission/g, 'Target')

/** The same list with other conditions: the period and the reads stay, the rest starts again. */
export function auditLink(asked: AuditSearch, changes: Partial<Record<Narrow | 'who', string>>): string {
  const kept = Object.fromEntries(['days', 'start', 'end', 'reads'].flatMap(name => typeof asked[name] === 'string' ? [[name, asked[name]]] : []))
  return `/access/audit${changedSearch('', { ...kept, ...changes })}`
}

export type Chip = { param: Narrow; label: string; value: string; full: string; href: string }

/** One for each condition that has no control of its own, with the address without it. */
export function auditChips(asked: AuditSearch): Chip[] {
  return NARROWS.flatMap(param => {
    const full = asked[param]
    if (typeof full !== 'string' || !full) return []
    const rest = Object.fromEntries(Object.entries(asked).filter(([name, value]) => value && !['cursor', 'from', 'to', 'selected', param].includes(name))) as Record<string, string | string[]>
    const value = param === 'actor' || param === 'subject' ? shortUser(full) : param === 'agent' ? full.split('/').at(-1) ?? full : shortRoute(full)
    return [{ param, label: param === 'actor' ? 'Person' : param === 'agent' ? 'Agent' : 'Target', value, full, href: `/access/audit${changedSearch('', rest)}` }]
  })
}

/** Where a line leads. A value the backend would not take as a filter has no link. */
export function findMore(asked: AuditSearch, item: AuditItem): { label: string; href: string }[] {
  const { event, actor, permission, role_key: role, subject_user_id: subject } = item
  const link = (label: string, changes: Parameters<typeof auditLink>[1]) => ({ label, href: auditLink(asked, changes) })
  const agent = actor.agent_issuer && actor.agent_subject ? `${actor.agent_issuer}/${actor.agent_subject}` : null
  const fits = (value: string | null): value is string => value !== null && value.length <= 200
  const grant = event === 'grant.created' || event === 'grant.revoked'
  return [
    ...(actor.kind === 'human' && actor.user_id ? [link('Same person', { actor: actor.user_id })] : []),
    ...(actor.kind === 'agent' && fits(agent) ? [link('Same agent', { agent })] : []),
    ...(actor.kind === 'operator' ? [link('All operator events', { who: 'operator' })] : []),
    ...(event.startsWith('access.') && fits(permission) ? [link('Same target', { permission })] : []),
    ...((grant || event === 'role.created') && role ? [link('Same target', { role })] : []),
    ...(grant && subject ? [link('Same user', { subject })] : []),
    ...(event.includes('.plan.') && subject ? [link('Same target', { subject })] : []),
  ]
}

/** What the answer left out, from the answer. */
export function hiddenNotes({ allowed_filter: allowed, denied_filter: denied, not_included: apart }: AuditPage): string[] {
  return [
    ...(allowed === 'writes' ? ['Allowed reads are hidden.'] : allowed === 'none' ? ['Allowed requests are hidden.'] : []),
    ...(denied === 'administrators' ? ['Refusals of accounts that never had a role are hidden.'] : []),
    ...(apart.includes('administrative_resource_access') ? ['Private access is recorded apart and cannot be read here.'] : []),
  ]
}
