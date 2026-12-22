// @vitest-environment jsdom
import { useState } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import CommandPalette, { type LoadPaletteIndex } from '@/components/ui/CommandPalette'
import { identifierFromRoute, isInternalRoute, mayBeRemembered, parseRecent, RECENT_KEY, searchPalette, shortId, withRecent, type PaletteItem } from '@/lib/ui/palette'

// jsdom has no showModal. This keeps the open state only: the top layer, the backdrop and
// the inert page need a real browser.
function installDialog() {
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
}

beforeAll(installDialog)
beforeEach(() => localStorage.clear())
afterEach(cleanup)

const PAGES: PaletteItem[] = [
  { type: 'Page', name: 'Tickers', identifier: 'Universe', href: '/universe' },
  { type: 'Page', name: 'Pipelines', identifier: 'Operations', href: '/operations' },
]
const INDEX: PaletteItem[] = [
  { type: 'Ticker', name: 'LVMH Moët Hennessy', identifier: 'MC.PA', href: '/tickers/MC.PA' },
  { type: 'Ticker', name: 'Novo Nordisk', identifier: 'NVO', href: '/tickers/NVO' },
  { type: 'Pipeline', name: 'Europe prices', identifier: 'market-daily.eu', href: '/operations?selected=market-daily.eu' },
  { type: 'Account', name: 'Account', identifier: '0d95ea94', href: '/customers/0d95ea94' },
]

function Page({ loadIndex, onNavigate = () => {} }: { loadIndex?: LoadPaletteIndex; onNavigate?: (href: string) => void }) {
  const [open, setOpen] = useState(false)
  return <><button type="button" onClick={() => setOpen(true)}>Open</button>
    <CommandPalette open={open} onClose={() => setOpen(false)} onNavigate={onNavigate} pages={PAGES} loadIndex={loadIndex} /></>
}

const options = () => screen.queryAllByRole('option').map(node => node.textContent)
const selected = () => screen.getByRole('option', { selected: true }).textContent
const open = async (user = userEvent.setup()) => {
  await user.click(screen.getByRole('button', { name: 'Open' }))
  return user
}

test('reads the index once, whatever is typed and however often it opens', async () => {
  const loadIndex = vi.fn(async () => INDEX)
  render(<Page loadIndex={loadIndex} />)
  const user = await open()
  await user.keyboard('novo')
  expect(options()).toEqual(['TickerNovo NordiskNVO'])
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open' }))
  await open(user)
  await user.keyboard('moet')
  expect(options()).toEqual(['TickerLVMH Moët HennessyMC.PA'])
  expect(loadIndex).toHaveBeenCalledTimes(1)
})

test('the arrows go round, the field says which row is active, and Enter opens it', async () => {
  const onNavigate = vi.fn()
  render(<Page loadIndex={async () => INDEX} onNavigate={onNavigate} />)
  const user = await open()
  await user.keyboard('e')
  const first = selected()
  await user.keyboard('{ArrowUp}')
  expect(selected()).toBe(options().at(-1))
  await user.keyboard('{ArrowDown}')
  expect(selected()).toBe(first)
  await user.clear(screen.getByRole('combobox'))
  await user.keyboard('market-daily')
  expect(screen.getByRole('combobox').getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { selected: true }).id)
  await user.keyboard('{Enter}')
  expect(onNavigate.mock.calls).toEqual([['/operations?selected=market-daily.eu']])
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('without a match Enter does nothing', async () => {
  const onNavigate = vi.fn()
  render(<Page loadIndex={async () => INDEX} onNavigate={onNavigate} />)
  const user = await open()
  await user.keyboard('zzz{Enter}')
  expect(screen.getByText('No match')).toBeTruthy()
  expect(onNavigate).not.toHaveBeenCalled()
})

test('a failed index is said, pages still work, and only the person asks again', async () => {
  const loadIndex = vi.fn<LoadPaletteIndex>().mockRejectedValueOnce(new Error('503')).mockResolvedValue(INDEX)
  render(<Page loadIndex={loadIndex} />)
  const user = await open()
  await user.keyboard('nvo')
  expect(screen.getByText('No match in pages')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('could not be read')
  expect(loadIndex).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(options()).toEqual(['TickerNovo NordiskNVO'])
  expect(screen.queryByRole('status')).toBeNull()
})

test('an index read in part is said, and one without a readable item was not read', async () => {
  const strange = { kind: 'ticker', symbol: 'SAP.DE' } as unknown as PaletteItem
  const loadIndex = vi.fn<LoadPaletteIndex>().mockResolvedValueOnce([strange]).mockResolvedValueOnce([strange, ...INDEX]).mockResolvedValue(INDEX)
  render(<Page loadIndex={loadIndex} />)
  const user = await open()
  await user.keyboard('sap')
  expect(screen.getByText('No match in pages')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('The search index could not be read.')
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(screen.getByText('No match in what was read')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('Part of the search index could not be read.')
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(screen.getByText('No match')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  expect(loadIndex).toHaveBeenCalledTimes(3)
})

test('an index with nothing in it was read', async () => {
  render(<Page loadIndex={async () => []} />)
  const user = await open()
  await user.keyboard('sap')
  expect(screen.getByText('No match')).toBeTruthy()
})

test('recent keeps only type, name and route, and never an account', async () => {
  render(<Page loadIndex={async () => INDEX} />)
  const user = await open()
  await user.keyboard('0d95{Enter}')
  expect(localStorage.getItem(RECENT_KEY)).toBeNull()
  await open(user)
  await user.keyboard('mc.pa{Enter}')
  expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)).toEqual([{ type: 'Ticker', name: 'LVMH Moët Hennessy', href: '/tickers/MC.PA' }])
  await open(user)
  expect(screen.getByText('Recently opened')).toBeTruthy()
  expect(options()).toEqual(['TickerLVMH Moët HennessyMC.PA'])
})

test('a recent page that this person can no longer open is not offered', async () => {
  localStorage.setItem(RECENT_KEY, JSON.stringify([{ type: 'Page', name: 'Audit log', href: '/access/audit' }, { type: 'Page', name: 'Tickers', href: '/universe' }]))
  render(<Page />)
  await open()
  expect(options()).toEqual(['PageTickersUniverse'])
})

test('private routes are refused by route as well as by type', () => {
  const allowed = ['/customers', '/customers/usage', '/access/private', '/tickers/MC.PA', '/operations?selected=dataops-daily']
  const refused = ['/customers/abc', '/customers/usage/x', '/customers?selected=abc', '/%63ustomers/abc', '/access/private?id=1', '/access/private/x', '/x/../customers/abc', 'https://example.com', '//example.com', '/\\example.com']
  expect(allowed.filter(href => !mayBeRemembered({ type: 'Page', href }))).toEqual([])
  expect(refused.filter(href => mayBeRemembered({ type: 'Page', href }))).toEqual([])
  expect(mayBeRemembered({ type: 'Account', href: '/universe' })).toBe(false)
  expect(['javascript:alert(1)', '/a\n/b', '', null].filter(isInternalRoute)).toEqual([])
})

test('the short id of a repair job starts where the jobs differ', () => {
  const job = 'dataops-9c41e07b-61f5-423c-aa8b-56ad0c1ea161'
  expect([shortId(job), identifierFromRoute(`/data/jobs/${job}`), identifierFromRoute(`/data/jobs?selected=${job}`)]).toEqual(Array(3).fill('9c41e07b…a161'))
  // A pipeline has the word in its name.
  expect(['dataops-daily', '0d95ea94-0000-0000-0000-000000003d78', 'MC.PA'].map(shortId)).toEqual(['dataops-daily', '0d95ea94…3d78', 'MC.PA'])
})

test('a damaged recent list is ignored, and the list stays short and without repeats', () => {
  for (const stored of [null, '', '{', '{}', '[1,null]', '[{"type":"Secret","name":"x","href":"/x"}]', '[{"type":"Account","name":"x","href":"/customers/x"}]']) expect(parseRecent(stored)).toEqual([])
  const many = Array.from({ length: 9 }, (_, n): PaletteItem => ({ type: 'Ticker', name: `T${n}`, href: `/tickers/T${n}` }))
  const list = [...many, many[4]].reduce(withRecent, [] as ReturnType<typeof parseRecent>)
  expect(list.map(item => item.name)).toEqual(['T4', 'T8', 'T7', 'T6', 'T5', 'T3'])
})

test('the exact symbol comes first, and a long result is cut and counted', () => {
  const items: PaletteItem[] = [{ type: 'Ticker', name: 'Aflac', identifier: 'AFL', href: '/tickers/AFL' }, { type: 'Ticker', name: 'Ford', identifier: 'F', href: '/tickers/F' }]
  expect(searchPalette(items, ' f ').items.map(item => item.identifier)).toEqual(['F', 'AFL'])
  const many = Array.from({ length: 80 }, (_, n): PaletteItem => ({ type: 'Ticker', name: `Fund ${n}`, href: `/tickers/F${n}` }))
  expect([searchPalette(many, 'fund').items.length, searchPalette(many, 'fund').total]).toEqual([50, 80])
})
