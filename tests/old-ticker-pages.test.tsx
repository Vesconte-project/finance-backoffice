// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import OldPagesLayout from '@/app/(admin)/(old)/layout'
import { CorporateActionsWorkspace } from '@/components/corporate-actions/CorporateActionsWorkspace'
import { EarningsEventsWorkspace } from '@/components/earnings-events/EarningsEventsWorkspace'
import { FilingsWorkspace } from '@/components/filings/FilingsWorkspace'
import { FinancialStatementsWorkspace } from '@/components/financial-statements/FinancialStatementsWorkspace'
import { MarketMetricsWorkspace } from '@/components/market-metrics/MarketMetricsWorkspace'
import AdminShell from '@/components/shell/AdminShell'

// Every old page of one ticker, with its address and the first operation it must call.
const PAGES = [
  ['/filings', 'market.filings', FilingsWorkspace], ['/financial-statements', 'market.financial-statements', FinancialStatementsWorkspace],
  ['/corporate-actions', 'market.corporate-actions', CorporateActionsWorkspace], ['/earnings-events', 'market.earnings-events', EarningsEventsWorkspace],
  ['/market-metrics', 'market.market-metrics', MarketMetricsWorkspace],
] as const

let pathname = '/'
vi.mock('@clerk/nextjs', () => ({ useUser: () => ({ user: null }) }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push: () => {} }) }))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

async function read(Page: typeof PAGES[number][2], answer: () => Response) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => { calls.push(url); return answer() })
  const { container, unmount } = render(<Page adminActor="fixture" />)
  await waitFor(() => { if (screen.queryByRole('button', { name: 'Loading' })) throw new Error('still loading') })
  const html = container.innerHTML
  unmount()
  return { html, calls }
}

// What only a reading can prove: a count of zero, a state, or that nothing exists.
const CLAIMS = [/badge completed/, />0</, /\b0 rows\b/, /match these filters/]

test.each(PAGES)('%s states nothing it did not read', async (_path, operation, Page) => {
  for (const answer of [() => Response.json({ message: 'fixture' }, { status: 500 }), () => Response.json({})]) {
    const { html, calls } = await read(Page, answer)
    // The list of results also asks which versions are in force.
    expect(calls.map(url => url.split('?')[0])).toEqual(Array(Page === EarningsEventsWorkspace ? 2 : 1).fill(`/api/admin/${operation}/AAPL`))
    for (const claim of CLAIMS) expect(html).not.toMatch(claim)
  }
})

test.each(PAGES)('%s writes a zero it did read', async (_path, _operation, Page) => {
  const { html } = await read(Page, () => Response.json({ available: true, count: 0, rows: [] }))
  expect(html).toMatch(/\b0 rows</)
  expect(html).toMatch(/match these filters/)
  expect(html).not.toMatch(/Not read/)
})

test.each(PAGES)('%s does not count rows declared unavailable', async (_path, _operation, Page) => {
  const { html } = await read(Page, () => Response.json({ available: false, reason: 'table_absent', count: 0, rows: [] }))
  expect(html).toMatch(/unknown rows/)
  expect(html).toMatch(/badge failed">unavailable/)
  for (const claim of CLAIMS) expect(html).not.toMatch(claim)
})

test.each(PAGES)('%s has one title and stays light inside the shell', async (path, _operation, Page) => {
  pathname = path
  vi.stubGlobal('fetch', async () => Response.json({}))
  render(<AdminShell permissions={[]} environment={null} now="2026-07-22T09:02:00Z"><OldPagesLayout><Page adminActor="fixture" /></OldPagesLayout></AdminShell>)
  const title = await screen.findByRole('heading', { level: 1 })
  expect(title.closest('.old-pages')?.getAttribute('data-theme')).toBe('light')
})

test('the list of results says when in the words of the site, and which versions are old', async () => {
  const row = (eventId: string, day: string) => ({ eventId, fiscalPeriod: '2026Q4', eventStatus: 'estimated', reportDate: day, reportTime: 'raw-time', timezone: 'raw-zone', isConfirmed: false,
    when: { day, hour: '16:05', until: null, lastDay: null, hourIs: 'exact', timezone: 'America/New_York', at: `${day}T21:05:00Z`, state: 'due', dayIs: null, knownOn: '2026-11-10' } })
  const list = (...rows: object[]) => Response.json({ available: true, count: rows.length, rows })
  const now = row('now', '2026-11-12'), old = row('old', '2026-11-11')
  const shown = async (latest: () => Response) => {
    vi.stubGlobal('fetch', async (url: string) => new URL(url, 'https://fixture.invalid').searchParams.get('latestOnly') === 'true' ? latest() : list(now, old))
    const { unmount } = render(<EarningsEventsWorkspace adminActor="fixture" />)
    await screen.findAllByText('2026Q4')
    const rows = screen.getAllByRole('row').slice(1).map(item => item.textContent)
    unmount()
    return rows
  }
  const [first, second] = await shown(() => list(now))
  expect(first).toContain('Expected Nov 12, 2026 · we have no figure yet21:05 UTC · hour given by the source · read on Nov 10, 2026')
  expect(first).not.toContain('old version')
  expect(second).toContain('Nov 11, 2026 · 16:05, New York time21:05 UTC')
  expect(second).toContain('old version')
  expect(first + second!).not.toMatch(/raw-|confirmed/)
  for (const said of await shown(() => Response.json({}, { status: 500 }))) {
    expect(said).toContain('version in force not read')
    expect(said).not.toMatch(/no figure yet|old version/)
  }
})
