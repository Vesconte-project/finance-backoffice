// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import CoverageBar from '@/components/ui/CoverageBar'
import NightTimeline, { NightKey, type NightRow } from '@/components/ui/NightTimeline'
import PriceLine, { type PriceDay } from '@/components/ui/PriceLine'
import SessionStrip, { SessionKey } from '@/components/ui/SessionStrip'
import Timeline from '@/components/ui/Timeline'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const NOW = '2026-12-22T09:02:00Z'

test('coverage draws the real share and says how many are missing', () => {
  const { container, rerender } = render(<CoverageBar label="Statements" covered={409} total={412} />)
  expect(screen.getByRole('img', { name: '409 of 412 tickers' }).querySelector('i')?.style.width).toBe('99.272%')
  expect(container.textContent).toBe('Statements3 missing')
  for (const covered of [null, 500]) {
    rerender(<CoverageBar label="Statements" covered={covered} total={412} />)
    expect(screen.getByRole('img', { name: 'Coverage not known' }).children).toHaveLength(0)
    expect(container.textContent).toBe('StatementsNot known')
  }
})

const night = (rows: NightRow[]) => render(<NightTimeline rows={rows} from="2026-12-21T18:00:00Z" to={NOW} now={NOW} />)

test('the night has one row for each pipeline and one bar for each run', () => {
  const { container } = night([
    { key: 'macro', label: 'Macro series', runs: [
      { state: 'ran', start: '2026-12-21T22:45:00Z', end: '2026-12-21T22:59:00Z' },
      { state: 'ran', start: '2026-12-22T06:15:00Z', end: '2026-12-22T06:29:00Z' },
    ] },
    { key: 'eu', label: 'Europe prices', runs: [{ state: 'unverified', start: '2026-12-21T18:00:00Z', end: '2026-12-21T18:21:00Z' }] },
  ])
  const rows = screen.getAllByRole('listitem')
  expect(rows.map(row => row.textContent)).toEqual(['Europe pricesOutput not verifiedNot verified', 'Macro series06:29'])
  expect(rows[1].querySelectorAll('[data-state="ran"]')).toHaveLength(2)
  expect(within(rows[1]).getByRole('img').getAttribute('aria-label')).toBe('Ran, started Mon 22:45, 14 min. Ran, started 06:15, 14 min')
  expect(container.querySelector('[data-state="unverified"]')?.getAttribute('title')).toBe('Europe prices: Output not verified, started Mon 18:00, 21 min')
})

test('a run that was not seen has a place and no length', () => {
  const { container } = night([{ key: 'build', label: 'Feature build', runs: [{ state: 'unseen', start: '2026-12-21T23:10:00Z', end: '2026-12-21T23:50:00Z' }] }])
  const mark = container.querySelector<HTMLElement>('[data-state="unseen"]')!
  expect([mark.style.left, mark.style.width]).toEqual(['34.368%', ''])
  expect(screen.getByRole('img').getAttribute('aria-label')).toBe('No run seen, due Mon 23:10')
  expect(screen.getByText('No run seen')).toBeTruthy()
})

test('a night with unknown states, times or window never looks complete', () => {
  const { container, rerender } = night([
    { key: 'a', label: 'New state', runs: [{ state: 'HEALTHY' as never, start: '2026-12-21T20:00:00Z', end: '2026-12-21T20:10:00Z' }] },
    { key: 'b', label: 'No end', runs: [{ state: 'ran', start: '2026-12-21T21:00:00Z', end: null }] },
    { key: 'c', label: 'No start', runs: [{ state: 'failed', start: null, end: null }] },
    { key: 'd', label: 'Yesterday', runs: [{ state: 'ran', start: '2026-12-21T11:30:00Z', end: '2026-12-21T11:52:00Z' }] },
    { key: 'e', label: 'No runs', runs: [] },
  ])
  const text = (label: string) => screen.getByText(label).closest('li')!.textContent
  expect(container.querySelector('[data-state="ran"]')?.parentElement?.getAttribute('aria-label')).toContain('duration not known')
  expect(text('New state')).toBe('New stateNot verified')
  expect(container.querySelector('[data-state="unverified"]')).toBeNull()
  expect(text('No end')).toBe('No endNot known')
  expect(text('No start')).toBe('No startTime not knownNot knownFailed')
  expect(text('Yesterday')).toBe('YesterdayOutside this windowOutsideMon 11:52')
  expect(text('No runs')).toBe('No runsNot known')
  expect(screen.getByRole('img', { name: 'Last run not known' })).toBeTruthy()
  expect(screen.queryByRole('img', { name: 'No runs' })).toBeNull()
  rerender(<NightTimeline rows={[]} from="soon" to={NOW} now={NOW} />)
  expect(container.textContent).toBe('Period not known')
})

test('a run in progress and a closer word keep their own text', () => {
  night([
    { key: 'a', label: 'Earnings', runs: [{ state: 'running', start: '2026-12-22T08:00:00Z' }] },
    { key: 'b', label: 'FX', runs: [{ state: 'unverified', word: 'Cancelled', start: '2026-12-22T08:10:00Z', end: '2026-12-22T08:11:00Z' }] },
    { key: 'c', label: 'Sources', runs: [{ state: 'failed', start: '2026-12-21T23:10:00Z', end: '2026-12-21T23:32:00Z' }] },
  ])
  expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual(['SourcesFailed 23:32', 'EarningsRunning', 'FXCancelled'])
})

test('an hour leaves by halves, so the ones that stay are evenly apart', () => {
  const { container } = night([])
  const hours = [...container.querySelectorAll<HTMLElement>('[style*="--share-width"]')]
  const share = (text: string) => Number(hours.find(node => node.textContent === text)!.style.getPropertyValue('--share-width'))
  expect(hours.map(node => node.textContent)).toEqual(['18:00', '21:00', '00:00', '03:00', '06:00', '09:00'])
  expect([share('21:00'), share('03:00'), share('09:00')]).toEqual([share('21:00'), share('21:00'), share('21:00')])
  expect([share('00:00') / share('21:00'), share('06:00') / share('21:00')].map(Math.round)).toEqual([2, 4])
  // The first one stays at any width.
  expect(share('18:00')).toBeGreaterThan(100)
})

test('a run that has only a word draws nothing', () => {
  const start = '2026-12-21T20:00:00Z'
  const { container } = night([
    { key: 'a', label: 'A', runs: [{ state: 'word_only', word: 'Paused', start }] },
    { key: 'b', label: 'B', runs: [{ state: 'word_only', word: 'Cancelling', start }] },
    { key: 'c', label: 'C', runs: [{ state: 'word_only', word: 'Pending' }] },
    { key: 'd', label: 'D', runs: [{ state: 'word_only', word: 'Not started', start: null }] },
    { key: 'e', label: 'E', runs: [{ state: 'word_only', word: 'No run counted', start: null }] },
    { key: 'f', label: 'F', runs: [{ state: 'running', start: null }] },
    { key: 'g', label: 'G', runs: [{ state: 'zzz' as never, word: 'Healthy', start, end: '2026-12-21T21:00:00Z' }] },
    { key: 'h', label: 'H', runs: [{ state: 'word_only', word: ' ', start }] },
  ])
  expect(screen.getAllByRole('listitem').map(row => row.textContent).sort()).toEqual([
    'APaused', 'BCancelling', 'CPending', 'DNot started', 'ENo run counted', 'FRunning', 'GNot verified', 'HNot verified'])
  expect(container.querySelector('[data-state], [data-missing]')).toBeNull()
})

test('the note of the night is outside the figure, so no line crosses it', () => {
  render(<NightTimeline rows={[]} from="2026-12-21T18:00:00Z" to={NOW} now={NOW} note="Asia prices ran earlier." />)
  const figure = screen.getByRole('list').parentElement!
  expect(figure.querySelector('[aria-hidden] > i')).not.toBeNull()
  expect(figure.contains(screen.getByText('Asia prices ran earlier.'))).toBe(false)
})

test('the key of the night always has its five names', () => {
  render(<NightKey />)
  expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Ran', 'Running', 'Failed', 'Output not verified', 'No run seen'])
})

test('the strip sums up its sessions and an unknown one is not missing', () => {
  const sessions = [
    { date: '2026-12-17', state: 'stored' as const },
    { date: '2026-12-18', state: 'provisional' as never },
    { date: '2026-12-21', state: 'missing' as const },
  ]
  const { container } = render(<><SessionStrip sessions={sessions} now={NOW} /><SessionKey sessions={sessions} /></>)
  const strip = screen.getByRole('img', { name: '1 of 3 sessions stored, Dec 21 missing, Dec 18 not verified' })
  expect([...strip.children].map(node => (node as HTMLElement).title)).toEqual(['Dec 17, stored', 'Dec 18, not verified', 'Dec 21, missing'])
  expect(container.textContent).toContain('Not verified')
  cleanup()
  render(<SessionStrip sessions={[]} now={NOW} />)
  expect(screen.getByText('Sessions not known')).toBeTruthy()
})

const DAYS: PriceDay[] = [
  { date: '2026-12-15', state: 'stored', close: 630.08 },
  { date: '2026-12-16', state: 'stored', close: 629.24 },
  { date: '2026-12-17', state: 'missing', close: null },
  { date: '2026-12-18', state: 'stored', close: 625.45 },
  { date: '2026-12-21', state: 'unknown', close: null },
]

function plot() {
  const node = screen.getByRole('img', { name: /^Close, EUR/ })
  vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 500 } as DOMRect)
  return node
}

// jsdom has no PointerEvent, so the type and the position are set by hand.
function pointer(node: Element, type: string, clientX: number, pointerType: string) {
  const event = new MouseEvent(type, { bubbles: true, clientX, relatedTarget: document.body })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  fireEvent(node, event)
}

test('the price line breaks at a session without a close', () => {
  const { container } = render(<PriceLine label="Close, EUR" days={DAYS} now={NOW} />)
  const lines = [...container.querySelectorAll('path')].map(path => path.getAttribute('d')!)
  expect(lines.at(-1)!.match(/M/g)).toHaveLength(2)
  expect(lines.at(-1)).toMatch(/h0$/)
  expect(plot().getAttribute('aria-label')).toBe('Close, EUR, 5 sessions to Dec 21, from 625.45 to 630.08. 2 without a close. Arrow keys read each session.')
})

test('a close between two gaps has a mark of its own', () => {
  const marks = (days: PriceDay[]) => {
    const { container, unmount } = render(<PriceLine label="Close, EUR" days={days} now={NOW} />)
    const d = container.querySelector('path[data-alone]')?.getAttribute('d') ?? null
    unmount()
    return d
  }
  expect(marks(DAYS)!.match(/h0/g)).toHaveLength(1)
  expect(marks([DAYS[0]])!.match(/h0/g)).toHaveLength(1)
  expect(marks(DAYS.slice(0, 2))).toBeNull()
})

test('the arrows read every session, also the ones without a close', async () => {
  const user = userEvent.setup()
  const { container } = render(<PriceLine label="Close, EUR" days={DAYS} now={NOW} />)
  await user.tab()
  expect(screen.getByText('Dec 21, not verified')).toBeTruthy()
  await user.keyboard('{ArrowLeft}')
  expect(container.querySelector('[aria-live]')?.textContent).toBe('Dec 18  625.45')
  await user.keyboard('{ArrowLeft}')
  expect(container.querySelector('[aria-live]')?.textContent).toBe('Dec 17, close missing')
  await user.keyboard('{Home}{ArrowLeft}')
  expect(container.querySelector('[aria-live]')?.textContent).toBe('Dec 15  630.08')
  await user.tab()
  expect(container.querySelector('[aria-live]')?.textContent).toBe('')
})

test('the mouse reads while it is over the line and a tap stays', () => {
  render(<PriceLine label="Close, EUR" days={DAYS} now={NOW} />)
  const line = plot()
  pointer(line, 'pointermove', 250, 'mouse')
  expect(screen.getByText('Dec 16 629.24')).toBeTruthy()
  pointer(line, 'pointerout', 250, 'mouse')
  expect(screen.queryByText('Dec 16 629.24')).toBeNull()
  pointer(line, 'pointerdown', 120, 'touch')
  fireEvent.focus(line)
  pointer(line, 'pointerout', 120, 'touch')
  expect(screen.getByText('Dec 15 630.08')).toBeTruthy()
})

test('without a single close there is no line, and the sessions still show', () => {
  const { container } = render(<PriceLine label="Close, EUR" days={DAYS.map(day => ({ ...day, close: null }))} now={NOW} />)
  expect(screen.getByText('No close to show')).toBeTruthy()
  expect(container.querySelector('path')).toBeNull()
  expect(screen.getByRole('img', { name: /sessions stored/ })).toBeTruthy()
})

test('a timeline links its events and says what was read when there are none', () => {
  const { container, rerender } = render(<Timeline now={NOW} empty="No repair job names MC.PA." more="Older jobs may exist" events={[
    { key: 'a', at: '2026-12-22T07:44:00Z', text: 'Prices dry run completed', link: { href: '/data/jobs/a', label: 'Repair job' } },
    { key: 'b', at: null, text: 'Earnings repair failed', status: { status: 'failed' } },
  ]} />)
  expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['Dec 22, 07:44Prices dry run completedRepair job', 'Not recordedEarnings repair failed'])
  expect(container.querySelector('[data-mark="failed"]')).not.toBeNull()
  expect(container.textContent).toContain('Older jobs may exist')
  rerender(<Timeline now={NOW} empty="No repair job names MC.PA." events={[]} />)
  expect(container.textContent).toBe('No repair job names MC.PA.')
})

test('an event with a state outside the list has the unknown mark', () => {
  const { container } = render(<Timeline now={NOW} empty="None" events={[
    { key: 'a', at: null, text: 'New', status: { status: 'WEIRD' } as never },
    { key: 'b', at: null, text: 'Calm', status: { status: 'normal' } as never },
    { key: 'c', at: null, text: 'Done', status: { status: 'normal', label: 'Completed' } },
  ]} />)
  expect([...container.querySelectorAll('li')].map(item => item.querySelector('svg')?.dataset.mark ?? null)).toEqual(['unknown', 'unknown', null])
})
