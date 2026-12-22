// @vitest-environment jsdom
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

vi.mock('next/link', () => ({
  default: ({ prefetch, href, children }: { prefetch?: unknown; href: string; children: ReactNode }) => <a href={href} data-prefetch={String(prefetch)}>{children}</a>,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/customers/1', useSearchParams: () => new URLSearchParams() }))

afterEach(cleanup)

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
