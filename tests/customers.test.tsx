// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AccountPage from '@/app/(admin)/customers/[id]/page'
import * as accountRoute from '@/app/(admin)/customers/[id]/page'
import AccountsPage from '@/app/(admin)/customers/(list)/page'
import UsagePage from '@/app/(admin)/customers/usage/page'
import { billingText, metricName, parseAccountDetail, parseAccounts, payerText, planText, sourceName, sourceText, stateText, subscriptionText, teamPlanEnd, type Account } from '@/lib/customers/accounts'
import { credits, lastClosedMonth, monthName, monthsUpTo, parseMonthlyUsage, USAGE_REQUESTS } from '@/lib/customers/usage'

// Answers of the accounts and of the monthly usage, as the backend contract writes them.

const ID = '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const ADMIN = '7be1920a-0b1d-4e6f-9a54-6c1d2e3f4a5b'

const plan = (changes: object = {}) => ({ status: 'selected', key: 'pro', label: 'Pro', paid: true, payer: 'customer', source: 'stripe', valid_until: '2027-06-01T00:00:00Z', observed_at: '2026-12-21T04:10:00Z', billing_health: 'current', billing_confirmed_at: '2026-12-21T04:10:00Z', ...changes })
/** What a plan of the team has, and an account without a plan. */
const team = { key: 'internal', label: 'Internal', payer: 'internal', source: 'admin', billing_health: null, billing_confirmed_at: null }
const noPlan = { key: null, label: null, paid: null, payer: null, source: null, valid_until: null, billing_health: null }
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
  internal_caps: [{ month: '2026-11', team_milli: 500_000, per_admin_milli: 200_000, committed_milli: 3600, policy_version: 'v1', by_admin: [{ user_id: ADMIN, committed_milli: 3600 }], by_admin_omitted: 0, by_admin_next_cursor: null }],
  ...changes,
})

const read = (changes: object): Account => parseAccounts({ environment: 'live', items: [account(changes)], next_cursor: null }).items[0]

test('each billing health has its own words and none of them is about health', () => {
  const words = ['current', 'degraded', 'expired', 'not_confirmed', 'unavailable'].map(billing_health => billingText(read({ plan: plan({ billing_health }) })))
  assert.deepEqual(words, ['Recently confirmed', 'Confirmation is old', 'Confirmation expired', 'Never confirmed', null])
  assert.equal(billingText(read({ plan: plan({ billing_health: null }) })), null)
  assert.equal(billingText(read({ plan: plan({ source: 'admin', billing_health: null }) })), 'Set by an admin')
})

test('no plan is never the name of one, and an undecided one is not verified', () => {
  const none = read({ plan: plan({ ...noPlan, status: 'none' }) })
  assert.deepEqual([planText(none.plan), sourceText(none.plan), billingText(none), billingText({ ...none, subscription: null })], ['No plan set', 'None', 'See subscription', 'None'])
  for (const status of ['ambiguous', 'not_configured']) {
    const undecided = read({ plan: plan({ ...noPlan, status }) })
    assert.deepEqual([planText(undecided.plan), sourceText(undecided.plan), billingText(undecided), payerText(undecided.plan)], [null, null, null, null])
  }
})

test('the backend says what a plan is called and who pays for it, whatever the plan', () => {
  const said = (changes: object) => { const own = read({ plan: plan(changes) }).plan; return [planText(own), payerText(own)] }
  assert.deepEqual([said({}), said({ key: 'student 2', label: 'Student, yearly' }), said({ ...team, key: 'partner', label: 'Partner' }), said({ ...team, key: 'platform', label: 'Automatic tests', payer: 'platform' }), said({ key: 'open', label: 'Open', paid: false })],
    [['Pro', 'Customer'], ['Student, yearly', 'Customer'], ['Partner', 'Team'], ['Automatic tests', 'Company'], ['Open', 'Nobody']])
  // The plan of an account without a grant: nothing was bought and nobody gave it.
  const given = read({ plan: plan({ key: 'open', label: 'Open', paid: false, source: 'default', valid_until: null, observed_at: null, billing_health: null, billing_confirmed_at: null }) })
  assert.deepEqual([planText(given.plan), sourceText(given.plan), billingText(given), billingText({ ...given, subscription: null })], ['Open', 'Default', 'See subscription', 'None'])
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
    { plan: plan({ status: 'other' }) }, { plan: plan({ key: null }) }, { plan: plan({ label: null }) }, { plan: plan({ paid: null }) }, { plan: plan({ payer: 'other' }) }, { plan: plan({ source: 'other' }) }, { plan: plan({ billing_health: 'fine' }) }, { subscription: { ...subscription, other_count: null } }]) assert.throws(() => read(changes), JSON.stringify(changes))
  // A backend before the names of the plans: nothing is guessed in their place.
  for (const missing of ['label', 'paid', 'payer']) for (const own of [plan(), plan({ ...noPlan, status: 'none' })]) assert.throws(() => read({ plan: { ...own, [missing]: undefined } }), missing)
  assert.throws(() => parseAccounts({ environment: 'staging', items: [], next_cursor: null }))
  assert.throws(() => parseAccounts({ environment: 'live', items: [] }))
  assert.equal(parseAccountDetail(detail()).usage_periods[0].quota_milli, 1)
  for (const changes of [{ usage_unit: 'credit' }, { members_by_status: { active: 1, suspended: 0 } }, { research_jobs: null }, { usage_periods: null }]) assert.throws(() => parseAccountDetail(detail(changes)))
})

test('only a plan that the team pays for, and that ends in less than 30 days, is announced', () => {
  const now = '2026-12-22T09:00:00Z', near = '2027-01-20T09:00:00Z', ends = (valid_until: string | null, changes: object = team) => teamPlanEnd(read({ plan: plan({ ...changes, valid_until }) }), now)
  assert.equal(ends(near), near)
  assert.deepEqual([ends('2027-01-22T09:00:00Z'), ends('2026-12-21T09:00:00Z'), ends(null), ends('9999-12-31T00:00:00Z')], [null, null, null, null])
  // Who pays decides, never the name: not even the name of the team's plan.
  assert.equal(ends(near, { ...team, key: 'partner', label: 'Partner' }), near)
  assert.deepEqual([ends(near, {}), ends(near, { ...team, payer: 'platform' }), ends(near, { ...team, payer: 'customer' }), ends(near, { ...team, status: 'ambiguous' })], [null, null, null, null])
})

test('credits come from thousandths, and a zero that was served is a zero', () => {
  assert.deepEqual([0, 1, 3100, 1_400_000, 12_345_678].map(credits), ['0', '0.001', '3.1', '1,400', '12,345.678'])
  assert.deepEqual(['stripe', 'admin', 'default', 'shop'].map(sourceName), ['Stripe', 'Admin', 'Default', 'shop'])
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
    { customers: [{ ...row, consumed_milli: null }] }, { unit: 'credit' }, { pricing: {} }, { internal_caps: null },
    ...['by_admin', 'by_admin_omitted', 'by_admin_next_cursor'].map(missing => ({ internal_caps: [{ ...usage().internal_caps[0], [missing]: undefined }] }))]) assert.throws(() => parseMonthlyUsage(usage(changes), ASKED), JSON.stringify(changes))
})

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

let answer: (url: URL) => Response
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
    return answer(url)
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
  answer = accounts([account({ email: 'someone@example.invalid', plan: plan({ ...noPlan, status: 'none' }), subscription: { ...subscription, status: 'new_word' } })])
  await list()
  expect(calls).toEqual(['/v1/admin/accounts?limit=50'])
  const row = within(screen.getAllByRole('row')[1])
  for (const word of ['3f0c2b1a…3a4b', 'Personal', 'Active', 'No plan set', 'See subscription', 'Not verified']) expect(row.getByText(word)).toBeTruthy()
  expect(text()).toContain('The plan on record does not prove access.')
  expect(text()).not.toMatch(/example\.invalid|Free|new_word|test data/)
})

test('an open row reads nothing, and only its link opens the account', async () => {
  answer = accounts([account({ plan: plan({ ...team, valid_until: '2027-01-17T10:39:00Z' }), subscription: { ...subscription, status: 'new_word' } })], { environment: 'test' })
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
    const internal = account({ plan: plan({ ...team, valid_until }) })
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

test('a plan that this page never saw shows its name, its key and who pays', async () => {
  const student = account({ plan: plan({ key: 'student_yearly', label: 'Student, yearly' }) })
  answer = accounts([student, account({ account_id: ADMIN })])
  await list({ selected: ID })
  const cells = () => screen.getAllByRole('row').slice(1).map(row => within(row).getAllByRole('gridcell')[2].textContent)
  expect(cells()).toEqual(['Student, yearly', 'Pro'])
  const fact = (label: string) => screen.getByText(label).nextElementSibling?.textContent
  expect([fact('Plan key'), fact('Paid by'), fact('Source')]).toEqual(['student_yearly', 'Customer', 'Stripe'])
  cleanup()
  answer = () => Response.json(detail({ account: student, usage_periods: [{ ...period, plan_key: 'student_yearly' }, { ...period, plan_key: null, plan_source: null }] }))
  await open()
  expect(text()).toContain('Student, yearly')
  const rows = within(screen.getByRole('region', { name: 'Usage' })).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[0].textContent)
  expect(rows).toEqual(['student_yearly, Stripe, Research credits', 'No plan recorded, Research credits'])
  expect(text()).not.toMatch(/Not verified|could not be read/)
})

test('the end of a plan is announced for the plans of the team, not for the ones of the company', async () => {
  const valid_until = '2027-01-17T10:39:00Z', company = plan({ ...team, key: 'platform', label: 'Automatic tests', payer: 'platform', valid_until }), partner = plan({ ...team, key: 'partner', label: 'Partner', valid_until })
  for (const [own, words, payer] of [[company, null, 'Company'], [partner, 'Partner plan ends in 26 d', 'Team']] as const) {
    answer = accounts([account({ plan: own })])
    await list({ selected: ID })
    expect(screen.getByText('Paid by').nextElementSibling?.textContent).toBe(payer)
    expect(text().includes('plan ends')).toBe(words !== null)
    if (words) expect(text()).toContain(words)
    cleanup()
    answer = () => Response.json(detail({ account: account({ plan: own }) }))
    await open()
    expect(text().includes('plan ends')).toBe(words !== null)
    cleanup()
  }
  const id = (last: number) => `${ID.slice(0, -1)}${last}`
  answer = accounts([1, 2, 3, 4].map(last => account({ account_id: id(last), plan: partner })).concat(account({ plan: company })))
  await list()
  expect(text()).toContain('4 plans paid by the team on this page end in under 30 days.')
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
  for (const words of [RECORDED, 'Suspended', 'The plan on record does not prove access.', 'Current members only, by the state of each user.', 'All time. Research jobs only.', '0.001', 'pro, Stripe']) expect(text()).toContain(words)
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
  expect(within(table).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell')[0].textContent)).toEqual(['pro, Stripe, Research credits', 'pro, Stripe, model_minutes'])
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
  expect(calls).toEqual(['/v1/admin/usage/monthly?to_month=2026-12&months=3&limit=100'])
  const section = (name: string) => within(screen.getByRole('region', { name }))
  const customers = section('Customers')
  expect(customers.getByText('Not closed yet. Customer use is shown after the month ends.')).toBeTruthy()
  expect(customers.getByText('Fewer than 12 customer accounts. Not shown.')).toBeTruthy()
  expect(customers.getAllByRole('row').slice(1).map(row => within(row).getAllByRole('cell').slice(1, 3).map(cell => cell.textContent))).toEqual([['No plan recorded', '14'], ['Other', '13']])
  expect(text()).toContain('Plans under 12 accounts are added up in Other')
  expect(text()).toContain('Credits, not money. Provisional pricing.')
  const caps = section('Internal caps')
  expect(caps.getAllByText('Not configured')).toHaveLength(6)
  expect(caps.getAllByRole('row').at(-1)?.textContent).toBe('Nov 2026Committed by admin 7be1920a, 3.6 of 200')
  expect(caps.queryByText(/not shown/)).toBeNull()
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
  for (const name of ['Company work', 'Company quotas']) expect(plans(name)).toEqual(['internal, Admin, Research credits', 'internal, Admin, model_minutes'])
})

test('each metric of a month has its own rows, its own state and its own late work', async () => {
  const other = 'model_minutes', errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const [named] = usage().customers, row = { ...named, plan_key: 'student', plan_source: 'stripe' }
  answer = () => Response.json(usage({
    customer_months: [
      { month: '2026-10', metric: other, status: 'available', late_consumed_milli: 0 }, { month: '2026-10', metric, status: 'too_few_accounts', late_consumed_milli: null },
      { month: '2026-11', metric: other, status: 'available', late_consumed_milli: null }, { month: '2026-11', metric, status: 'available', late_consumed_milli: 1500 },
    ],
    customers: [{ ...row, month: '2026-10', metric: other, consumed_milli: 7000 }, { ...row, metric: other, consumed_milli: 5000 }, { ...row, consumed_milli: 9000 }],
  }))
  await use({ to: '2026-11', months: '2' })
  const customers = within(screen.getByRole('region', { name: 'Customers' }))
  const lines = customers.getAllByRole('row').slice(1).map(row => [within(row).getByRole('rowheader').textContent, within(row).getAllByRole('cell')[0].textContent])
  expect(lines).toEqual([['Nov 2026', 'student, Stripe, model_minutes'], ['Nov 2026', 'student, Stripe, Research credits'], ['Oct 2026', 'student, Stripe, model_minutes']])
  expect(customers.getAllByRole('term').map(term => [term.textContent, term.nextElementSibling?.textContent])).toEqual([
    ['Nov 2026, model_minutes', 'Settled later: Not counted yet'], ['Nov 2026, Research credits', 'Settled later: 1.5'],
    ['Oct 2026, model_minutes', 'Settled later: 0'], ['Oct 2026, Research credits', 'Fewer than 12 customer accounts. Not shown.'],
  ])
  // No two lines have the same key.
  expect(errors).not.toHaveBeenCalled()
  errors.mockRestore()
  // The rows of one metric do not stand for the other one.
  assert.throws(() => parseMonthlyUsage(usage({ customer_months: [{ month: '2026-11', metric, status: 'available' }, { month: '2026-11', metric: other, status: 'available' }], customers: [named] }), ['2026-11']))
})

/** The admins of a month in pages of `size`, as the backend writes them: by user, the largest first in each page. */
const person = (index: number) => `${String(index).padStart(8, '0')}-0000-4000-8000-000000000000`
const pagesOf = (months: Record<string, number>, size: number, fail: (cursor: string) => Response | null = () => null) => (url: URL) => {
  const cursor = url.searchParams.get('cursor'), [asked, from] = cursor?.split('.') ?? []
  const refused = cursor && fail(cursor)
  if (refused) return refused
  return Response.json(usage({ internal_caps: Object.entries(months).map(([month, people]) => {
    const first = month === asked ? Number(from) : 0, last = Math.min(first + size, people)
    const page = Array.from({ length: last - first }, (_, index) => ({ user_id: person(first + index), committed_milli: (first + index + 1) * 1000 })).reverse()
    return { ...usage().internal_caps[0], month, by_admin: page, by_admin_omitted: people - page.length, by_admin_next_cursor: last < people ? `${month}.${last}` : null }
  }) }))
}
const admins = () => within(within(screen.getByRole('region', { name: 'Internal caps' })).getAllByRole('table')[1]).getAllByRole('row').slice(1).map(row => row.textContent!.replace('Committed by admin ', ': '))
const MONTHLY = '/v1/admin/usage/monthly?to_month=2026-12&months=3&limit=100'
const LARGER = 'An admin who is not shown may have a larger amount.'

test('every page of the list by admin is read, with the same months, and the largest amount goes first', async () => {
  answer = pagesOf({ '2026-10': 1, '2026-11': 3 }, 2)
  await use({ to: '2026-12', months: '3' })
  expect(calls).toEqual([MONTHLY, `${MONTHLY}&cursor=2026-11.2`])
  expect(admins()).toEqual(['Nov 2026: 00000002, 3 of 200', 'Nov 2026: 00000001, 2 of 200', 'Nov 2026: 00000000, 1 of 200', 'Oct 2026: 00000000, 1 of 200'])
  expect(text()).not.toMatch(/not shown|other admins|stops after/)
})

test('when a later page fails, what was read stays and the page says that admins are missing', async () => {
  for (const [failure, words] of [
    [refuse(503), `The other admins could not be read. ${LARGER}`], [refuse(422, 'Invalid cursor'), `The other admins could not be read. The backend refused what was asked. ${LARGER}`],
    [refuse(429, 'x', { 'Retry-After': '40' }), `The other admins could not be read. Wait 40 seconds. ${LARGER}`], [() => Response.json({}), 'The answer could not be read. The other admins.'],
    // The month of the cursor is not in the answer.
    [() => Response.json(usage({ internal_caps: [] })), 'The answer could not be read. The other admins.'],
  ] as const) {
    calls = []
    answer = pagesOf({ '2026-10': 3, '2026-11': 5 }, 2, cursor => cursor === '2026-11.4' ? failure() : null)
    await use({ to: '2026-12', months: '3' })
    // It stops there: the older month is not asked for either.
    expect(calls).toHaveLength(3)
    expect(text()).toContain(words)
    expect(text()).not.toContain('private text')
    expect(admins()).toEqual(['Nov 2026: 00000003, 4 of 200', 'Nov 2026: 00000002, 3 of 200', 'Nov 2026: 00000001, 2 of 200', 'Nov 2026: 00000000, 1 of 200', 'Nov 2026: and 1 more, not shown',
      'Oct 2026: 00000001, 2 of 200', 'Oct 2026: 00000000, 1 of 200', 'Oct 2026: and 1 more, not shown'])
    expect(screen.getByText('Not closed yet. Customer use is shown after the month ends.')).toBeTruthy()
    cleanup()
  }
  expect(router.refresh).not.toHaveBeenCalled()
  answer = pagesOf({ '2026-11': 3 }, 2, refuse(429, 'x', { 'Retry-After': '40' }))
  await use({ to: '2026-12', months: '3' })
  act(() => { vi.advanceTimersByTime(40_000) })
  expect(router.refresh).toHaveBeenCalledTimes(1)
})

test('one visit makes a limited number of requests, and says when that left admins out', async () => {
  answer = pagesOf({ '2026-11': USAGE_REQUESTS, '2026-10': 2 }, 1)
  await use({ to: '2026-12', months: '3' })
  expect(calls).toHaveLength(USAGE_REQUESTS)
  expect(admins()).toHaveLength(USAGE_REQUESTS + 2)
  expect(admins().at(-1)).toBe('Oct 2026: and 1 more, not shown')
  expect(text()).toContain(`The list by admin stops after ${USAGE_REQUESTS} requests. ${LARGER}`)
  cleanup()
  // A cursor that never ends does not hold the page.
  calls = []
  answer = () => Response.json(usage({ internal_caps: [{ ...usage().internal_caps[0], by_admin_next_cursor: 'same' }] }))
  await use({ to: '2026-12', months: '3' })
  expect(calls).toHaveLength(USAGE_REQUESTS)
  expect(admins()).toEqual(['Nov 2026: 7be1920a, 3.6 of 200'])
})

test('a backend without the pages of the list is not read as a whole list', async () => {
  answer = () => Response.json(usage({ internal_caps: [{ ...usage().internal_caps[0], by_admin_next_cursor: undefined }] }))
  await use({ to: '2026-12', months: '3' })
  expect(text()).toContain('The answer could not be read')
  expect(calls).toHaveLength(1)
})

test('by default the last three closed months are asked for, also in the first hour of a month', async () => {
  answer = refuse(503)
  await use()
  vi.setSystemTime(new Date('2027-01-01T00:59:00Z'))
  await use()
  vi.setSystemTime(new Date('2027-01-01T01:00:00Z'))
  await use()
  expect(calls).toEqual(['2026-11', '2026-11', '2026-12'].map(month => `/v1/admin/usage/monthly?to_month=${month}&months=3&limit=100`))
})

test('a backend that does not group the customers only shows the caps', async () => {
  answer = () => Response.json(usage({ customers: undefined }))
  await use({ to: '2026-11', months: '1' })
  expect(screen.getAllByText('Not on this backend yet')).toHaveLength(3)
  expect(text()).not.toMatch(/Research credits|internal, Admin/)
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
