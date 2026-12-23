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
    expect(calls.map(url => url.split('?')[0])).toEqual([`/api/admin/${operation}/AAPL`])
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
