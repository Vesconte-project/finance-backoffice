// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import type { ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import DataTable from '@/components/ui/DataTable'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import NightTimeline from '@/components/ui/NightTimeline'
import Pagination from '@/components/ui/Pagination'
import Relations from '@/components/ui/Relations'
import RowList from '@/components/ui/RowList'
import Tabs from '@/components/ui/Tabs'
import Timeline from '@/components/ui/Timeline'

const link = vi.hoisted(() => ({ pending: false }))
vi.mock('next/link', () => ({
  useLinkStatus: () => ({ pending: link.pending }),
  default: ({ prefetch, href, children, 'aria-current': current }: { prefetch?: unknown; href: string; children: ReactNode; 'aria-current'?: 'page' }) => <a href={href} data-prefetch={String(prefetch)} aria-current={current}>{children}</a>,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/customers/1', useSearchParams: () => new URLSearchParams() }))

afterEach(() => { cleanup(); link.pending = false })

const NOW = '2026-12-22T09:02:00Z'
const href = '/tickers/MC.PA'

// Each read of an account or a ticker is recorded, and a prefetch would record one nobody made.
test.each<[string, ReactNode]>([
  ['a button', <LinkButton key="" href={href}>Open</LinkButton>],
  ['a text link', <TextLink key="" href={href}>Open</TextLink>],
  ['tabs', <Tabs key="" label="Views" current="a" items={[{ id: 'a', label: 'A', href }, { id: 'b', label: 'B', href: `${href}?tab=b` }]} />],
  ['relations', <Relations key="" items={[{ relation: 'Same company', href, label: 'MC.PA' }]} />],
  ['a list of facts', <RowList key="" items={[{ label: 'MC.PA', href, value: 1 }]} />],
  ['a timeline', <Timeline key="" now={NOW} empty="None" events={[{ key: 'a', at: NOW, text: 'x', link: { href, label: 'Open' } }]} />],
  ['a table', <DataTable key="" caption="Tickers" rows={[{ id: 'a' }]} rowKey={row => row.id} rowHref={() => href} columns={[{ key: 'id', label: 'Id', render: row => row.id }]} />],
  ['the night', <NightTimeline key="" now={NOW} from="2026-12-21T18:00:00Z" to={NOW} rows={[{ key: 'a', label: 'A', href, runs: [] }]} />],
  ['pages', <Pagination key="" mode="offset" offset={25} limit={25} count={25} total={100} />],
])('%s reads nothing before it is opened', (_name, element) => {
  render(element)
  const links = screen.getAllByRole('link')
  expect(links.map(link => link.dataset.prefetch)).toEqual(links.map(() => 'false'))
})

const views = [{ id: 'a', label: 'A', href }, { id: 'b', label: 'B', href: `${href}?tab=b` }]

test('a tab that was followed is marked until its page arrives', () => {
  const { rerender } = render(<Tabs label="Views" current="a" items={views} />)
  expect(document.querySelector('[data-pending]')).toBeNull()
  link.pending = true
  rerender(<Tabs label="Views" current="a" items={[...views]} />)
  expect(screen.getByRole('link', { name: 'B' }).querySelector('[data-pending]')).not.toBeNull()
  expect(readFileSync('components/ui/Tabs.module.css', 'utf8')).toContain(':has([data-pending])')
})

test('the current tab is brought into view, sideways only', () => {
  const box = (left: number, right: number) => ({ left, right }) as DOMRect
  const measured = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function measure(this: Element) { return this.tagName === 'NAV' ? box(16, 374) : box(389, 500) })
  render(<Tabs label="Views" current="b" items={views} />)
  expect(screen.getByRole('navigation').scrollLeft).toBe(126)
  measured.mockRestore()
})
