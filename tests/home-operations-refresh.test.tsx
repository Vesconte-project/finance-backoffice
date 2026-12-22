// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, test, vi } from 'vitest'
import RefreshOnce from '@/components/operations/RefreshOnce'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
beforeEach(() => { vi.useFakeTimers({ now: Date.now() + 60_000 }); router.refresh.mockClear() })
afterEach(() => { cleanup(); vi.useRealTimers() })
const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))

test('after a 429 the page reads again once, for all the blocks that wait', () => {
  const blocks = (seconds: number) => <><RefreshOnce seconds={seconds} /><RefreshOnce seconds={seconds} /></>
  const { rerender } = render(blocks(60))
  wait(59)
  assert.equal(router.refresh.mock.calls.length, 0)
  wait(1)
  assert.equal(router.refresh.mock.calls.length, 1)
  // Refused again, with another wait: now only the person asks.
  rerender(blocks(30))
  wait(120)
  assert.equal(router.refresh.mock.calls.length, 1)
})

test('leaving the page cancels the reading', () => {
  render(<RefreshOnce seconds={60} />).unmount()
  wait(120)
  assert.equal(router.refresh.mock.calls.length, 0)
})
