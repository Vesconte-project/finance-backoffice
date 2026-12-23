// @vitest-environment jsdom
import { type ReactElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import DomainsPage from '@/app/(admin)/data/(domains)/page'
import JobsPage from '@/app/(admin)/data/jobs/(list)/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import { writeWaits } from '@/components/ui/ConfirmDialog'
import { OPERATIONS, permittedOperations } from '@/lib/admin-api/operations'
import { cutHref, cutState, decisions, plansToDecide, refusalText } from '@/lib/data/history-cut-view'
import { DECISION_PERMISSION, keptDecision, parseDecision } from '@/lib/data/history-decision'
import { parseQuality } from '@/lib/data/quality'

// Answers of the backend in their real shape, with invented values.
type Sample = Record<string, unknown>
const DIGEST = 'ab'.repeat(32), JOB = 'dataops-9c41e07b-5d4e-4f60-8a7b-9c0d1e2f3a4b'
const WRITE = '/api/admin/data-ops.history-restorations.decide'
const plan = (fields: Sample = {}): Sample => ({
  schema: 'market_prefix_plan/v1', symbol: 'AF.PA', mic: 'XPAR', source: 'yahoo_finance', state: 'ready', reasons: [], checked_at: '2026-12-22T03:10:00Z', window: { first_date: '2000-01-03', last_date: '2006-06-05' },
  prefix: { first_date: '2000-01-03', last_date: '2005-06-14', sessions: 1400, rows: 1398, excluded_days: 7, largest_move: { date: '2001-09-17', change: -0.182 } },
  floor: { first_removed_date: '2000-01-03', last_removed_date: '2005-06-14', first_kept_date: '2005-06-15', removed_rows: 1400, plan_digest: 'f'.repeat(64) },
  overlap: { first_date: '2005-06-15', last_date: '2006-06-05', sessions: 251, adj_close_max_relative_difference: 0.000000120 },
  junction: { last_prefix_date: '2005-06-14', first_kept_date: '2005-06-15', open_to_close_change: 0.0042, adjustment_factor_change: 0 }, corporate_actions: { dividends: 5, splits: 0 },
  hashes: { prefix: DIGEST, source_overlap: DIGEST, stored_overlap: DIGEST }, digest: DIGEST, ...fields })
const refusedPlan = (reasons: string[]) => plan({ state: 'refused', reasons, digest: null, prefix: { first_date: '2000-01-03', last_date: '2005-06-14', sessions: 1400, rows: null, excluded_days: null, largest_move: null }, corporate_actions: { dividends: null, splits: null } })
const cut = (fields: Sample = {}): Sample => ({
  symbol: 'AF.PA', floor: { first_removed_date: '2000-01-03', last_removed_date: '2005-06-14', first_kept_date: '2005-06-15', removed_rows: 1400 },
  last_floor_hit: { first_dropped_date: '1999-12-22', last_dropped_date: '2005-06-14', rows: null, last_seen_at: '2026-12-21T23:12:00Z', hits: 4 }, plan: plan(), decision: null, restored: null, repair: 'unknown', malformed: [], ...fields })
const decided = (fields: Sample = {}): Sample => ({ decision: 'approve', decided_at: '2026-12-22T09:00:00Z', attempt: 1, job_id: JOB, status: 'queued', error_code: null, ...fields })
const RESTORED = { restored_at: '2026-12-22T08:00:00Z', first_date: '2000-01-03', last_date: '2005-06-14', rows: 1398 }
const quality = (cuts: Sample[] | undefined, [status, code]: [string, string | null] = ['ok', null], readAt = '2026-12-22T09:01:00Z'): Sample => ({
  generated_at: readAt, window: {}, sections: cuts ? [{ key: 'history_cuts', status, error_code: code }] : [], ...(cuts ? { history_cuts: cuts } : {}) })

const { router, listeners } = vi.hoisted(() => ({ router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }, listeners: new Set<() => void>() }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return { unstable_rethrow: () => {}, redirect: () => {}, useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) }, () => window.location.search)) }
})

let answer: Sample, jobs: Sample[], permissions: string[], sent: unknown[]
let write: () => Promise<Response>
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { if (this.open) { this.open = false; this.dispatchEvent(new Event('close')) } }
})
beforeEach(() => {
  vi.setSystemTime('2026-12-22T09:02:00Z')
  sessionStorage.clear()
  answer = quality([cut()]); jobs = []; sent = []
  permissions = ['backoffice.access', DECISION_PERMISSION]
  write = async () => Response.json({ job_id: JOB, symbol: 'AF.PA', plan_digest: DIGEST, decision: (sent.at(-1) as Sample).decision, attempt: 1, status: 'queued' })
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    if (url === WRITE) { sent.push(JSON.parse(String(init?.body))); return write() }
    const { pathname } = new URL(url)
    if (pathname === '/v1/admin/me') return Response.json({ user_id: '3f0c2b1a-5d4e-4f60-8a7b-9c0d1e2f3a4b', permissions })
    if (pathname.endsWith('/rebuild-jobs')) return Response.json({ jobs })
    return pathname.endsWith('/quality') ? Response.json(answer) : Response.json({ detail: 'x' }, { status: 503 })
  })
  window.history.replaceState(null, '', '/data?selected=cut~AF.PA')
})
afterEach(() => { cleanup(); writeWaits.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.clearAllMocks() })

const Permitted = ({ children }: { children: ReactElement }) => <AdminPermissionsProvider operations={permittedOperations(permissions)}>{children}</AdminPermissionsProvider>
const page = () => DomainsPage({ searchParams: Promise.resolve({}) })
const show = async () => render(<Permitted>{await page()}</Permitted>)
const showCuts = (cuts: Sample[] | undefined, state?: [string, string | null]) => { cleanup(); answer = quality(cuts, state); return show() }
const list = () => screen.getByRole('region', { name: 'Cut histories' }).textContent!
const panel = () => screen.getByRole('complementary', { name: 'Detail' })
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const buttons = () => ['Approve', 'Reject'].filter(name => within(panel()).queryByRole('button', { name }))

/** Presses a button, and the page is read again a moment later with `next`. */
async function ask(name: 'Approve' | 'Reject', next: Sample = answer) {
  const user = userEvent.setup(), { rerender } = await show()
  // `browser`: what its clock says when the page arrives, if not the time of the server.
  const again = async (at: string, body: Sample, browser = at) => { vi.setSystemTime(at); answer = body; const read = await page(); vi.setSystemTime(browser); rerender(<Permitted>{read}</Permitted>) }
  await user.click(button(name))
  expect(router.refresh).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog')).toBeNull()
  router.refresh.mockClear()
  await again('2026-12-22T09:02:05Z', next)
  return { user, again }
}
async function approve() {
  const asked = await ask('Approve')
  await confirm(asked.user)
  return asked
}
async function confirm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Reason'), 'Checked by hand.')
  await user.type(screen.getByLabelText('Type AF.PA to confirm'), 'AF.PA')
  await user.click(button('Approve plan'))
}

test('the name of the permission is the one of the table', () => expect([DECISION_PERMISSION]).toEqual(OPERATIONS['data-ops.history-restorations.decide'].permissions))

test('a ready plan comes first and shows what the check found', async () => {
  await show()
  expect(screen.getAllByRole('region').map(node => node.getAttribute('aria-labelledby') && within(node).getAllByRole('heading')[0].textContent)[1]).toMatch(/^Cut histories/)
  expect(list()).toMatch(/AF\.PA.*Jan 3, 2000 to Jun 14, 2005.*1,400.*Ready to decide/)
  const text = panel().textContent!
  for (const words of ['Yahoo Finance', 'Sessions1,400', 'Rows to write1,398', '7 without a session', '-18.2% on Sep 17, 2001', '0.000012% at most in 251 sessions', '+0.42% from close to open', '0% in the adjustment factor', 'Difference from our series', 'Change where the two series meet', 'The code identifies this exact plan.',
    'A plan is ready to put back the prices from Jan 3, 2000 to Jun 14, 2005. One source has them. No second source confirms them.', 'Dividends5', 'SplitsNone', DIGEST,
    'one source, complete and continuous with our series, not confirmed by a second source', 'Dec 22, 1999 to Jun 14, 2005', 'It does not say that rows exist.', 'No price is written until you approve it.']) expect(text).toContain(words)
  expect(within(panel()).getByRole('link', { name: 'AF.PA' }).getAttribute('href')).toBe('/tickers/AF.PA')
  expect(within(panel()).getByRole('button', { name: /Copy plan code/i })).toBeTruthy()
  expect(buttons()).toEqual(['Approve', 'Reject'])
})

test('an older backend does not have this part, and one that sends half of it can’t be read', async () => {
  await showCuts(undefined)
  expect(list()).toContain('Not on this backend yet')
  expect(list()).not.toMatch(/could not be read/)
  const state = (body: Sample) => parseQuality(body).cuts.state
  expect([state(quality(undefined)), state({ ...quality(undefined), history_cuts: [] }), state({ ...quality([]), history_cuts: undefined }), state(quality([]))]).toEqual(['not_served', 'malformed', 'malformed', 'read'])
})

test('no cut is quiet, and what was left out is not none', async () => {
  await showCuts([])
  expect(list()).toContain('No price history is cut.')
  await showCuts([], ['partial', 'malformed'])
  expect(list()).toMatch(/could not be read.*At least one cut is not listed/)
  expect(list()).not.toContain('No price history is cut.')
  await showCuts([cut({ plan: refusedPlan(['SOURCE_UNAVAILABLE']) })])
  expect(screen.getAllByRole('region').findIndex(node => node.textContent!.startsWith('Cut histories'))).toBeGreaterThan(3)
})

test('a record that can’t be read has its name, and takes nothing from the others', async () => {
  await showCuts([cut({ plan: null, malformed: ['plan'] }), cut({ symbol: 'MC.PA', plan: plan({ digest: 'short' }) }), cut({ symbol: 'OR.PA', floor: undefined })], ['partial', 'malformed'])
  expect(list()).toContain('AF.PA has a record that can’t be read. The plan.')
  expect(list()).toContain('MC.PA has a record that can’t be read. The plan.')
  expect(list()).toContain('OR.PA has a record that can’t be read. The record of the cut.')
  expect(list()).toMatch(/Not readable/)
  expect(panel().textContent).toContain('The plan can’t be read.')
  expect(buttons()).toEqual([])
})

test('a refused plan says each reason, an unknown one as it is, and has no buttons', async () => {
  await showCuts([cut({ plan: refusedPlan(['OVERLAP_DIFFERS', 'A_NEW_REASON']) })])
  expect(panel().textContent).toContain('Why it was refusedThe source and our series differ on days that both have.A_NEW_REASON')
  expect(panel().textContent).not.toMatch(/digest|not confirmed by a second source|Rows to write/)
  expect(buttons()).toEqual([])
  for (const code of ['FLOOR_INVALID', 'STORED_ROWS_BEFORE_FLOOR', 'CORRECTION_IN_PROGRESS', 'CALENDAR_UNAVAILABLE', 'SOURCE_UNAVAILABLE', 'SOURCE_INVALID_ROWS', 'SOURCE_MISSING_SESSIONS', 'OVERLAP_TOO_SHORT', 'OVERLAP_DIFFERS', 'ADJUSTMENT_JUMP_IN_PREFIX', 'ADJUSTMENT_JUMP_AT_JUNCTION', 'PRICE_JUMP_AT_JUNCTION', 'PRICE_JUMP_IN_PREFIX', 'LISTING_SUSPENDED'])
    expect(refusalText(code), code).toMatch(/^[A-Z].*\.$/)
})

test('without the permission the buttons are off and say which one', async () => {
  permissions = ['backoffice.access']
  await show()
  expect([button('Approve').disabled, button('Reject').disabled]).toEqual([true, true])
  expect(within(panel()).getByText(DECISION_PERMISSION)).toBeTruthy()
})

test('the digest on the screen is the one that is sent, once, with the reason', async () => {
  const { user, again } = await ask('Approve')
  const dialog = screen.getByRole('dialog')
  for (const words of ['Restore the start of AF.PA?', DIGEST, 'Writes 1,398 price rows and removes the cut.', 'Indicators are rebuilt in the following nights. Older composite and rank rows come later still.', 'No second source confirms these prices.']) expect(dialog.textContent).toContain(words)
  await user.type(screen.getByLabelText('Reason'), ' Checked by hand. ')
  expect(button('Approve plan').disabled).toBe(true)
  await user.type(screen.getByLabelText('Type AF.PA to confirm'), 'AF.PA')
  // Another reading under the question does not change what it is about.
  await again('2026-12-22T09:02:30Z', quality([cut({ plan: plan({ digest: 'c'.repeat(64), prefix: { ...(plan().prefix as Sample), rows: 77 } }) })]))
  expect(screen.getByRole('dialog').textContent).toContain(DIGEST)
  expect(screen.getByRole('dialog').textContent).toContain('Writes 1,398 price rows')
  await user.dblClick(button('Approve plan'))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(sent).toEqual([{ symbol: 'AF.PA', plan_digest: DIGEST, decision: 'approve', reason: 'Checked by hand.' }])
})

test('a plan that changed before the question is read again, not decided', async () => {
  await ask('Approve', quality([cut({ plan: plan({ digest: 'c'.repeat(64) }) })]))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(panel().textContent).toContain('This changed after you opened it. Read it before you decide.')
  expect(sent).toEqual([])
})

test.each([
  ['refused', { plan: refusedPlan(['OVERLAP_DIFFERS']) }, 'The check refused to restore this period.'],
  ['running, with the same digest', { decision: decided({ status: 'running' }) }, 'The job is running.'],
  ['restored', { floor: null, decision: decided({ status: 'completed' }), restored: RESTORED, repair: 'pending' }, 'The prices are restored.'],
] as [string, Sample, string][])('a plan that is %s when the page is read again says that it changed, and keeps the focus', async (_, fields, words) => {
  const { again } = await ask('Approve', quality([cut(fields)]))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(panel().textContent).toContain(words)
  expect(panel().textContent).toContain('This changed after you opened it.')
  expect(panel().textContent).not.toContain('Read it before you decide')
  expect(document.activeElement?.textContent).toBe('Cut history of AF.PA')
  // The next reading is what the page says.
  await again('2026-12-22T09:03:00Z', answer)
  expect(panel().textContent).not.toContain('This changed')
})

test('an open question stays when the page under it has nothing to decide, and does not come back', async () => {
  const { user, again } = await ask('Approve')
  await user.type(screen.getByLabelText('Reason'), 'Checked by hand.')
  await again('2026-12-22T09:02:30Z', quality([cut({ decision: decided({ status: 'running' }) })]))
  expect(screen.getByRole('dialog').textContent).toContain(DIGEST)
  expect(screen.getByLabelText<HTMLTextAreaElement>('Reason').value).toBe('Checked by hand.')
  await user.click(button('Cancel'))
  await again('2026-12-22T09:03:30Z', quality([cut({ plan: plan({ digest: 'c'.repeat(64) }) })]))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(buttons()).toEqual(['Approve', 'Reject'])
})

test('a rejection asks for a reason and for no word', async () => {
  const { user } = await ask('Reject')
  expect(screen.getByRole('dialog').textContent).toContain('Writes no price. The cut stays.')
  expect(screen.queryByLabelText(/to confirm/)).toBeNull()
  await user.type(screen.getByLabelText('Reason'), 'Wrong period.')
  await user.click(button('Reject plan'))
  await waitFor(() => expect(sent).toEqual([{ symbol: 'AF.PA', plan_digest: DIGEST, decision: 'reject', reason: 'Wrong period.' }]))
})

test('an accepted decision waits for the page to show it, and nothing else can be sent', async () => {
  const { again } = await approve()
  await waitFor(() => expect(panel().textContent).toContain('Approved. This page can take a minute to show it.'))
  expect(panel().textContent).not.toMatch(/Ready to decide|until you approve it/)
  expect(buttons()).toEqual([])
  expect(router.refresh).toHaveBeenCalledTimes(1)
  await again('2026-12-22T09:03:10Z', quality([cut({ decision: decided() })], ['ok', null], '2026-12-22T09:03:08Z'))
  expect(panel().textContent).toContain('Approved. The job has not started.')
  expect(panel().textContent).not.toContain('This page can take a minute')
  expect(buttons()).toEqual([])
})

test.each([
  ['restoration_plan_changed', /The plan changed after this page was read/, 'This plan is out of date.'], ['restoration_in_progress', /still in progress/, 'Another decision on this plan is in progress.'],
  ['restoration_already_done', /already restored/, 'These prices are already restored.'], ['restoration_attempts_exhausted', /decided too many times/, 'This plan was decided too many times.'],
])('409 %s has its own sentence, also on the page while it shows the old plan', async (detail, words, meanwhile) => {
  write = async () => Response.json({ message: detail, error: 'ADMINISTRATIVE_REQUEST_REFUSED' }, { status: 409 })
  const { again } = await approve()
  await waitFor(() => expect(screen.getByRole('dialog').textContent).toMatch(words))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  fireEvent.click(button('Cancel'))
  // What was on the screen is old.
  expect(router.refresh).toHaveBeenCalledTimes(1)
  expect(panel().textContent).toContain('Out of date')
  expect(panel().textContent).toContain(`${meanwhile} This page can take a minute to show`)
  expect(panel().textContent).not.toMatch(/Ready to decide|until you approve it/)
  expect(buttons()).toEqual([])
  act(() => { vi.advanceTimersByTime(61_000) })
  expect(router.refresh).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
  // The backend can send the same answer again for a minute. One made after the refusal is the truth.
  await again('2026-12-22T09:02:40Z', quality([cut()]))
  expect(buttons()).toEqual([])
  await again('2026-12-22T09:03:10Z', quality([cut()], ['ok', null], '2026-12-22T09:03:08Z'))
  expect(buttons()).toEqual(['Approve', 'Reject'])
  expect(sent).toHaveLength(1)
})

test('an unknown conflict is shown with its code and keeps nothing', async () => {
  write = async () => Response.json({ message: 'a_new_code', error: 'ADMINISTRATIVE_REQUEST_REFUSED' }, { status: 409 })
  const { user } = await approve()
  await waitFor(() => expect(screen.getByRole('dialog').textContent).toMatch(/Nothing was decided.*a_new_code/))
  expect(keptDecision('AF.PA')).toBeNull()
  await user.click(button('Cancel'))
  expect(buttons()).toEqual(['Approve', 'Reject'])
})

test.each([
  ['no answer', async () => { throw new TypeError('network') }], ['500', async () => Response.json({}, { status: 500 })], ['503', async () => Response.json({}, { status: 503 })],
  ['another plan', async () => Response.json({ job_id: JOB, plan_digest: 'c'.repeat(64), decision: 'approve' })], ['another decision', async () => Response.json({ job_id: JOB, plan_digest: DIGEST, decision: 'reject' })],
] as [string, () => Promise<Response>][])('a lost answer (%s) is not known, is not sent again, and the page reads the decision', async (_, lost) => {
  write = lost
  const { user, again } = await approve()
  await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('We don\'t know if it was sent'))
  expect(screen.queryByRole('button', { name: 'Approve plan' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Read the decision' }).getAttribute('href')).toBe('/data?selected=cut~AF.PA')
  await user.click(button('Close'))
  expect(router.refresh).toHaveBeenCalledTimes(1)
  expect(panel().textContent).toContain('We don’t know if the decision was recorded.')
  expect(panel().textContent).not.toMatch(/Ready to decide|until you approve it/)
  expect(buttons()).toEqual([])
  expect(parseDecision(keptDecision('AF.PA'))?.answer).toBeNull()
  // A reading made before everything could arrive proves nothing. A later one does.
  await again('2026-12-22T09:03:00Z', quality([cut()], ['ok', null], '2026-12-22T09:02:50Z'))
  expect(buttons()).toEqual([])
  await again('2026-12-22T09:05:00Z', quality([cut()], ['ok', null], '2026-12-22T09:04:50Z'))
  expect(button('Approve').disabled).toBe(false)
  expect(sent).toHaveLength(1)
})

test.each(['2026-12-22T08:40:00Z', '2026-12-22T09:30:00Z'])('a lost answer is measured by the clock of the server, with that of the browser at %s', async browser => {
  write = async () => { throw new TypeError('network') }
  const { user, again } = await ask('Approve')
  await again('2026-12-22T09:02:10Z', answer, browser)
  await confirm(user)
  await user.click(await screen.findByRole('button', { name: 'Close' }))
  await again('2026-12-22T09:03:00Z', quality([cut()], ['ok', null], '2026-12-22T09:02:50Z'), browser)
  expect(panel().textContent).toContain('We don’t know if the decision was recorded.')
  expect(buttons()).toEqual([])
  await again('2026-12-22T09:05:00Z', quality([cut()], ['ok', null], '2026-12-22T09:04:50Z'), browser)
  expect(buttons()).toEqual(['Approve', 'Reject'])
})

test('a lost answer to a second attempt is not the first one, and another plan ends the doubt', async () => {
  const failed = { decision: decided({ status: 'failed', error_code: 'PREFIX_RESTORE_LOCK_TIMEOUT' }) }
  answer = quality([cut(failed)])
  write = async () => { throw new TypeError('network') }
  const { user, again } = await approve()
  await user.click(await screen.findByRole('button', { name: 'Close' }))
  expect(panel().textContent).toContain('We don’t know if the decision was recorded.')
  expect(buttons()).toEqual([])
  await again('2026-12-22T09:03:00Z', quality([cut({ ...failed, plan: plan({ digest: 'c'.repeat(64) }), decision: null })]))
  expect(buttons()).toEqual(['Approve', 'Reject'])
  await again('2026-12-22T09:03:01Z', quality([cut({ decision: decided({ attempt: 2 }) })]))
  expect(panel().textContent).toContain('The job has not started.')
})

test('a question waits for the answer as long as the server can take', async () => {
  write = () => new Promise(() => {})
  const { user } = await ask('Approve')
  await user.type(screen.getByLabelText('Reason'), 'Checked by hand.')
  await user.type(screen.getByLabelText('Type AF.PA to confirm'), 'AF.PA')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  fireEvent.click(button('Approve plan'))
  await act(async () => { vi.advanceTimersByTime(70_000) })
  expect(screen.getByRole('dialog').textContent).not.toContain('We don\'t know')
  await act(async () => { vi.advanceTimersByTime(5_000) })
  expect(screen.getByRole('dialog').textContent).toContain('We don\'t know if it was sent')
})

test('after a decision each state has its words, and only the record of the prices says restored', async () => {
  const said = async (fields: Sample) => { await showCuts([cut(fields)]); return [panel().textContent!, buttons()] as const }
  expect(await said({ decision: decided() })).toEqual([expect.stringContaining('Approved, waiting'), []])
  expect(await said({ decision: decided({ status: 'running' }) })).toEqual([expect.stringContaining('Approved, running'), []])
  expect(await said({ decision: decided({ status: 'failed', error_code: 'PREFIX_RESTORE_PLAN_CHANGED' }) })).toEqual([expect.stringContaining('The plan was not the same when the job ran.'), ['Approve', 'Reject']])
  expect(await said({ decision: decided({ status: 'failed', error_code: 'A_NEW_ERROR' }) })).toEqual([expect.stringContaining('A_NEW_ERROR'), ['Approve', 'Reject']])
  const [silent] = await said({ decision: decided({ status: 'failed', error_code: 'worker_answer_unknown' }) })
  expect(silent).toContain('Approved, not known')
  expect(silent).toContain('The worker did not answer in time. The job may still run.')
  expect(silent).not.toContain('failed')
  expect(await said({ decision: decided({ error_code: 'worker_answer_unknown' }) })).toEqual([expect.stringContaining('The job may still run.'), []])
  expect(await said({ decision: decided({ decision: 'reject', status: 'completed' }) })).toEqual([expect.stringContaining('The same plan can still be approved.'), ['Approve']])
  const [ended] = await said({ decision: decided({ status: 'completed' }) })
  expect(ended).toContain('The job ended, and the history is still cut.')
  expect(ended).not.toContain('The prices are restored')
  // The backend still sends the plan and the last time the source was asked.
  const back = { floor: null, decision: decided({ status: 'completed' }), restored: RESTORED }
  expect(await said({ ...back, repair: 'pending' })).toEqual([expect.stringMatching(/Restored, indicators pending.*The prices are restored\..*IndicatorsPending.*following nights\. Older composite and rank rows come later still/), []])
  expect(panel().textContent).not.toMatch(/Rows to write|digest|second source/)
  expect(await said({ ...back, repair: 'done' })).toEqual([expect.stringMatching(/IndicatorsDone.*Older composite and rank rows come later/), []])
  expect(await said({ ...back, repair: 'a_new_word' })).toEqual([expect.stringMatching(/IndicatorsNot known/), []])
})

test('what can be decided follows what the backend would take', () => {
  const now = '2026-12-22T12:00:00Z', read = (fields: Sample) => parseQuality(quality([cut(fields)])).cuts
  const offered = (fields: Sample) => { const cuts = read(fields); return cuts.state === 'read' ? decisions(cuts.data[0], now) : null }
  expect(offered({ decision: decided({ decided_at: '2026-12-22T11:30:00Z', status: 'running' }) })).toEqual({ offered: [], why: null })
  expect(offered({ decision: decided({ decided_at: '2026-12-22T10:30:00Z', status: 'running' }) })!.offered).toEqual(['approve', 'reject'])
  expect(offered({ decision: decided({ attempt: 20, status: 'failed' }) })).toEqual({ offered: [], why: 'This plan was decided 20 times. It can’t be decided again.' })
  const cuts = read({ restored: 'x' })
  expect(cuts.state === 'read' && cutState(cuts.data[0])).toBe('unreadable')
  expect(offered({ restored: 'x' })).toEqual({ offered: [], why: 'Nothing can be decided here until it can be read.' })
  expect(offered({ plan: plan({ reasons: ['OVERLAP_DIFFERS'] }) })!.offered).toEqual([])
})

test('a new cut is not checked yet, whatever was decided about an earlier one', async () => {
  // As the backend sends it: nothing of the earlier plan and of its restoration.
  await showCuts([cut({ plan: null, floor: { first_removed_date: '2000-01-03', last_removed_date: '2007-06-14', first_kept_date: '2007-06-15', removed_rows: 1900 } })])
  expect(panel().textContent).toContain('This cut has not been checked yet.')
  expect(buttons()).toEqual([])
  expect(plansToDecide(parseQuality(answer).cuts)).toEqual({ count: 0, more: false, symbol: null })
})

test('a symbol of any form of the backend is listed, and is only decided in the form that the write takes', async () => {
  const other = ['EUR/USD', '^GSPC', 'A'.repeat(40)]
  await showCuts([...other.map(symbol => cut({ symbol, plan: plan({ symbol }) })), cut()])
  for (const symbol of ['AF.PA', ...other]) expect(list()).toContain(symbol)
  expect(buttons()).toEqual(['Approve', 'Reject'])
  expect(plansToDecide(parseQuality(answer).cuts)).toEqual({ count: 1, more: false, symbol: 'AF.PA' })
  window.history.replaceState(null, '', cutHref('EUR/USD'))
  await showCuts([cut({ symbol: 'EUR/USD' })])
  expect(panel().textContent).toContain('the backend takes no decision on a symbol of this form.')
  expect(within(panel()).getByRole('link', { name: 'EUR/USD' }).getAttribute('href')).toBe('/tickers/EUR%2FUSD')
  expect(buttons()).toEqual([])
})

test('in the jobs a rejection is not a finished repair, and an approval that ended does not say restored', async () => {
  window.history.replaceState(null, '', '/data/jobs')
  const job = (id: string, fields: Sample) => ({ job_id: id, status: 'completed', ticker: 'MARKET', analysis_type: 'data_ops_rebuild', created_at: '2026-12-22T07:58:00Z', started_at: '2026-12-22T07:58:00Z', finished_at: '2026-12-22T07:58:30Z', error_message: null, worker_job_id: null,
    params: { domain: 'market', mode: 'prefix_restore', dry_run: false, scope: { scope_type: 'ticker', ticker: 'AF.PA' }, restore: { symbol: 'AF.PA', plan_digest: DIGEST, attempt: 1 } }, result: {}, ...fields })
  const rowsOf = async (selected: string) => {
    cleanup(); window.history.replaceState(null, '', `/data/jobs?selected=${selected}`)
    render(<Permitted>{await JobsPage({ searchParams: Promise.resolve({ selected }) })}</Permitted>)
    return screen.getAllByRole('row').slice(1).map(row => row.textContent)
  }
  jobs = [job('a', { decision: 'reject' }), job('b', { decision: 'approve' }), job('c', {}), job('d', { decision: 'approve', status: 'failed', error_message: 'PREFIX_RESTORE_LOCK_TIMEOUT: AF.PA' }), job('e', { decision: 'approve', status: 'failed', error_message: 'worker_answer_unknown: the job may still start or be running.' })]
  const rows = await rowsOf('a')
  expect(rows.map(text => /^(Rejected|Completed|Not verified|Failed)/.exec(text!)?.[1])).toEqual(['Rejected', 'Completed', 'Not verified', 'Failed', 'Not verified'])
  for (const text of rows) expect(text).toContain('Restore history')
  expect(panel().textContent).toContain('The restoration was rejected. This job never ran.')
  expect(panel().textContent).toMatch(/WritesNothingDecisionRejected/)
  expect(within(panel()).queryByRole('button', { name: 'Dry run' })).toBeNull()
  expect(within(panel()).getByRole('link', { name: 'See the cut' }).getAttribute('href')).toBe('/data?selected=cut~AF.PA')
  await rowsOf('b')
  expect(panel().textContent).toContain('This does not say that the prices were restored.')
  await rowsOf('c')
  expect(panel().textContent).toContain('We don’t know if this was approved or rejected.')
  await rowsOf('d')
  expect(panel().textContent).toContain('Other work was using these prices.')
  await rowsOf('e')
  expect(panel().textContent).toContain('We don’t know how this restoration ended.')
  expect(panel().textContent).toContain('The job may still run.')
})
