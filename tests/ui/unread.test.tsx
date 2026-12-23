// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Unread from '@/components/ui/Unread'
import WaitAndRead, { WaitAndReadLater } from '@/components/ui/WaitAndRead'
import type { ReadFailure, ReadState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { unreadText, waitOf, type UnreadForm } from '@/lib/ui/unread'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
beforeEach(() => { vi.useFakeTimers(); router.refresh.mockClear() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const pass = (seconds: number) => act(() => { vi.advanceTimersByTime(seconds * 1000) })
const limited = (retryAfter: number | null = 60): ReadFailure => ({ state: 'rate_limited', retryAfter })
const read: ReadState<string> = { state: 'ok', data: 'SENTINEL-FREE-TEXT' }
const text = () => document.body.textContent!
const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Try again' })
const FAILURES: ReadFailure[] = [{ state: 'not_served' }, { state: 'not_found' }, { state: 'no_permission', permissions: ['GET /x'] }, { state: 'unavailable' }, { state: 'malformed' }, limited(), limited(null), { state: 'invalid', status: 400, message: null }]

test('every state has its own words in each form, and none of them is a zero', () => {
  const said = (form: UnreadForm) => FAILURES.map(failure => unreadText(failure, form, { name: 'Coverage', waiting: true })).map(({ title, description, action }) => [title, description, action])
  expect(said('page')).toEqual([
    ['Not on this backend yet', 'This backend does not serve this page.', 'home'], ['Coverage not found', null, 'home'], ['You can’t open this page', 'Ask the owner for this permission.', 'home'],
    ['Coverage could not be read', 'The backend could not answer.', 'again'], ['The answer could not be read', 'Nothing is shown, because it may be wrong.', 'again'],
    ['Wait 60 seconds', null, 'again'], ['Wait a minute', null, 'again'], ['Coverage could not be read', 'The backend refused what was asked.', 'home'],
  ])
  expect(said('block')).toEqual([
    ['Not on this backend yet', null, null], ['Coverage not found', null, null], ['You can’t read Coverage', 'Ask the owner for this permission.', null],
    ['Coverage could not be read', 'The backend could not answer.', 'again'], ['The answer could not be read', 'Nothing is shown, because it may be wrong.', 'again'],
    ['Wait 60 seconds', null, 'again'], ['Wait a minute', null, 'again'], ['Coverage could not be read', 'The backend refused what was asked.', null],
  ])
  expect(said('line')).toEqual([
    ['Not on this backend yet.', 'Coverage.', null], ['Coverage not found.', null, null], ['You can’t read Coverage.', null, null],
    ['Coverage could not be read.', null, 'again'], ['The answer could not be read.', 'Coverage. Nothing is shown, because it may be wrong.', 'again'],
    ['Coverage could not be read.', 'Wait 60 seconds.', 'again'], ['Coverage could not be read.', 'Wait a minute.', 'again'], ['Coverage could not be read.', 'The backend refused what was asked.', null],
  ])
  expect(FAILURES.map(waitOf)).toEqual([0, 0, 0, 0, 0, 60, 60, 0])
})

test.each(['page', 'block', 'line'] as const)('the wait of a %s ends in words that agree with its button', form => {
  const { rerender } = render(<Unread form={form} name="Coverage" reading={limited(40)} />)
  expect([button().disabled, text().includes('Wait 40 seconds')]).toEqual([true, true])
  pass(39)
  expect(button().disabled).toBe(true)
  pass(1)
  expect([button().disabled, text().includes('You can try again'), text().includes('Wait')]).toEqual([false, true, false])
  // By itself it never reads again: that is one decision for the whole page.
  expect(router.refresh).not.toHaveBeenCalled()
  fireEvent.click(button())
  expect(router.refresh).toHaveBeenCalledTimes(1)
  // Refused again, with the same seconds.
  rerender(<Unread form={form} name="Coverage" reading={limited(40)} />)
  expect([button().disabled, text().includes('Wait 40 seconds')]).toEqual([true, true])
})

test('a page reads again by itself once, when the longest of its waits ends', () => {
  const { rerender } = render(<WaitAndRead readings={[read, limited(30), limited(null), { state: 'unavailable' }]} />)
  pass(59)
  expect(router.refresh).not.toHaveBeenCalled()
  pass(1)
  expect(router.refresh).toHaveBeenCalledTimes(1)
  for (const readings of [[limited(30)], [read], [limited(60)]]) {
    rerender(<WaitAndRead readings={readings} />)
    pass(120)
  }
  expect(router.refresh).toHaveBeenCalledTimes(1)
  cleanup()
  // Another visit.
  render(<WaitAndRead readings={[limited(30)]} />)
  pass(30)
  expect(router.refresh).toHaveBeenCalledTimes(2)
})

test('another refusal before the end starts the wait again, and leaving the page cancels it', () => {
  const { rerender, unmount } = render(<WaitAndRead readings={[limited(60)]} />)
  pass(50)
  rerender(<WaitAndRead readings={[limited(60)]} />)
  pass(50)
  expect(router.refresh).not.toHaveBeenCalled()
  unmount()
  pass(120)
  expect(router.refresh).not.toHaveBeenCalled()
})

test('the browser only gets the seconds, also of readings that the page does not wait for', async () => {
  const { props } = WaitAndRead({ readings: [read, limited(5)] })
  expect(props).toEqual({ waits: [5] })
  const later = await WaitAndReadLater({ readings: [Promise.resolve(read), Promise.resolve(limited(5))] })
  expect(later.props.readings).toHaveLength(2)
})

test('filters that were refused have a way out, with the words of the page', () => {
  const refused: ReadFailure = { state: 'invalid', status: 400, message: 'status must be one of: a' }
  render(<Unread form="page" name="Accounts" reading={refused} clearHref="/customers" invalid="State must be one of: a" />)
  expect(text()).toContain('These filters can’t be usedState must be one of: a')
  expect(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href')).toBe('/customers')
  cleanup()
  render(<Unread form="page" name="Accounts" reading={refused} />)
  expect(text()).not.toContain('must be one of')
  expect(screen.queryByRole('link', { name: 'Clear filters' })).toBeNull()
})

test('the words of a refusal reach the browser only when they are shown', () => {
  const reading: ReadFailure = { state: 'invalid', status: 400, message: 'SENTINEL-FREE-TEXT' }
  const sent = (props: object) => JSON.stringify(Unread({ name: 'Runs', reading, ...props }).props)
  expect(sent({})).not.toContain('SENTINEL')
  expect(sent({ clearHref: '/x', invalid: 'State is not one of the options.' })).not.toContain('SENTINEL')
  expect(sent({ clearHref: '/x' })).toContain('SENTINEL')
})

test('a line keeps what was read, names the permission, and has no button when another one reads it', () => {
  render(<Unread form="line" name="Tickers" reading={{ state: 'no_permission', permissions: ['GET /x'] }} rest="The other columns were read." />)
  expect(text()).toBe('You can’t read Tickers. GET /x. The other columns were read.')
  cleanup()
  render(<Unread form="line" name="Tickers" reading={{ state: 'unavailable' }} rest="The other columns were read." again={false} />)
  expect(text()).toBe('Tickers could not be read. The other columns were read.')
})

test('an object that does not exist was answered', () => {
  const state = (reading: ReadState<unknown>) => answerSource('job', 'Job', reading).state
  expect([read, ...FAILURES].map(state)).toEqual(['answered', 'not_served', 'answered', 'no_permission', 'unavailable', 'unavailable', 'unavailable', 'unavailable', 'unavailable'])
})
