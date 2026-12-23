// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import RejectTicker from '@/components/universe/RejectTicker'
import { parseTickerRequests } from '@/lib/answers/tickers-requests'
import { forgetRequest, keepRequest, keptRequest, parseRequest, type SentRequest } from '@/lib/universe/follow'
import { rejection } from '@/lib/universe/requests'

// Synthetic answers of the backend.
type Row = Record<string, unknown>
const requested = (symbol: string, overrides: Row = {}): Row => ({
  registry_key: `${symbol}|us|NASDAQ`, input_symbol: symbol, normalized_symbol: symbol, exchange: 'NASDAQ', exchange_mic: 'XNAS', currency: 'USD', region: 'us', instrument_type: 'equity',
  status: 'pending_validation', validation_status: 'pending_validation', promotion_status: 'validation_only', validation_reason: 'pending_validation', last_validated_at: null, updated_at: '2026-12-22T08:00:00Z',
  suspension_reason: null, suspended_at: null, review_by: null, validation_flow_run_id: null, backfill_flow_run_id: null, onboarding_flow_run_id: null, review_overdue: null, ...overrides })
const requests = (items: Row[], overrides: Row = {}): Row => ({ items, next_cursor: null, evaluated_at: '2026-12-22T09:00:00Z', ...overrides })

const KEY = 'ARM|us|NASDAQ'
const push = vi.fn(), refresh = vi.fn()
const router = { push, refresh }
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/universe/requests', useSearchParams: () => new URLSearchParams('status=all') }))

let write: () => Response | Promise<Response>
let calls: { path: string; body: unknown }[]

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { if (this.open) { this.open = false; this.dispatchEvent(new Event('close')) } }
})
beforeEach(() => {
  calls = []; push.mockClear(); refresh.mockClear(); sessionStorage.clear()
  write = () => Response.json({ result: 'scheduled', removal_flow_run_id: 'run-1' })
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => { calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null }); return write() })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

// The page as the server makes it at `now`.
function Page({ allowed = true, followed = false, now = '2026-12-22T08:30:00Z', entry = {} }: { allowed?: boolean; followed?: boolean; now?: string; entry?: Row }) {
  const item = parseTickerRequests(requests([requested('ARM', entry)])).items[0], given = rejection(item)
  return <AdminPermissionsProvider operations={allowed ? ['tickers.remove'] : []}>
    {given ? <RejectTicker rejection={given} updatedAt={item.updated_at} readAt={now} now={now} permission="POST /v1/admin/tickers/remove" environment={null} followed={followed} /> : null}
  </AdminPermissionsProvider>
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
async function confirm(entry?: Row) {
  const user = userEvent.setup(), { rerender } = render(<Page />)
  await user.click(button('Reject ticker'))
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog')).toBeNull()
  rerender(<Page now="2026-12-22T09:00:00Z" entry={entry} />)
  return user
}

test('without the permission or the region it is off and says why', () => {
  render(<Page allowed={false} />)
  expect(button('Reject ticker').disabled).toBe(true)
  expect(screen.getByText('POST /v1/admin/tickers/remove')).toBeTruthy()
  cleanup()
  render(<Page entry={{ region: 'unknown' }} />)
  expect(button('Reject ticker').disabled).toBe(true)
  expect(screen.getByText('The region is not recorded.')).toBeTruthy()
})

test('the question names the listing and what it does not do, and starts on Cancel', async () => {
  await confirm()
  const dialog = screen.getByRole('dialog')
  expect(dialog.textContent).toContain('Reject ARM (US, Nasdaq)?')
  expect(dialog.textContent).toContain('It does not delete prices or history, and it does not stop runs already in progress.')
  expect(dialog.textContent).not.toMatch(/remove|delist/i)
  expect(document.activeElement).toBe(button('Cancel'))
})

test('two clicks send one request, and it is followed by its entry', async () => {
  const user = await confirm()
  await user.dblClick(button('Reject ARM'))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/universe/requests?status=all&follow=ARM%7Cus%7CNASDAQ'))
  expect(calls).toEqual([{ path: '/api/admin/tickers.remove', body: { ticker: 'ARM', region: 'us', exchange: 'NASDAQ', reason: 'removed_by_request' } }])
  expect(parseRequest(keptRequest(KEY), KEY)).toEqual({ action: 'reject', registryKey: KEY, updatedAt: '2026-12-22T08:00:00Z', readAt: '2026-12-22T09:00:00Z', runId: 'run-1', answered: true })
})

test('the entry of the last reading is the one that is compared, and one that is no longer pending has no question', async () => {
  const user = await confirm({ updated_at: '2026-12-22T08:50:00Z' })
  await user.click(button('Reject ARM'))
  await waitFor(() => expect(push).toHaveBeenCalled())
  expect(parseRequest(keptRequest(KEY), KEY)?.updatedAt).toBe('2026-12-22T08:50:00Z')
  cleanup(); refresh.mockClear(); sessionStorage.clear()
  await confirm({ status: 'active' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

test('a lost answer is not a failure, is not sent again and can still be followed', async () => {
  for (const answer of [() => { throw new TypeError('network') }, () => Response.json({}, { status: 502 }), () => Response.json({ result: 'other' })]) {
    write = answer
    const user = await confirm()
    await user.click(button('Reject ARM'))
    await screen.findByText("We don't know if it was sent")
    expect(screen.queryByRole('button', { name: 'Reject ARM' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Read the registry' }).getAttribute('href')).toContain('follow=ARM')
    expect(calls).toHaveLength(1)
    expect(parseRequest(keptRequest(KEY), KEY)?.answered).toBe(false)
    await user.click(button('Close'))
    expect(screen.queryByRole('dialog')).toBeNull()
    const link = screen.getByRole('link', { name: 'Read the registry' })
    expect(link.getAttribute('href')).toContain('follow=ARM')
    expect(document.activeElement).toBe(link)
    expect(button('Reject ticker').disabled).toBe(true)
    // Another row was opened, and then this one again.
    cleanup()
    render(<Page now="2026-12-22T09:05:00Z" />)
    expect(button('Reject ticker').disabled).toBe(true)
    expect(document.body.textContent).toContain("We don't know if it was sent. Read the registry")
    cleanup(); calls = []; refresh.mockClear(); sessionStorage.clear()
  }
})

test('a run service that does not answer started nothing', async () => {
  write = () => Response.json({ message: 'x' }, { status: 503 })
  const user = await confirm()
  await user.click(button('Reject ARM'))
  await screen.findByText("Nothing was started. The run service can't be reached.")
  expect(sessionStorage.length).toBe(0)
})

const kept = (overrides: Partial<SentRequest> = {}): SentRequest => ({ action: 'reject', registryKey: KEY, updatedAt: '2026-12-22T08:00:00Z', readAt: '2026-12-22T08:10:00Z', runId: 'run-1', answered: true, ...overrides })

test('a rejection without a known end is not sent again, and the way to it stays until it is followed here', () => {
  keepRequest(kept())
  const { rerender } = render(<Page />)
  expect(button('Reject ticker').disabled).toBe(true)
  expect(document.body.textContent).toContain('Rejection scheduled. Read the registry')
  rerender(<Page followed />)
  expect(button('Reject ticker').disabled).toBe(true)
  expect(screen.queryByRole('link')).toBeNull()
  expect(document.body.textContent).toContain('The result of this rejection is not known yet.')
})

test('a rejection that ended, or an onboarding, does not turn it off', () => {
  for (const request of [kept({ settled: true }), kept({ action: 'onboard' })]) {
    keepRequest(request)
    render(<Page />)
    expect(button('Reject ticker').disabled).toBe(false)
    expect(document.body.textContent).toBe('Reject ticker')
    cleanup()
  }
})

test('sent again while the one before is followed, the page is read again', async () => {
  const user = userEvent.setup(), { rerender } = render(<Page followed />)
  await user.click(button('Reject ticker'))
  rerender(<Page followed now="2026-12-22T09:00:00Z" />)
  refresh.mockClear()
  await user.click(button('Reject ARM'))
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce())
  expect(push).not.toHaveBeenCalled()
})

test('one that is already rejected started nothing, and the page is read again', async () => {
  write = () => Response.json({ result: 'already_rejected', removal_flow_run_id: null })
  const user = await confirm()
  refresh.mockClear()
  await user.click(button('Reject ARM'))
  await screen.findByText('ARM is already rejected. Nothing was started.')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(sessionStorage.length).toBe(0)
  expect(refresh).toHaveBeenCalledOnce()
  expect(push).not.toHaveBeenCalled()
})

test('a refusal says why and names the run in the way', async () => {
  write = () => Response.json({ message: 'ticker_removal_not_allowed onboarding_not_over onboard-arm-us-nasdaq' }, { status: 409 })
  const user = await confirm()
  await user.click(button('Reject ARM'))
  await screen.findByText(/The onboarding of ARM is not over and would undo the rejection/)
  expect(screen.getByRole('dialog').textContent).toContain('onboard-arm-us-nasdaq')
  expect(screen.getByRole('dialog').textContent).not.toMatch(/_/)
  expect(sessionStorage.length).toBe(0)
})

test('a browser that does not keep it still has the button off after it was accepted', async () => {
  const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
  try {
    const user = await confirm()
    await user.click(button('Reject ARM'))
    await waitFor(() => expect(push).toHaveBeenCalled())
    expect(sessionStorage.length).toBe(0)
    expect(button('Reject ticker').disabled).toBe(true)
    expect(parseRequest(keptRequest(KEY), KEY)?.answered).toBe(true)
  } finally {
    refuse.mockRestore()
    forgetRequest(KEY)
  }
  expect(keptRequest(KEY)).toBeNull()
})
