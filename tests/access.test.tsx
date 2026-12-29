// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AdminsPage from '@/app/(admin)/access/admins/page'
import AuditLogPage from '@/app/(admin)/access/audit/page'
import PrivateAccessPage from '@/app/(admin)/access/private/page'
import { auditChips, auditRequest, eventName, findMore, hiddenNotes, parseAudit, reasonText, shortRoute, targetOf, type AuditItem } from '@/lib/access/audit'
import { fileName, readDraft, RESOURCE_TYPES } from '@/lib/access/resource'
import { brief, effectOf, endingNotices, ignoredRoles } from '@/lib/access/roles'
import { parseAccessRoles } from '@/lib/answers/access-roles'

// The three pages of access, with answers as the backend contract writes them.

const ME = '0d3f3c1e-52f3-4a0b-8a51-1f0a6e1d9c20'
const OTHER = '7be1920a-0b1d-4e6f-9a54-6c1d2e3f4a5b'
const ACCOUNT = '6ab3311b-aaaa-4bbb-8ccc-0123456714c2'
const NOW = new Date('2026-12-22T09:02:00Z')
const PRIVATE = 'private text of a source'

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const actor = (changes: object = {}) => ({ kind: 'human', user_id: ME, agent_issuer: null, agent_subject: null, work_key: null, mandate_ref: null, database_actor: null, ...changes })
const event = (name: string, changes: object = {}) => ({ id: id(1), created_at: '2026-12-22T08:52:00.123456Z', event: name, actor: actor(), subject_user_id: null, role_key: null, permission: null, reason: 'administrative_rbac', ...changes })
const audit = (items: object[], changes: object = {}) => ({ items, from: '2026-11-22T09:02:00Z', to: '2026-12-22T09:02:00Z', allowed_filter: 'writes', denied_filter: 'administrators', not_included: ['administrative_resource_access'], next_cursor: null, ...changes })
const item = (name: string, changes: object = {}): AuditItem => parseAudit(audit([event(name, changes)])).items[0]

const role = (key: string, changes: object = {}) => ({ key, version: 'v2', created_at: '2026-12-17T10:36:00Z', kind: 'administrator', permissions: ['backoffice.access', 'GET /v1/admin/accounts'], unknown_permissions: [], effective: true, ignored_reason: null, ...changes })
const grant = (number: number, changes: object = {}) => ({ id: id(number), user_id: ME, user_status: 'active', role_key: 'founder-admin', state: 'active', effective: true, valid_from: '2026-12-01T10:00:00Z', valid_until: '2027-06-01T10:00:00Z', revoked_at: null, ...changes })
const access = (roles: object[], grants: object[], changes: object = {}) => ({ evaluated_at: '2026-12-22T09:01:00Z', policy_version: 'v2', roles, grants, roles_truncated: false, grants_truncated: false, ...changes })

// ---------- the audit log, without a page

test('the ten events have their words and their target, and another one keeps its name', () => {
  const route = 'POST /v1/admin/analyst/data-ops/rebuild-jobs', named = { role_key: 'data-viewer', subject_user_id: OTHER }
  const read = ([name, changes]: readonly [string, object?]) => { const line = item(name, changes), target = targetOf(line); return [eventName(name), target.kind === 'text' ? target.text : target.kind === 'account' ? target.account : target.kind] }
  assert.deepEqual(([
    // The subject of a request is the person who asked, so it is not a target.
    ['access.denied', { permission: route, subject_user_id: ME }], ['access.allowed', { permission: route }], ['account.read', { reason: `account=${ACCOUNT}` }], ['ticker.read', { reason: 'ticker=BRK-B' }],
    ['role.created', { role_key: 'data-viewer' }], ['grant.created', named], ['grant.revoked', named], ['research.plan.provisioned', { subject_user_id: OTHER }], ['internal.plan.renewed', { subject_user_id: OTHER }], ['internal.plan.revoked', { subject_user_id: OTHER }],
    ['new.event', {}], ['access.denied', { subject_user_id: ME }],
  ] as const).map(read), [
    ['Request refused', route], ['Request allowed', route], ['Account page requested', ACCOUNT], ['Ticker data requested', 'BRK-B'], ['Role created', 'data-viewer'], ['Access granted', 'data-viewer to 7be1920a'], ['Access revoked', 'data-viewer from 7be1920a'],
    ['Plan set', '7be1920a'], ['Internal plan renewed', '7be1920a'], ['Internal plan removed', '7be1920a'], [null, 'not_recorded'], ['Request refused', 'not_recorded'],
  ])
})

test('the reason of a read has one form, and any other text is withheld', () => {
  for (const [name, reason] of [['account.read', PRIVATE], ['account.read', `account=${ACCOUNT} ${PRIVATE}`], ['ticker.read', PRIVATE]]) {
    const line = item(name, { reason })
    assert.deepEqual([targetOf(line).kind, reasonText(line)], ['not_readable', null])
  }
  assert.deepEqual([item('account.read', { reason: `account=${ACCOUNT}` }), item('ticker.read', { reason: 'ticker=BRK-B' })].map(reasonText), ['Account read', 'Ticker read'])
  assert.deepEqual(['administrative_rbac', 'agent_token:abc', 'For the lab review'].map(reason => reasonText(item('grant.created', { reason }))), ['Permission check', 'Agent token check', 'For the lab review'])
})

const JOB = 'dataops-9c41e07b-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const target = (changes: object = {}) => ({ job_id: null, ticker: null, region: null, exchange: null, domain: null, mode: null, scope: null, dry_run: null, tickers: null, ...changes })

test('a write says what it was about, and never that it was done', () => {
  const read = (changes: object | null | undefined, permission = 'POST /x') => { const line = item('write.requested', { permission, reason: PRIVATE, target: changes }), said = targetOf(line); return [said.kind === 'text' ? said.text : said.kind, reasonText(line)] }
  assert.equal(eventName('write.requested'), 'Write requested')
  assert.deepEqual([
    read(target({ ticker: 'MC.PA', region: 'eu', exchange: 'XPAR' }), 'POST /v1/admin/tickers/remove'), read(target({ tickers: 3, region: 'eu' }), 'POST /v1/admin/tickers/backfill-bulk'),
    read(target({ domain: 'market', scope: 'region', region: 'eu', dry_run: true }), 'POST /v1/admin/analyst/data-ops/rebuild-jobs'), read(target({ domain: 'market', scope: 'whole_domain', dry_run: false })), read(target({ job_id: JOB })),
    read(target()), read(null), read(undefined), read(target({ ticker: PRIVATE })), read(target({ dry_run: 'yes' })), read({ tickers: 1 }),
  ], [
    ['MC.PA', 'Ticker removal'], ['3 tickers', 'Onboarding'], ['Prices, Europe, dry run', 'Data job'], ['Prices, every active ticker', 'Administrative write'], ['job 9c41e07b…3a4b', 'Administrative write'],
    ['not_recorded', 'Administrative write'], ...Array(4).fill(['not_readable', 'Administrative write']), ['1 ticker', 'Administrative write'],
  ])
  assert.equal(item('access.denied').target, null)
  const permission = 'POST /v1/admin/ai-access/switches', turned = { ai_channel: 'connector', ai_kind: 'tool', ai_key: 'company_brief', on: false }
  assert.deepEqual(read(target(turned), permission), ['company brief off, Connected AIs', 'AI access'])
  for (const wrong of [{ ai_key: PRIVATE }, { ai_channel: 'email' }, { on: 'yes' }]) assert.deepEqual(read(target({ ...turned, ...wrong }), permission), ['not_readable', 'AI access'])
})

test('a decision about a cut history has its plan, and its own line has the typed reason', () => {
  const permission = 'POST /v1/admin/analyst/data-ops/history-restorations', digest = 'a'.repeat(64)
  const line = (changes: object) => item('write.requested', { permission, reason: PRIVATE, target: { job_id: JOB, ticker: 'AF.PA', plan_digest: digest, decision: 'approve', ...changes } })
  assert.deepEqual([targetOf(line({})), reasonText(line({}))], [{ kind: 'text', text: 'AF.PA, approve' }, 'History restoration'])
  for (const wrong of [{ decision: 'maybe' }, { plan_digest: 'A'.repeat(64) }, { plan_digest: PRIVATE }]) assert.deepEqual(targetOf(line(wrong)), { kind: 'not_readable' })
  assert.equal(eventName('history_restoration.decided'), 'Restoration decided')
  assert.equal(reasonText(item('history_restoration.decided', { permission, reason: 'Checked by hand.' })), 'Checked by hand.')
})

test('a line that cannot be read makes the whole answer malformed', () => {
  for (const changes of [{ id: 'x' }, { created_at: 'today' }, { event: null }, { actor: null }, { actor: actor({ kind: 'robot' }) }, { reason: null }, { permission: undefined }]) assert.throws(() => item('access.denied', changes), JSON.stringify(changes))
  // Text in the place of a word does not go on.
  assert.equal(item(PRIVATE).event, 'unknown')
  for (const changes of [{ from: null }, { next_cursor: undefined }, { denied_filter: 'some' }, { not_included: null }]) assert.throws(() => parseAudit(audit([], changes)))
})

test('each condition of the address reaches the backend with its own name', () => {
  const sent = (asked: Record<string, string>) => { const { input, invalid } = auditRequest(asked, NOW); assert.equal(invalid, null); return JSON.parse(JSON.stringify(input.query)) as object }
  const period = { from: '2026-11-22T09:02:00.000Z', to: '2026-12-22T09:02:00.000Z' }, usual = { ...period, allowed: 'writes', limit: 50 }
  assert.deepEqual(sent({}), usual)
  assert.deepEqual(sent({ event: 'grant.created', who: 'agents', reads: '1', actor: ME, agent: 'issuer/name', subject: OTHER, role: 'data-viewer', permission: 'GET /v1/admin/me' }),
    { ...usual, event: 'grant.created', actor_kind: 'agent', allowed: 'all', actor_user_id: ME, actor_agent: 'issuer/name', subject_user_id: OTHER, role_key: 'data-viewer', permission: 'GET /v1/admin/me' })
  assert.deepEqual(['people', 'operator'].map(who => (sent({ who }) as { actor_kind: string }).actor_kind), ['human', 'operator'])
  assert.deepEqual(['7', '90', '365'].map(days => (sent({ days }) as { from: string }).from.slice(0, 10)), ['2026-12-15', '2026-09-23', '2025-12-22'])
  // The last day is whole, with `days` or without it.
  for (const asked of [{ start: '2026-12-01', end: '2026-12-05' }, { days: 'custom', start: '2026-12-01', end: '2026-12-05' }] as Record<string, string>[]) assert.deepEqual(sent(asked), { ...usual, from: '2026-12-01T00:00:00.000Z', to: '2026-12-06T00:00:00.000Z' })
  // The pages after the first one keep its window.
  assert.deepEqual(sent({ days: '7', cursor: 'abc', from: '2026-11-01T00:00:00Z', to: '2026-12-01T00:00:00Z' }), { ...usual, from: '2026-11-01T00:00:00Z', to: '2026-12-01T00:00:00Z', cursor: 'abc' })
})

test('an address that makes no sense is refused with its reason', () => {
  const refused = (asked: Record<string, string | string[]>) => auditRequest(asked, NOW).invalid
  assert.equal(refused({ start: '2026-12-05', end: '2026-12-01' }), 'The first day is after the last day.')
  assert.equal(refused({ start: '2026-12-05' }), 'Choose the first and the last day.')
  assert.equal(refused({ start: '2026-02-30', end: '2026-03-01' }), 'Choose the first and the last day.')
  assert.equal(refused({ start: '2025-12-01', end: '2026-12-02' }), 'Choose 366 days or less.')
  assert.equal(refused({ start: '2025-12-01', end: '2026-12-01' }), null)
  for (const asked of [{ event: 'other' }, { who: 'me' }, { days: '31' }, { reads: 'yes' }, { from: '2026-01-01T00:00:00Z' }, { actor: [ME, OTHER] }, { days: ['7', '30'] }, { cursor: 'abc', from: '2026-01-01T00:00:00Z' }, { cursor: 'abc', to: '2026-01-01T00:00:00Z' }] as Record<string, string | string[]>[]) assert.ok(refused(asked), JSON.stringify(asked))
})

test('the links of a line only offer what the backend can filter by', () => {
  const links = (line: AuditItem) => findMore({ days: '7', event: 'access.denied', selected: 'x' }, line).map(({ label, href }) => `${label} ${href}`)
  assert.deepEqual(links(item('account.read', { reason: `account=${ACCOUNT}` })), [`Same person /access/audit?days=7&actor=${ME}`])
  assert.deepEqual(links(item('access.denied', { permission: 'GET /x', actor: actor({ kind: 'agent', user_id: null, agent_issuer: 'issuer', agent_subject: 'name' }) })), ['Same agent /access/audit?days=7&agent=issuer%2Fname', 'Same target /access/audit?days=7&permission=GET+%2Fx'])
  assert.deepEqual(links(item('grant.created', { role_key: 'data-viewer', subject_user_id: OTHER, actor: actor({ kind: 'operator', user_id: null, database_actor: 'login' }) })),
    ['All operator events /access/audit?days=7&who=operator', 'Same target /access/audit?days=7&role=data-viewer', `Same user /access/audit?days=7&subject=${OTHER}`])
  assert.deepEqual(links(item('internal.plan.renewed', { subject_user_id: OTHER })).slice(1), [`Same target /access/audit?days=7&subject=${OTHER}`])
  const chips = auditChips({ actor: ME, role: 'founder-admin', cursor: 'abc', from: 'x', to: 'y' })
  assert.deepEqual(chips.map(({ label, value, href }) => `${label} ${value} ${href}`), ['Person 0d3f3c1e /access/audit?role=founder-admin', `Target founder-admin /access/audit?actor=${ME}`])
})

test('what is hidden is said from the answer', () => {
  const said = (changes: object) => hiddenNotes(parseAudit(audit([], changes)))
  assert.deepEqual(said({}), ['Allowed reads are hidden.', 'Refusals of accounts that never had a role are hidden.', 'Private access is recorded apart and cannot be read here.'])
  assert.deepEqual(said({ allowed_filter: 'all', denied_filter: 'all', not_included: [] }), [])
  assert.equal(shortRoute('POST /v1/admin/analyst/data-ops/rebuild-jobs/{job_id}/retry'), 'POST …/rebuild-jobs/{job_id}/retry')
})

// ---------- grants and roles, without a page

test('a grant without effect says why, by the first cause that fits', () => {
  const roles = [role('old', { effective: false, ignored_reason: 'digest_mismatch' }), role('reader', { kind: 'research_reader', permissions: ['x'] }), role('narrow', { permissions: ['x'] }), role('founder-admin')]
  const effect = (changes: object) => { const answer = parseAccessRoles(access(roles, [grant(1, changes)])); return effectOf(answer.grants[0], answer.roles, false) }
  const off = (changes: object) => { const read = effect({ effective: false, ...changes }); return read.state === 'not_verified' ? read.cause : read.state }
  assert.deepEqual([off({ user_status: 'suspended', role_key: 'old' }), off({ user_status: 'deleted' }), off({ role_key: 'old' }), off({ role_key: 'reader' }), off({ role_key: 'absent' })],
    ['The user is suspended', 'The user is deleted', 'Its contents do not match its signature', 'Adds nothing to an administrator', 'Cause not known'])
  assert.deepEqual(effect({}), { state: 'in_effect', note: null })
  for (const role_key of ['reader', 'narrow']) assert.deepEqual(effect({ role_key }), { state: 'in_effect', note: 'Does not open the backoffice on its own' })
  for (const state of ['scheduled', 'expired', 'revoked']) assert.deepEqual(effect({ state, effective: false }), { state: 'none' })
})

test('a role that was not read does not turn into a grant that opens the backoffice', () => {
  const note = (administers: boolean | undefined, roles: object[], cut: boolean) => {
    const answer = parseAccessRoles(access(roles, [grant(1, { role_key: 'narrow', administers })])), effect = effectOf(answer.grants[0], answer.roles, cut)
    return effect.state === 'in_effect' ? effect.note : effect.state
  }
  const NO = 'Does not open the backoffice on its own', UNKNOWN = 'Not known if it opens the backoffice'
  assert.deepEqual([note(false, [], false), note(false, [], true), note(true, [], false), note(undefined, [], false)], [NO, UNKNOWN, UNKNOWN, UNKNOWN])
  // The role that was read decides, with or without a cut.
  for (const cut of [false, true]) {
    assert.equal(note(false, [role('narrow', { permissions: ['x'] })], cut), NO)
    assert.equal(note(true, [role('narrow', { missing_backoffice_access: true })], cut), NO)
    assert.equal(note(true, [role('narrow')], cut), null)
  }
})

test('the table has a short form of each effect, with the same meaning', () => {
  assert.deepEqual([
    'The user is suspended', 'The user is deleted', 'Adds nothing to an administrator', 'Written for another policy version', 'Its contents do not match its signature',
    'Has a permission this backend does not know', 'Its permissions could not be read', 'Does not open the backoffice on its own', 'Not known if it opens the backoffice',
    // Short enough already, and one that nobody wrote a short form for.
    'Cause not known', 'A new cause',
  ].map(brief), [
    'User suspended', 'User deleted', 'Adds nothing to an admin', 'Other policy version', 'Signature does not match',
    'Unknown permission', 'Permissions not readable', 'Not enough for the backoffice', 'In effect, role not read', 'Cause not known', 'A new cause',
  ])
})

test('each reason to ignore a role has its words', () => {
  const said = (ignored_reason: string) => { const answer = parseAccessRoles(access([role('old', { effective: false, ignored_reason })], [grant(1, { role_key: 'old', effective: false })])); const effect = effectOf(answer.grants[0], answer.roles, false); return 'cause' in effect ? effect.cause : null }
  assert.deepEqual(['policy_version_mismatch', 'digest_mismatch', 'unknown_permission', 'malformed'].map(said),
    ['Written for another policy version', 'Its contents do not match its signature', 'Has a permission this backend does not know', 'Its permissions could not be read'])
})

test('access that ends in under 30 days is announced, and nothing else is', () => {
  const said = (grants: object[], changes: object = {}) => endingNotices(parseAccessRoles(access([role('founder-admin')], grants, changes)), ME)
  const in29 = '2027-01-20T09:01:00Z', in31 = '2027-01-22T09:01:00Z'
  assert.deepEqual(said([grant(1, { valid_until: in29 }), grant(2, { user_id: OTHER, valid_until: in29 }), grant(3, { user_id: ACCOUNT, valid_until: in31 })]),
    ['Your access as founder-admin ends Jan 20, 2027, in\u00a029\u00a0d.', 'founder-admin for 7be1920a ends Jan 20, 2027, in\u00a029\u00a0d.'])
  // The last end of the same person and role counts.
  assert.deepEqual(said([grant(1, { valid_until: in29 }), grant(2, { valid_until: in31 })]), [])
  assert.deepEqual(said([grant(1, { state: 'expired', effective: false, valid_until: '2026-12-20T00:00:00Z' }), grant(2, { effective: false, valid_until: in29 })]), [])
  assert.deepEqual(said(['a', 'b', 'c', 'd'].map((role_key, index) => grant(index, { role_key, valid_until: in29 }))), ['4 grants end in under 30 days.'])
  assert.equal(said([grant(1)], { grants_truncated: true }), null)
})

test('an ignored role is announced only when a grant counts on it', () => {
  const said = (...states: string[]) => ignoredRoles(parseAccessRoles(access([role('old', { effective: false, ignored_reason: 'malformed' })], states.map((state, index) => grant(index, { role_key: 'old', state, effective: false })))))
  assert.deepEqual([said('expired'), said('active'), said('active', 'active', 'revoked')], [[], ['old is ignored by the backend. Its 1 active grant has no effect.'], ['old is ignored by the backend. Its 2 active grants have no effect.']])
})

// ---------- the form, without a page

test('the form is checked before anything is sent', () => {
  const errors = (changes: object) => { const read = readDraft({ type: 'research_experiment', id: 'exp-1', reason: 'why', ...changes }); return 'errors' in read ? read.errors : null }
  assert.equal(errors({}), null)
  assert.deepEqual(errors({ type: '', id: '', reason: '  ' }), { type: 'Choose a type.', id: 'Write the id.', reason: 'Write a reason.' })
  assert.deepEqual(errors({ id: 'a/b' }), { id: 'Use letters, digits, and _ . : - only.' })
  for (const type of ['ai_run', 'research_job', 'research_artifact']) { assert.deepEqual(errors({ type }), { id: 'This type uses a UUID.' }); assert.equal(errors({ type, id: ME.toUpperCase() }), null) }
  assert.deepEqual(errors({ reason: 'x'.repeat(501) }), { reason: 'Use 500 characters or fewer.' })
  assert.deepEqual(readDraft({ type: 'research_experiment', id: ' exp-1 ', reason: ' why ' }), { body: { resource_type: 'research_experiment', resource_id: 'exp-1', reason: 'why' } })
  assert.deepEqual(['attachment; filename="a b.zip"', "attachment; filename*=UTF-8''a%20b.zip", 'attachment; filename=a.zip', null].map(fileName), ['a b.zip', 'a b.zip', 'a.zip', null])
})

// ---------- the pages

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

let answer: () => Response | Promise<Response>
let calls: string[]
let bodies: string[]
let permissions: string[]
const OPEN = ['backoffice.access', 'administration.resource-access']
beforeEach(() => {
  calls = []; bodies = []; permissions = OPEN
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: NOW })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    if (typeof url === 'string') { calls.push(url); bodies.push(String(init?.body)); return answer() }
    if (url.pathname === '/v1/admin/me') return Response.json({ user_id: ME, permissions })
    calls.push(url.pathname + url.search)
    return answer()
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); window.history.replaceState(null, '', '/') })

const text = () => document.body.textContent ?? ''
const refuse = (status: number, headers?: Record<string, string>) => () => Response.json({ detail: PRIVATE }, { status, headers })
const show = async (path: string, page: (props: { searchParams: Promise<Record<string, string>> }) => Promise<React.ReactElement>, query: Record<string, string>) => {
  window.history.replaceState(null, '', `${path}?${new URLSearchParams(query)}`)
  return render(await page({ searchParams: Promise.resolve(query) }))
}
const log = (query: Record<string, string> = {}) => show('/access/audit', AuditLogPage, query)
const admins = (query: Record<string, string> = {}) => show('/access/admins', AdminsPage, query)
const panel = () => within(screen.getByRole('complementary', { name: 'Detail' }))

test('the log names people by their identifier and only the reader is You', async () => {
  answer = () => Response.json(audit([
    event('access.denied', { permission: 'GET /v1/admin/me' }), event('access.denied', { id: id(2), actor: actor({ user_id: OTHER }) }),
    event('grant.created', { id: id(3), created_at: '2026-12-21T16:22:00Z', role_key: 'data-viewer', subject_user_id: OTHER, reason: 'For the lab review', actor: actor({ kind: 'operator', user_id: null, database_actor: 'login' }) }),
    event('access.denied', { id: id(4), created_at: '2026-12-21T16:00:00Z', actor: actor({ kind: 'agent', user_id: null }) }),
  ]))
  await log()
  const rows = screen.getAllByRole('row').map(row => row.textContent ?? '')
  expect(rows.filter(row => row.includes('You'))).toHaveLength(1)
  for (const words of ['Dec 22, Tuesday', 'Dec 21, Monday', 'Person 7be1920a', 'login', 'data-viewer to 7be1920a', 'For the lab review', 'Agent Not recorded', 'Permission check', 'Allowed reads are hidden. Refusals of accounts that never had a role are hidden.']) expect(text()).toContain(words)
  // A refusal is not a failure.
  expect(document.querySelector('[data-mark="failed"], [data-status="failed"]')).toBeNull()
})

test('an open write leads to its job and its ticker', async () => {
  answer = () => Response.json(audit([event('write.requested', { permission: 'POST /v1/admin/analyst/data-ops/rebuild-jobs', reason: `note=${PRIVATE}`, target: target({ job_id: JOB, ticker: 'MC.PA', domain: 'market', dry_run: true }) }),
    event('write.requested', { id: id(2), reason: PRIVATE, target: target({ ticker: PRIVATE }) })]))
  await log({ selected: id(1) })
  expect(panel().getByRole('link', { name: 'MC.PA' }).getAttribute('href')).toBe('/tickers/MC.PA')
  expect(panel().getByRole('link', { name: '9c41e07b…3a4b' }).getAttribute('href')).toBe(`/data/jobs/${JOB}`)
  expect(panel().getByText('This shows that the write was requested, not that it was done.')).toBeTruthy()
  expect(screen.getAllByRole('row').find(row => row.textContent!.includes('MC.PA'))!.textContent).toContain('Write requestedPerson 0d3f3c1e YouPrices, MC.PA, dry runData job')
  expect(text()).not.toContain(PRIVATE)
  cleanup()
  await log({ selected: id(2) })
  expect(panel().getByText('Not readable')).toBeTruthy()
  expect(text()).not.toContain(PRIVATE)
})

test('an open decision shows the whole plan digest and what was typed', async () => {
  const permission = 'POST /v1/admin/analyst/data-ops/history-restorations', digest = 'a'.repeat(64)
  answer = () => Response.json(audit([event('history_restoration.decided', { permission, reason: 'Checked by hand.' }), event('write.requested', { id: id(2), permission, reason: 'note', target: target({ job_id: JOB, ticker: 'AF.PA', plan_digest: digest, decision: 'reject' }) })]))
  await log({ selected: id(2) })
  for (const words of [digest, 'Reject', 'History restoration']) expect(panel().getByText(words)).toBeTruthy()
  cleanup()
  await log({ selected: id(1) })
  expect(panel().getByText('Checked by hand.')).toBeTruthy()
  expect(panel().getByText(/This shows the decision, not that prices were restored/)).toBeTruthy()
})

test('an open line has the whole values, and a read of an account leads to it', async () => {
  answer = () => Response.json(audit([event('account.read', { reason: `account=${ACCOUNT}` }), event('access.allowed', { id: id(2), permission: 'POST /x' }), event('account.read', { id: id(3), reason: PRIVATE })]))
  await log({ selected: id(1) })
  expect(panel().getByRole('link', { name: '6ab3311b…14c2' }).getAttribute('href')).toBe(`/customers/${ACCOUNT}`)
  expect(panel().getByText(ME)).toBeTruthy()
  expect(panel().queryByText('Same target')).toBeNull()
  // The list has the target in its own column. The panel has the reason as it came.
  expect(screen.getAllByRole('row').find(row => row.textContent!.includes('account 6ab3311b'))!.textContent).toMatch(/Account read$/)
  expect(panel().getByText(`account=${ACCOUNT}`)).toBeTruthy()
  expect(text()).not.toContain(PRIVATE)
  cleanup()
  await log({ selected: id(2) })
  expect(panel().getByText('This shows that the request was allowed, not its result.')).toBeTruthy()
  cleanup()
  await log({ selected: id(3) })
  expect(panel().queryByRole('link', { name: /…/ })).toBeNull()
  expect(panel().getByText('Not readable')).toBeTruthy()
})

test('the next page keeps the window of the first one', async () => {
  answer = () => Response.json(audit([event('access.denied')], { next_cursor: 'next' }))
  await log({ days: '90' })
  const older = new URL(screen.getByRole('link', { name: /Older/ }).getAttribute('href') ?? '', 'https://x.invalid').searchParams
  expect(Object.fromEntries(older)).toEqual({ days: '90', cursor: 'next', from: '2026-11-22T09:02:00Z', to: '2026-12-22T09:02:00Z' })
  cleanup()
  calls = []
  await log(Object.fromEntries(older))
  const sent = new URL(calls[0], 'https://x.invalid').searchParams
  expect([sent.get('from'), sent.get('to'), sent.get('cursor')]).toEqual(['2026-11-22T09:02:00Z', '2026-12-22T09:02:00Z', 'next'])
})

test('no events, a refusal and a failure of the log have their own words', async () => {
  for (const [response, query, words] of [
    [() => Response.json(audit([])), {}, 'No events in this periodNothing matches these filters.'], [refuse(503), {}, 'Audit log could not be readA shorter period may work.'], [refuse(403), {}, "You can’t open this page"],
    [refuse(404), {}, 'Not on this backend yet'], [refuse(429, { 'Retry-After': '20' }), {}, 'Wait 20 seconds'], [() => Response.json({}), {}, 'The answer could not be read'], [() => Response.json(audit([])), { event: 'role.created' }, 'Clear filters'],
  ] as [() => Response, Record<string, string>, string][]) {
    answer = response
    await log(query)
    expect(text()).toContain(words)
    expect(text()).not.toContain(PRIVATE)
    cleanup()
  }
  calls = []
  await log({ start: '2026-12-05', end: '2026-12-01' })
  expect(text()).toContain("These filters can’t be usedThe first day is after the last day.")
  await log({ actor: 'someone' })
  expect(calls).toEqual([])
  expect(screen.getAllByLabelText('First day')).toHaveLength(1)
})

test('another period can be chosen while the address has dates', async () => {
  answer = () => Response.json(audit([]))
  await log({ start: '2026-12-01', end: '2026-12-05' })
  fireEvent.change(screen.getByLabelText('Period'), { target: { value: '7' } })
  act(() => { vi.advanceTimersByTime(1000) })
  // The dates stay in the address, so an address with both is not a mistake.
  const [href] = router.replace.mock.calls[0] as [string], asked = Object.fromEntries(new URL(href, 'https://x.invalid').searchParams)
  expect(asked).toEqual({ start: '2026-12-01', end: '2026-12-05', days: '7' })
  expect(auditRequest(asked, NOW).invalid).toBeNull()
})

test('a new day starts the list again at its first page', async () => {
  answer = () => Response.json(audit([]))
  await log({ start: '2026-12-01', end: '2026-12-05', cursor: 'x', from: '2026-12-01T00:00:00Z', to: '2026-12-06T00:00:00Z' })
  fireEvent.change(screen.getByLabelText('Last day'), { target: { value: '2026-12-08' } })
  act(() => { vi.advanceTimersByTime(1000) })
  expect(router.replace.mock.calls.map(([href]) => href)).toEqual(['/access/audit?start=2026-12-01&end=2026-12-08'])
})

const people = () => access([role('founder-admin'), role('research-reader', { kind: 'research_reader', permissions: ['x'] }), role('old', { effective: false, ignored_reason: 'unknown_permission', unknown_permissions: ['GET /gone'] })],
  [grant(1, { valid_until: '2027-01-17T10:39:00Z' }), grant(2, { user_id: OTHER, role_key: 'research-reader' }), grant(3, { role_key: 'old', effective: false }), grant(4, { state: 'revoked', effective: false, revoked_at: '2026-12-20T10:00:00Z' })])

test('the admins page says who, until when and what has no effect, and changes nothing', async () => {
  answer = () => Response.json(people())
  await admins()
  for (const words of ['Your access as founder-admin ends Jan 17, 2027, in\u00a026\u00a0d.', 'old is ignored by the backend. Its 1 active grant has no effect.', 'Does not open the backoffice on its own', 'Has a permission this backend does not know',
    'Plans are not read here.', 'Grants are changed by the operator, not here.', 'Evaluated 09:01 UTC']) expect(text()).toContain(words)
  expect(screen.getByRole('link', { name: 'See accounts' }).getAttribute('href')).toBe('/customers')
  for (const control of [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')]) expect(control.textContent).not.toMatch(/grant|extend|renew|revoke/i)
  cleanup()
  // The two fields of a later backend change no word of this one.
  const before = people()
  answer = () => Response.json({ ...before, roles: before.roles.map(each => ({ ...each, missing_backoffice_access: (each as { kind: string }).kind === 'research_reader' })), grants: before.grants.map(each => ({ ...each, administers: true })) })
  await admins()
  expect(screen.getAllByText('Does not open the backoffice on its own')).toHaveLength(1)
})

test('access without an end says so in the list and in the panel, and a real date stays as it is', async () => {
  const NEVER = '9999-12-31T00:00:00+00:00'
  answer = () => Response.json(access([role('founder-admin')], [grant(1, { valid_until: NEVER }), grant(2, { user_id: OTHER, valid_until: '2027-01-17T10:39:00Z' }), grant(3, { state: 'revoked', effective: false, valid_until: NEVER, revoked_at: '2026-12-20T10:00:00Z' })]))
  await admins({ selected: `grant:${id(1)}` })
  const table = within(screen.getByRole('grid', { name: 'Administrative access' })), from = table.getAllByRole('columnheader').findIndex(header => header.textContent === 'Until, UTC')
  const ends = table.getAllByRole('row').slice(1).map(row => [...row.children].slice(from).map(cell => cell.textContent))
  // The first column has the time left too, for the phone. A revoked grant has no time left.
  expect(ends).toEqual([['Until No end date', ''], ['Until Jan 17, 2027, 10:39in 26 d', 'in 26 d'], ['Until No end date', 'None']])
  const until = () => panel().getByText('Until', { selector: 'dt' }).nextElementSibling?.textContent
  expect(until()).toBe('No end date')
  expect(text()).not.toContain('9999')
  expect(text()).not.toContain('Your access as')
  expect(text()).toContain('founder-admin for 7be1920a ends Jan 17, 2027')
  expect(text()).toContain('The end of a plan, if it has one, is in Accounts.')
  cleanup()
  await admins({ selected: `grant:${id(2)}` })
  expect(until()).toBe('Jan 17, 2027, 10:39 UTC, in 26 d')
})

test('a grant and a role open in the same panel', async () => {
  answer = () => Response.json(people())
  await admins({ selected: `grant:${id(4)}` })
  expect(panel().getByText('Revoked', { selector: 'dt, dt *' })).toBeTruthy()
  expect(panel().getByRole('link', { name: 'See activity' }).getAttribute('href')).toBe(`/access/audit?actor=${ME}`)
  expect(panel().getByRole('link', { name: 'See changes' }).getAttribute('href')).toBe(`/access/audit?subject=${ME}`)
  cleanup()
  await admins({ selected: 'role:old' })
  expect(panel().getByText('Not known to this backend')).toBeTruthy()
  expect(panel().getByText('GET /gone')).toBeTruthy()
})

test('a cut or empty answer about access is never taken as whole', async () => {
  answer = () => Response.json(access([], []))
  await admins()
  expect(text()).toContain('No grants returnedYou are signed in as an admin, so this is not expected.')
  cleanup()
  answer = () => Response.json({ ...people(), grants_truncated: true, roles_truncated: true })
  await admins()
  expect(text()).toContain('Only the first 500 grants were read. Older ended ones may be missing.')
  expect(text()).toContain('Only the first 200 roles were read.')
  expect(within(screen.getByLabelText('State')).getAllByRole('option').map(option => option.textContent)).toEqual(['Any', 'Active'])
  cleanup()
  answer = () => Response.json(access([role('founder-admin')], [grant(1)], { grants_truncated: true }))
  await admins()
  expect(text()).toContain('Active ones may be missing')
  cleanup()
  // The ones that ended were cut, so a list of them is refused and not swapped for another.
  for (const state of ['expired', 'scheduled', 'revoked']) {
    await admins({ state })
    expect(text()).toContain("These filters can’t be used")
    expect(screen.queryAllByRole('rowheader')).toEqual([])
    expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe('/access/admins')
    cleanup()
  }
  // When nothing was cut they are lists like any other.
  for (const [state, name] of [['expired', 'Expired'], ['scheduled', 'Scheduled'], ['revoked', 'Revoked']]) {
    answer = () => Response.json(access([role('founder-admin')], [grant(1), grant(2, { user_id: OTHER, state, effective: false })]))
    await admins({ state })
    expect(within(screen.getByRole('grid', { name: 'Administrative access' })).getAllByRole('row').slice(1).map(row => within(row).getAllByRole('gridcell')[1].textContent)).toEqual([name])
    cleanup()
  }
  answer = () => Response.json(access([role('founder-admin')], [grant(1)], { grants_truncated: true }))
  await admins({ state: 'active' })
  expect(screen.getAllByRole('rowheader').length).toBeGreaterThan(0)
  cleanup()
  calls = []
  await admins({ state: 'other' })
  expect(text()).toContain("These filters can’t be used")
  expect(calls).toEqual([])
  answer = refuse(503)
  await admins()
  expect(text()).toContain('Roles and access could not be read')
})

// ---------- one private resource

const RESOURCE = 'exp-1', REASON = 'Support case of a customer'
const opened = (data: unknown, resource_type = 'research_experiment') => () => Response.json({ audit_id: id(9), resource_type, resource_id: RESOURCE, data })
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name)
const fill = (type = 'research_experiment', resource = RESOURCE) => { for (const [name, value] of [['Type', type], ['Resource id', resource], ['Reason', REASON]]) fireEvent.change(field(name), { target: { value } }) }
const send = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Open resource' })) }); await act(async () => { await Promise.resolve() }) }
const form = async () => render(await PrivateAccessPage())

test('each type sends its exact body, once', async () => {
  answer = () => Response.json({ error: 'RESOURCE_NOT_FOUND', message: 'Resource not found' }, { status: 404 })
  for (const type of Object.keys(RESOURCE_TYPES)) {
    await form()
    const resource = type.startsWith('research_e') || type.startsWith('exp') ? RESOURCE : ME
    fill(type, resource)
    await send()
    expect(bodies).toEqual([JSON.stringify({ resource_type: type, resource_id: resource, reason: REASON })])
    bodies = []
    cleanup()
  }
  expect(calls).toEqual(Array(5).fill('/api/admin/resource-access'))
})

test('the content is text, and the address never has any of it', async () => {
  answer = opened({ note: '<script>window.x = 1</script>' })
  window.history.replaceState(null, '', '/access/private?resource_id=x&reason=y&resource_type=ai_run')
  await form()
  expect([field('Type').value, field('Resource id').value, field('Reason').value]).toEqual(['', '', ''])
  fill()
  expect(text()).toContain(`${REASON.length} of 500`)
  await send()
  expect(document.querySelector('pre')?.textContent).toContain('<script>window.x = 1</script>')
  expect(document.querySelector('pre script')).toBeNull()
  expect(text()).toContain(id(9))
  expect(window.location.search).not.toContain('Support')
  expect(document.querySelector('form [name]')).toBeNull()
  expect(window.localStorage.length).toBe(0)
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(document.querySelector('pre')).toBeNull()
  expect(field('Reason').value).toBe('')
})

test('two clicks are one request, and leaving the page forgets it', async () => {
  let settle: (response: Response) => void = () => {}
  answer = () => new Promise(resolve => { settle = resolve })
  await form()
  fill()
  const element = document.querySelector('form')!
  await act(async () => { fireEvent.submit(element); fireEvent.submit(element) })
  expect(calls).toHaveLength(1)
  expect(screen.getByRole('button', { name: /Opening/ })).toBeTruthy()
  act(() => { window.dispatchEvent(new Event('pagehide')) })
  expect(field('Reason').value).toBe('')
  // Nobody saw the answer, so nobody knows.
  expect(text()).toContain("We don't know if access was recorded")
  await act(async () => { settle(opened({ secret: 1 })()) })
  expect(document.querySelector('pre')).toBeNull()
  answer = opened({ secret: 1 })
  fill()
  await send()
  expect(document.querySelector('pre')).toBeTruthy()
  act(() => { window.dispatchEvent(new Event('pagehide')) })
  expect(document.querySelector('pre')).toBeNull()
  expect(text()).not.toContain("We don't know")
})

test('an artifact is a file even when it is JSON', async () => {
  const create = vi.fn(() => 'blob:x'), revoke = vi.fn(), click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
  answer = () => new Response('{"a":1}', { headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename="research-summary.json"', 'X-Audit-Id': id(8) } })
  await form()
  fill('research_artifact', ME)
  await send()
  for (const words of ['research-summary.json', '7 bytes', id(8), ME]) expect(text()).toContain(words)
  expect(document.querySelector('pre')).toBeNull()
  expect(create).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Save file' }))
  expect(click).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(revoke).toHaveBeenCalledWith('blob:x')
  click.mockRestore()
  answer = () => new Response('zip')
  fill('research_artifact', ME)
  await send()
  expect(text()).toContain('Not known')
})

test('each refusal says what is known about the record', async () => {
  const failed = (status: number, message: string, error = 'X') => () => Response.json({ error, message }, { status })
  // The admission of the backoffice and the operation refuse with the same 403.
  const KNOWN = 'The attempt was recorded.', cases: [() => Response | Promise<Response>, string, boolean][] = [
    [failed(403, 'Administrative permission required.'), "You can't open this resourceWe don't know if the attempt was recorded.", false], [failed(403, 'The request did not come from this backoffice.', 'ORIGIN_REFUSED'), "You can't open this resource", false],
    [failed(404, 'Resource not found'), 'Resource not foundNo resource of this type has this id.', true], [failed(404, 'Not Found'), 'Not on this backend yet', false], [failed(410, 'Research content expired'), 'This content has expired', true],
    [failed(503, 'x'), "Could not be openedWe don't know if the attempt was recorded.", false], [failed(500, 'x'), "We don't know if access was recordedTry again only if you still need it.", false], [failed(502, 'x'), "We don't know if access was recorded", false],
    [() => Promise.reject(new TypeError('network')), "We don't know if access was recorded", false], [() => new Response('not json'), 'The answer could not be readAccess was recorded.', false],
    [() => Response.json({ audit_id: id(9), resource_type: 'ai_run', resource_id: RESOURCE, data: {} }), 'The answer could not be read', false], [failed(401, 'x', 'SESSION_NOT_ACCEPTED'), "We don't know if access was recorded", false], [failed(401, 'x'), 'Your session ended.', false],
    [failed(422, 'resource_id must be a UUID.'), 'Must be a UUID.', false], [failed(400, 'reason is too long.'), 'Is too long.', false],
  ]
  for (const [response, words, recorded] of cases) {
    answer = response
    calls = []
    await form()
    fill()
    await send()
    expect(text()).toContain(words)
    expect(text().includes(KNOWN), words).toBe(recorded)
    // Nothing is sent again by itself.
    await act(async () => { vi.advanceTimersByTime(300_000) })
    expect(calls).toHaveLength(1)
    cleanup()
  }
})

test('a limit of requests waits, and only a click sends again', async () => {
  answer = () => Response.json({ error: 'X', message: 'x' }, { status: 429, headers: { 'Retry-After': '20' } })
  await form()
  fill()
  await send()
  expect(text()).toContain('Wait 20 seconds')
  const again = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Try again' })
  expect(again().disabled).toBe(true)
  act(() => { vi.advanceTimersByTime(20_000) })
  expect(again().disabled).toBe(false)
  expect(text()).toContain('You can try again')
  expect(text()).not.toContain('Wait 20 seconds')
  expect(calls).toHaveLength(1)
  await act(async () => { fireEvent.click(again()) })
  expect(calls).toHaveLength(2)
})

test('without the permission there is no form', async () => {
  permissions = ['backoffice.access']
  await form()
  expect(text()).toContain("You can't open private resourcesAsk the owner for this permission.administration.resource-access")
  expect(document.querySelector('form')).toBeNull()
})

test('no page of this group exports, and only a private resource can be saved', () => {
  const files = ['customers', 'access', 'account'].flatMap(name => [`app/(admin)/${name}`, `components/${name}`]).flatMap(folder => readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(name => name.endsWith('.tsx')).map(name => join(folder, name)))
  expect(files.filter(name => name.endsWith('page.tsx'))).toHaveLength(8)
  for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/\b(?:Export|Download|CSV)\b/)
  expect(files.filter(file => readFileSync(file, 'utf8').includes('Save file'))).toEqual(['components/access/PrivateAccess.tsx'])
})
