import type { IconName } from '@/components/ui/Icon'
import { shortId } from '@/lib/ui/palette'

/**
 * The whole navigation. A page enters or leaves here and nowhere else.
 *
 * `opensWith`: the backend permissions that let the page show something, any one of them.
 * They only hide links. The backend decides every read. A permission can be here before the
 * backend serves its operation, which then is not in `lib/admin-api/operations.ts` yet.
 */
export type NavigationEntry = {
  label: string
  href: string
  opensWith: readonly string[]
  /** `${objects}/{id}` are the pages of one object of this list. */
  objects?: string
  /** Here a confirmed problem is called "failed". Elsewhere it is a "problem". */
  problem?: 'failed'
  /** The period that the problems cover, for screen readers. */
  period?: string
}

export type NavigationGroup = {
  label: string
  icon: IconName
  /** One page and no list: the group is the link. */
  direct?: true
  /** On the bottom bar of a phone. Everything is under More. */
  tab?: true
  entries: readonly NavigationEntry[]
}

export const NAVIGATION: readonly NavigationGroup[] = [
  { label: 'Home', icon: 'home', direct: true, tab: true, entries: [{ label: 'Home', href: '/', opensWith: [] }] },
  { label: 'Universe', icon: 'universe', tab: true, entries: [
    { label: 'Tickers', href: '/universe', objects: '/tickers', opensWith: ['GET /v1/admin/data-control/coverage', 'GET /v1/admin/tickers/lifecycle'] },
    { label: 'Requests', href: '/universe/requests', opensWith: ['GET /v1/admin/tickers/requests'] },
    { label: 'Onboarding', href: '/universe/onboarding', opensWith: ['GET /v1/admin/tickers/onboarding-preview', 'GET /v1/admin/analyst/relationship-map/frontier'] },
  ] },
  { label: 'Data', icon: 'data', tab: true, entries: [
    { label: 'Domains', href: '/data', opensWith: ['GET /v1/admin/data-control/domains', 'GET /v1/admin/data-control/quality'] },
    { label: 'Sources', href: '/data/sources', opensWith: ['GET /v1/admin/data-control/sources'] },
    { label: 'Entities', href: '/data/entities', opensWith: ['GET /v1/admin/analyst/entity-layer/tail', 'GET /v1/admin/analyst/entity-layer/entities'] },
    { label: 'Atlas', href: '/data/atlas', opensWith: ['GET /v1/admin/relationship-map/source-health', 'GET /v1/admin/analyst/relationship-map/coverage'] },
    { label: 'Repair jobs', href: '/data/jobs', objects: '/data/jobs', problem: 'failed', period: 'in 8 days', opensWith: ['GET /v1/admin/analyst/data-ops/rebuild-jobs'] },
  ] },
  { label: 'Operations', icon: 'operations', tab: true, entries: [
    { label: 'Pipelines', href: '/operations', opensWith: ['GET /v1/admin/ops/pipelines'] },
    { label: 'Runs', href: '/operations/runs', opensWith: ['GET /v1/admin/ops/prefect/overview'] },
    { label: 'System', href: '/operations/system', opensWith: ['GET /v1/admin/operational-state', 'GET /v1/admin/contracts', 'GET /v1/admin/ops/configuration', 'GET /v1/admin/ops/prefect/overview'] },
  ] },
  { label: 'Customers', icon: 'customers', entries: [
    { label: 'Accounts', href: '/customers', objects: '/customers', opensWith: ['GET /v1/admin/accounts'] },
    { label: 'Usage', href: '/customers/usage', opensWith: ['GET /v1/admin/usage/monthly'] },
  ] },
  { label: 'Access', icon: 'access', entries: [
    { label: 'Audit log', href: '/access/audit', opensWith: ['GET /v1/admin/access/audit'] },
    { label: 'Admins', href: '/access/admins', opensWith: ['GET /v1/admin/access/roles'] },
    { label: 'AI access', href: '/access/ai', opensWith: ['GET /v1/admin/ai-access/switches'] },
    { label: 'Private access', href: '/access/private', opensWith: ['administration.resource-access'] },
  ] },
]

/** Reached from the name at the foot of the sidebar. The only page that signs out. */
export const ACCOUNT_ROUTE = '/account'

/** The old pages of one ticker. They are reached from a tab of `/tickers/[symbol]`. */
export const OLD_PAGES: Readonly<Record<string, string>> = {
  '/market-metrics': 'Market metrics', '/financial-statements': 'Financial statements', '/filings': 'Filings',
  '/earnings-events': 'Earnings events', '/corporate-actions': 'Corporate actions',
}

export function visibleNavigation(permissions: readonly string[]): NavigationGroup[] {
  return NAVIGATION
    .map(group => ({ ...group, entries: group.entries.filter(({ opensWith }) => opensWith.length === 0 || opensWith.some(name => permissions.includes(name))) }))
    .filter(group => group.entries.length > 0)
}

export type Location = {
  /** Null outside the navigation, as in the account page or a page that does not exist. */
  group: NavigationGroup | null
  entry: NavigationEntry | null
  /** The object of an object page, as it goes in the breadcrumb. */
  object: string | null
}

/** Always over the whole navigation: hiding Runs must not light up Pipelines in its place. */
export function locate(pathname: string): Location {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const all = NAVIGATION.flatMap(group => group.entries.map(entry => ({ group, entry })))
  const page = all.find(({ entry }) => entry.href === path)
  if (page) return { ...page, object: null }
  const owner = all.find(({ entry }) => entry.objects !== undefined && path.startsWith(`${entry.objects}/`))
  if (!owner) return { group: null, entry: null, object: null }
  return { ...owner, object: shortId(decode(path.slice(owner.entry.objects!.length + 1).split('/')[0])) }
}

function decode(segment: string): string {
  try { return decodeURIComponent(segment) } catch { return segment }
}

/**
 * What waits behind a link. Null when its source was not read: there is no number then,
 * and the status bar says why. Zero shows nothing, because nothing here proves health.
 */
export type NavigationCount = {
  waiting?: number
  /** The list was cut at `waiting`, so there may be more: it shows as "200+". */
  waitingIsMinimum?: boolean
  unverified?: number
  problems?: number
  /** As `waitingIsMinimum`: "2+". */
  problemsIsMinimum?: boolean
} | null

/** By route, such as `/operations`. */
export type NavigationCounts = Readonly<Record<string, NavigationCount>>

/** A count that is not a whole number was not read. */
export function readCount(count: NavigationCount | undefined): NavigationCount | undefined {
  if (!count) return count
  return [count.waiting, count.unverified, count.problems].every(value => value === undefined || (Number.isInteger(value) && value >= 0)) ? count : null
}

/** The confirmed problems of a group, for its icon. `complete` is false when a part was not read. */
export function groupProblems(group: NavigationGroup, counts: NavigationCounts): { problems: number; isMinimum: boolean; complete: boolean } {
  const read = group.entries.map(entry => readCount(counts[entry.href]))
  return { problems: read.reduce((sum, count) => sum + (count?.problems ?? 0), 0), isMinimum: read.some(count => count?.problemsIsMinimum), complete: !read.includes(null) }
}
