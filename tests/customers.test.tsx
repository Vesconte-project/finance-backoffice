// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AccountPage from '@/app/(admin)/customers/[id]/page'
import * as accountRoute from '@/app/(admin)/customers/[id]/page'
import AccountsPage from '@/app/(admin)/customers/(list)/page'
import UsagePage from '@/app/(admin)/customers/usage/page'
import { billingText, internalPlanEnd, metricName, parseAccountDetail, parseAccounts, planLabel, planText, sourceText, stateText, subscriptionText, type Account } from '@/lib/customers/accounts'
import { credits, lastClosedMonth, monthName, monthsUpTo, parseMonthlyUsage } from '@/lib/customers/usage'

// Answers of the accounts and of the monthly usage, as the backend contract writes them.

const ID = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const ADMIN = '7be1920a-0b1d-4e6f-9a54-6c1d2e3f4a5b'

const plan = (changes: object = {}) => ({ status: 'selected', key: 'pro', source: 'stripe', valid_until: '2027-06-01T00:00:00Z', observed_at: '2026-12-21T04:10:00Z', billing_health: 'current', billing_confirmed_at: '2026-12-21T04:10:00Z', ...changes })
const subscription = { status: 'active', current_period_end: '2027-01-11T00:00:00Z', cancel_at_period_end: false, observed_at: '2026-12-21T04:10:00Z', other_count: 0 }
const account = (changes: object = {}) => ({ account_id: ID, type: 'personal', status: 'active', created_at: '2026-11-30T10:00:00.123456Z', member_count: 1, plan: plan(), subscription, ...changes })
const period = { metric: 'research_units', starts_at: '2026-12-01T00:00:00Z', ends_at: '2027-01-01T00:00:00Z', plan_key: 'pro', plan_source: 'stripe', quota_milli: 1, reserved_milli: 500, consumed_milli: 3100 }
const detail = (changes: object = {}) => ({
  environment: 'live', account: account(), members_by_status: { active: 1, suspended: 0, deleted: 0 }, research_jobs: { queued: 0, running: 1, completed: 11, failed: 3, canceled: 2 }, usage_periods: [period], usage_unit: 'milli_credit', ...changes })

const metric = 'research_units'
const usage = (changes: object = {}) => ({
  unit: 'milli_credit', pricing: { version: 'v1', provisional: true, currency_value: null }, environment_separated: false, small_group_threshold: 12,
  customer_months: [{ month: '2026-12', metric, status: 'not_closed' }, { month: '2026-11', metric, status: 'available' }, { month: '2026-10', metric, status: 'too_few_accounts' }],
  customers: [{ month: '2026-11', metric, group: 'named', plan_key: null, plan_source: null, account_count: 14, consumed_milli: 0 }, { month: '2026-11', metric, group: 'other', plan_key: null, plan_source: null, account_count: 13, consumed_milli: 52_000 }],
  movements: [{ month: '2026-11', metric, plan_key: 'internal', plan_source: 'admin', origin: 'internal', account_count: 4, reserved_milli: 4200, consumed_milli: 3100, returned_milli: 600, job_count: 21 }],
  quotas: [{ month: '2026-11', metric, plan_key: 'internal', plan_source: 'admin', account_count: 4, quota_milli: 2_000_000, reserved_milli: 500, consumed_milli: 3100 }],
  internal_caps: [{ month: '2026-11', team_milli: 500_000, per_admin_milli: 200_000, committed_milli: 3600, policy_version: 'v1', by_admin: [{ user_id: ADMIN, committed_milli: 3600 }], by_admin_omitted: 2 }],
  ...changes,
})

const read = (changes: object): Account => parseAccounts({ environment: 'live', items: [account(changes)], next_cursor: null }).items[0]

test('each billing health has its own words and none of them is about health', () => {
  const words = ['current', 'degraded', 'expired', 'not_confirmed', 'unavailable'].map(billing_health => billingText(read({ plan: plan({ billing_health }) })))
  assert.deepEqual(words, ['Recently confirmed', 'Confirmation is old', 'Confirmation expired', 'Never confirmed', null])
  assert.equal(billingText(read({ plan: plan({ billing_health: null }) })), null)
  assert.equal(billingText(read({ plan: plan({ source: 'admin', billing_health: null }) })), 'Set by an admin')
})

test('no plan is never the free plan, and an undecided one is not verified', () => {
  const empty = { key: null, source: null, billing_health: null }
  const none = read({ plan: plan({ ...empty, status: 'none' }) })
  assert.deepEqual([planText(none.plan), sourceText(none.plan), billingText(none), billingText({ ...none, subscription: null })], ['No plan set', 'None', 'See subscription', 'None'])
  for (const status of ['ambiguous', 'not_configured']) {
    const undecided = read({ plan: plan({ ...empty, status }) })
    assert.deepEqual([planText(undecided.plan), sourceText(undecided.plan), billingText(undecided)], [null, null, null])
  }
  assert.deepEqual(['free', 'pro', 'premium', 'internal'].map(key => planText(read({ plan: plan({ key }) }).plan)), ['Free', 'Pro', 'Premium', 'Internal'])
})

test('an account state that is not known is not verified, and never active', () => {
  assert.deepEqual(['active', 'closing', 'suspended', 'closed', 'new_word'].map(status => stateText(read({ status }))), ['Active', 'Closing', 'Suspended', 'Closed', null])
  assert.equal(read({ status: 'some private text' }).status, 'unknown')
})

test('a word of Stripe that is not known is not verified', () => {
  const said = (status: string) => subscriptionText(read({ subscription: { ...subscription, status } }).subscription)
  assert.deepEqual(['active', 'trialing', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused', 'new_word'].map(said),
    ['Active', 'Trial', 'Payment overdue', 'Unpaid', 'Canceled', 'Incomplete', 'Incomplete, expired', 'Paused', null])
  assert.equal(subscriptionText(null), 'None')
  // Text is not a word: it does not go on.
  assert.equal(read({ subscription: { ...subscription, status: 'some private text' } }).subscription?.status, 'unknown')
})

test('one field that cannot be read makes the whole answer malformed, and one more does not', () => {
  assert.deepEqual(read({ email: 'someone@example.invalid' }), read({}))
  for (const changes of [{ account_id: 'x' }, { type: 'team' }, { status: null }, { created_at: '2026-11-30' }, { member_count: '1' }, { member_count: undefined }, { subscription: undefined },
    { plan: plan({ status: 'other' }) }, { plan: plan({ key: null }) }, { plan: plan({ key: 'gold' }) }, { plan: plan({ billing_health: 'fine' }) }, { subscription: { ...subscription, other_count: null } }]) assert.throws(() => read(changes), JSON.stringify(changes))
  assert.throws(() => parseAccounts({ environment: 'staging', items: [], next_cursor: null }))
  assert.throws(() => parseAccounts({ environment: 'live', items: [] }))
  assert.equal(parseAccountDetail(detail()).usage_periods[0].quota_milli, 1)
  for (const changes of [{ usage_unit: 'credit' }, { members_by_status: { active: 1, suspended: 0 } }, { research_jobs: null }, { usage_periods: null }]) assert.throws(() => parseAccountDetail(detail(changes)))
})

test('only an internal plan that ends in less than 30 days is announced', () => {
  const now = '2026-12-22T09:00:00Z', ends = (valid_until: string | null, key = 'internal') => internalPlanEnd(read({ plan: plan({ key, valid_until }) }), now)
  assert.equal(ends('2027-01-20T09:00:00Z'), '2027-01-20T09:00:00Z')
  assert.deepEqual([ends('2027-01-22T09:00:00Z'), ends('2026-12-21T09:00:00Z'), ends(null), ends('2027-01-20T09:00:00Z', 'pro')], [null, null, null, null])
})

test('credits come from thousandths, and a zero that was served is a zero', () => {
  assert.deepEqual([0, 1, 3100, 1_400_000, 12_345_678].map(credits), ['0', '0.001', '3.1', '1,400', '12,345.678'])
  assert.deepEqual([planLabel('pro', 'stripe'), planLabel('internal', 'admin'), planLabel(null, 'admin'), planLabel('gold', 'shop'), planLabel('pro', null)], ['Pro, Stripe', 'Internal, Admin', 'No plan recorded', 'gold, shop', 'Pro'])
  assert.deepEqual([metricName('research_units'), metricName('tokens')], [{ text: 'Research credits', code: false }, { text: 'tokens', code: true }])
})

test('the last closed month waits one hour after the month ends', () => {
  assert.deepEqual(['2026-12-22T09:00:00Z', '2027-01-01T00:30:00Z', '2027-01-01T01:00:00Z', '2026-03-31T23:59:00Z'].map(now => lastClosedMonth(new Date(now))), ['2026-11', '2026-11', '2026-12', '2026-02'])
  assert.deepEqual(monthsUpTo('2027-02', 4), ['2027-02', '2027-01', '2026-12', '2026-11'])
  assert.equal(monthName('2026-11'), 'Nov 2026')
})

const ASKED = ['2026-12', '2026-11', '2026-10']

test('without the groups of the customers no row of movements or quotas goes on', () => {
  for (const missing of [{ customers: undefined }, { customer_months: undefined }, { small_group_threshold: undefined }, { small_group_threshold: null }, { small_group_threshold: '10' }]) {
    const read = parseMonthlyUsage(usage(missing), ASKED)
    assert.equal(read.grouped, null)
    assert.equal(read.caps.length, 1)
  }
})

test('every month has to say what happened to its customer use', () => {
  const read = parseMonthlyUsage(usage(), ASKED)
  assert.deepEqual(read.grouped?.months.map(({ month, status }) => `${month} ${status}`), ['2026-12 not_closed', '2026-11 available', '2026-10 too_few_accounts'])
  const [first, second, third] = usage().customer_months, [row] = usage().customers
  for (const changes of [{ customer_months: [second, third] }, { customer_months: [{ ...first, status: 'new' }, second, third] }, { customers: [] }, { customers: [row, { ...row, month: '2026-10' }] }, { customer_months: [first, first, second, third] },
    { customers: [{ ...row, consumed_milli: null }] }, { unit: 'credit' }, { pricing: {} }, { internal_caps: null }]) assert.throws(() => parseMonthlyUsage(usage(changes), ASKED), JSON.stringify(changes))
})

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

let answer: () => Response
let calls: string[]
beforeEach(() => {
  calls = []
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date('2026-12-22T09:02:00Z') })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/v1/admin/me') return Response.json({ user_id: ID, permissions: ['backoffice.access'] })
    calls.push(url.pathname + url.search)
    return answer()
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); window.history.replaceState(null, '', '/') })

const refuse = (status: number, body = 'private text', headers?: Record<string, string>) => () => Response.json({ detail: body }, { status, headers })
const text = () => document.body.textContent ?? ''
const list = async (query: Record<string, string | string[]> = {}) => {
  window.history.replaceState(null, '', `/customers?${new URLSearchParams(Object.entries(query).flatMap(([key, value]) => [value].flat().map(item => [key, item])))}`)
  return render(await AccountsPage({ searchParams: Promise.resolve(query) }))
}
const open = async (id = ID) => render(await AccountPage({ params: Promise.resolve({ id }) }))
const use = async (query: Record<string, string> = {}) => {
  window.history.replaceState(null, '', `/customers/usage?${new URLSearchParams(query)}`)
  return render(await UsagePage({ searchParams: Promise.resolve(query) }))
}
const accounts = (items: object[], more: object = {}) => () => Response.json({ environment: 'live', items, next_cursor: null, ...more })
const RECORDED = 'Opening this account was recorded.'

test('the list says what is on record, without identity and with its warning', async () => {
  answer = accounts([account({ email: 'someone@example.invalid', plan: plan({ status: 'none', key: null, source: null, valid_until: null, billing_health: null }), subscription: { ...subscription, status: 'new_word' } })])
  await list()
  expect(calls).toEqual(['/v1/admin/accounts?limit=50'])
  const row = within(screen.getAllByRole('row')[1])
  for (const word of ['3f0c2b1a…3a4b', 'Personal', 'Active', 'No plan set', 'See subscription', 'Not verified']) expect(row.getByText(word)).toBeTruthy()
  expect(text()).toContain('The plan is a grant on record. It does not prove access.')
  expect(text()).not.toMatch(/example\.invalid|Free|new_word|test data/)
})

test('an open row reads nothing, and only its link opens the account', async () => {
  answer = accounts([account({ plan: plan({ key: 'internal', source: 'admin', valid_until: '2027-01-17T10:39:00Z', billing_health: null, billing_confirmed_at: null }), subscription: { ...subscription, status: 'new_word' } })], { environment: 'test' })
  await list({ selected: ID })
  const panel = within(screen.getByRole('complementary', { name: 'Detail' }))
  expect(panel.getByText('Internal plan ends in 26 d')).toBeTruthy()
  expect(panel.getByText('Opening an account is recorded.')).toBeTruthy()
  expect(panel.getByText('new_word')).toBeTruthy()
  expect(panel.getByRole('link', { name: 'Open account' }).getAttribute('href')).toBe(`/customers/${ID}`)
  expect(panel.queryByText('Billing confirmed')).toBeNull()
  expect(text()).toContain('Billing shown here is Stripe test data.')
  expect(calls).toHaveLength(1)
})

// The word of the state in each line of the list.
const states = () => screen.getAllByRole('row').slice(1).map(row => within(row).getAllByRole('gridcell')[1].textContent)

test('a closing account says that its deletion was asked for, in the panel and on its page', async () => {
  const words = 'Deletion requested. The person can keep the account until we begin to erase it. The date is not shown here.'
  for (const [status, name, asked] of [['closing', 'Closing', true], ['suspended', 'Suspended', false], ['active', 'Active', false]] as const) {
    answer = accounts([account({ status })])
    await list({ selected: ID })
    expect(states()).toEqual([name])
    expect(text().includes(words)).toBe(asked)
    cleanup()
    answer = () => Response.json(detail({ account: account({ status }) }))
    await open()
    expect(text().includes(words)).toBe(asked)
    expect(within(screen.getByRole('banner')).queryByText(name) !== null).toBe(status !== 'active')
    cleanup()
  }
})

test('a new account state does not break the list or the account', async () => {
  answer = accounts([account({ status: 'new_word' }), account({ account_id: ADMIN })])
  await list({ selected: ID })
  expect(states()).toEqual(['Not verified', 'Active'])
  expect(within(screen.getByRole('complementary', { name: 'Detail' })).getByText('State served').nextElementSibling?.textContent).toBe('new_word')
  cleanup()
  answer = () => Response.json(detail({ account: account({ status: 'new_word' }) }))
  await open()
  expect(screen.getByText('State not verified')).toBeTruthy()
  expect(text()).toContain(RECORDED)
})

test('a plan without an end says so, with an empty end or the year 9999', async () => {
  for (const [valid_until, words] of [[null, 'No end date'], ['9999-12-31T00:00:00+00:00', 'No end date'], ['2027-06-01T00:00:00Z', 'Jun 1, 2027, 00:00 UTC']] as const) {
    const internal = account({ plan: plan({ key: 'internal', source: 'admin', valid_until, billing_health: null, billing_confirmed_at: null }) })
    answer = accounts([internal])
    await list({ selected: ID })
    const said = () => screen.getAllByText('Valid until').map(label => label.nextElementSibling?.textContent)
    expect(said()).toEqual([words])
    expect(text()).not.toMatch(/9999|Internal plan ends/)
    cleanup()
    answer = () => Response.json(detail({ account: internal }))
    await open()
    expect(said()).toEqual([words])
    expect(text()).not.toMatch(/9999|Internal plan ends/)
    cleanup()
  }
})

test('the filters and the page go to the backend, and an unknown one is refused before it', async () => {
  answer = accounts([])
  await list({ status: 'closed', type: 'personal', cursor: ['a', 'b'] })
  expect(calls).toEqual(['/v1/admin/accounts?status=closed&type=personal&cursor=b&limit=50'])
  expect(text()).toContain('This page is past the end')
  cleanup()
  await list({ status: 'closed' })
  expect(text()).toContain('No account matchesNo account has this state and type.Clear filters')
  cleanup()
  await list()
  expect(text()).toContain('No accountsThe backend returned no account.')
  calls = []
  cleanup()
  await list({ status: 'closing' })
  expect(screen.getByLabelText<HTMLSelectElement>('State').value).toBe('closing')
  expect(calls).toEqual(['/v1/admin/accounts?status=closing&limit=50'])
  calls = []
  for (const query of [{ status: 'open' }, { status: ['active', 'closed'] }, { type: 'team' }] as Record<string, string | string[]>[]) {
    cleanup()
    await list(query)
    expect(text()).toMatch(/These filters can’t be used(?:State|Type) (?:must be one of|was sent more than once)/)
    expect(text()).not.toContain('No accounts')
  }
  expect(calls).toEqual([])
})

test('each failure of the list has its own words', async () => {
  for (const [response, words, query] of [
    [refuse(404, 'Not Found'), 'Not on this backend yet'], [refuse(403), "You can’t open this pageAsk the owner for this permission.GET /v1/admin/accounts"], [refuse(503), 'Accounts could not be read'],
    [() => Response.json({ items: [] }), 'The answer could not be read'], [refuse(422, 'Invalid cursor'), "These filters can’t be usedInvalid cursor", { cursor: 'gone' }],
    [refuse(429), 'Wait a minute'], [refuse(429, 'x', { 'Retry-After': '1' }), 'Wait 1 second'],
  ] as const) {
    answer = response
    await list(query)
    expect(text()).toContain(words)
    expect(text()).not.toMatch(/private text|No accounts/)
    cleanup()
  }
})

test('after a wait the list is read again once, and an account never by itself', async () => {
  answer = refuse(429, 'x', { 'Retry-After': '40' })
  const page = await list()
  const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Try again' })
  expect(button().disabled).toBe(true)
  act(() => { vi.advanceTimersByTime(39_000) })
  expect(router.refresh).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(1_000) })
  expect(router.refresh).toHaveBeenCalledTimes(1)
  page.rerender(await AccountsPage({ searchParams: Promise.resolve({}) }))
  expect(button().disabled).toBe(true)
  expect(text()).toContain('Wait 40 seconds')
  act(() => { vi.advanceTimersByTime(100_000) })
  expect(router.refresh).toHaveBeenCalledTimes(1)
  expect(text()).toContain('You can try again')
  expect(text()).not.toContain('Wait 40 seconds')
  expect(button().disabled).toBe(false)
  cleanup()
  router.refresh.mockClear()
  await open()
  act(() => { vi.advanceTimersByTime(100_000) })
  expect(router.refresh).not.toHaveBeenCalled()
  fireEvent.click(button())
  expect(router.refresh).toHaveBeenCalledTimes(1)
})

test('one visit reads the account once and says that it was recorded', async () => {
  answer = () => Response.json(detail({ account: account({ status: 'suspended' }) }))
  await open()
  expect(calls).toEqual([`/v1/admin/accounts/${ID}`])
  expect(accountRoute).not.toHaveProperty('generateMetadata')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Account 3f0c2b1a…3a4b')
  for (const words of [RECORDED, 'Suspended', 'The plan is a grant on record. It does not prove access.', 'Current members only, by the state of each user.', 'All time. Research jobs only.', '0.001', 'Pro, Stripe']) expect(text()).toContain(words)
  expect(text()).not.toContain('Older periods may exist.')
  cleanup()
  answer = () => Response.json(detail({ usage_periods: Array.from({ length: 12 }, () => period) }))
  await open()
  expect(text()).toContain('Older periods may exist.')
  cleanup()
  answer = () => Response.json(detail({ usage_periods: [] }))
  await open()
  expect(text()).toContain('No usage period recorded.')
})

test('a second metric of an account is named in the header of its column', async () => {
  const large = { ...period, quota_milli: 9_999_999_999, reserved_milli: 9_999_999_999, consumed_milli: 9_999_999_999 }
  answer = () => Response.json(detail({ usage_periods: [large, { ...large, metric: 'model_minutes' }] }))
  await open()
  const table = within(screen.getByRole('region', { name: 'Usage' })).getByRole('table')
  expect(within(table).getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Period, UTC', 'Plan, metric', 'Quota', 'Reserved', 'Consumed'])
  expect(within(table).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[0].textContent)).toEqual(['Pro, Stripe, Research credits', 'Pro, Stripe, model_minutes'])
  expect(within(table).getAllByText('9,999,999.999').length).toBeGreaterThan(3)
  // The plan takes what the others leave, and an amount has the width that it has in the usage of every account.
  const widths = [...table.querySelectorAll('col')].map(col => col.style.width || col.style.getPropertyValue('--width'))
  expect(widths).toEqual(['168px', '', '134', '134', '104'])
  cleanup()
  answer = () => Response.json(detail())
  await open()
  expect(screen.getByRole('columnheader', { name: 'Plan' })).toBeTruthy()
})

test('without filters, a refusal does not offer to clear them', async () => {
  answer = refuse(400)
  await list()
  expect(text()).toContain('Accounts could not be readThe backend refused what was asked.')
  expect(screen.queryByRole('link', { name: 'Clear filters' })).toBeNull()
})

test('the visit is only called recorded when the backend proves it', async () => {
  for (const [response, words, recorded] of [
    [refuse(404, 'Account not found'), 'Account not found', true], [refuse(404, 'Not Found'), 'Not on this backend yet', false], [refuse(403), "You can’t open this page", false],
    [refuse(429), 'Wait a minute', false], [refuse(503), "Account could not be readWe don't know if this visit was recorded.", false],
  ] as const) {
    answer = response
    await open()
    expect(text()).toContain(words)
    expect(text().includes(RECORDED)).toBe(recorded)
    cleanup()
  }
  calls = []
  await open('not-an-id')
  expect(text()).toContain('Account not foundNo account has this identifier.See accounts')
  expect(calls).toEqual([])
})

test('the usage asks for closed months and names what each one shows', async () => {
  answer = () => Response.json(usage())
  await use({ to: '2026-12', months: '3' })
  expect(calls).toEqual(['/v1/admin/usage/monthly?to_month=2026-12&months=3'])
  const section = (name: string) => within(screen.getByRole('region', { name }))
  const customers = section('Customers')
  expect(customers.getByText('Not closed yet. Customer use is shown after the month ends.')).toBeTruthy()
  expect(customers.getByText('Fewer than 12 customer accounts. Not shown.')).toBeTruthy()
  expect(customers.getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell').slice(1, 3).map(cell => cell.textContent))).toEqual([['No plan recorded', '14'], ['Other', '13']])
  expect(text()).toContain('Plans under 12 accounts are added up in Other')
  expect(text()).toContain('Credits, not money. Provisional pricing.')
  const caps = section('Internal caps')
  expect(caps.getAllByText('Not configured')).toHaveLength(6)
  expect(caps.getByText('and 2 more')).toBeTruthy()
  // Reserved and consumed are never added up.
  expect(text()).not.toContain('7.3')
})

test('work settled later is its own amount, and one not counted yet is not zero', async () => {
  const months = (late: number | null) => usage().customer_months.map(month => ({ ...month, late_consumed_milli: month.status === 'available' ? late : null }))
  const answers = (late: number | null) => () => Response.json(usage({ customer_months: months(late), late_counted_until: '2026-12-01T00:00:00Z' }))
  const said = () => { const words = screen.getByRole('region', { name: 'Customers' }).textContent!; cleanup(); return words }
  const asked = { to: '2026-12', months: '3' }
  answer = answers(1500)
  await use(asked)
  const counted = said()
  expect(counted).toMatch(/Dec 2026Not closed yet\..*Nov 2026Settled later: 1\.5Oct 2026Fewer than/)
  expect(counted).toContain('Work settled after the month ends is in no plan above, and is counted up to Dec 1, 2026.')
  answer = answers(0)
  await use(asked)
  expect(said()).toContain('Nov 2026Settled later: 0')
  answer = answers(null)
  await use(asked)
  expect(said()).toContain('Nov 2026Settled later: Not counted yet')
  answer = () => Response.json(usage())
  await use(asked)
  expect(text()).toContain('Work settled after the month ends is not included.')
  expect(text()).not.toContain('Settled later')
  assert.throws(() => parseMonthlyUsage(usage({ customer_months: months(-1) }), ASKED))
})

test('a second metric is named beside the plan of its line, at every width', async () => {
  const twice = <Row extends { metric: string }>(rows: Row[]) => rows.flatMap(row => [row, { ...row, metric: 'model_minutes' }])
  const { customer_months, customers, movements, quotas } = usage()
  answer = () => Response.json(usage({ customer_months: twice(customer_months), customers: twice(customers), movements: twice(movements), quotas: twice(quotas) }))
  await use({ to: '2026-12', months: '3' })
  const plans = (name: string) => within(within(screen.getByRole('region', { name })).getAllByRole('table')[0]).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[0].textContent)
  expect(screen.queryByRole('columnheader', { name: 'Metric' })).toBeNull()
  expect(plans('Customers')).toEqual(['No plan recorded, Research credits', 'No plan recorded, model_minutes', 'Other, Research credits', 'Other, model_minutes'])
  for (const name of ['Company work', 'Company quotas']) expect(plans(name)).toEqual(['Internal, Admin, Research credits', 'Internal, Admin, model_minutes'])
})

test('by default the last three closed months are asked for, also in the first hour of a month', async () => {
  answer = refuse(503)
  await use()
  vi.setSystemTime(new Date('2027-01-01T00:59:00Z'))
  await use()
  vi.setSystemTime(new Date('2027-01-01T01:00:00Z'))
  await use()
  expect(calls).toEqual(['2026-11', '2026-11', '2026-12'].map(month => `/v1/admin/usage/monthly?to_month=${month}&months=3`))
})

test('a backend that does not group the customers only shows the caps', async () => {
  const [cap] = usage().internal_caps
  answer = () => Response.json(usage({ customers: undefined, internal_caps: [{ ...cap, by_admin: undefined, by_admin_omitted: undefined }] }))
  await use({ to: '2026-11', months: '1' })
  expect(screen.getAllByText('Not on this backend yet')).toHaveLength(4)
  expect(text()).not.toMatch(/Research credits|Internal, Admin/)
  expect(screen.getByText('500')).toBeTruthy()
})

test('months that cannot be asked for are refused before the backend', async () => {
  for (const query of [{ to: '2026-13' }, { months: '13' }, { months: '0' }, { to: '2000-01', months: '3' }] as Record<string, string>[]) { await use(query); expect(text()).toContain("These filters can’t be used"); cleanup() }
  expect(calls).toEqual([])
})

test('a new month is read only when it is whole', async () => {
  answer = () => Response.json(usage({ customer_months: [usage().customer_months[1]], quotas: [], movements: [] }))
  await use({ to: '2026-11', months: '1' })
  expect(text()).toContain('No company work recorded in these months.')
  expect(text()).toContain('No company quota period starts in these months.')
  const field = screen.getByLabelText('Final month')
  fireEvent.change(field, { target: { value: '0202-10' } })
  act(() => { vi.advanceTimersByTime(1000) })
  expect(router.replace).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: '2026-10' } })
  act(() => { vi.advanceTimersByTime(1000) })
  expect(router.replace.mock.calls.map(([href]) => href)).toEqual(['/customers/usage?months=1&to=2026-10'])
})
