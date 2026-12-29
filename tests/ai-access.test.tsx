// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AiAccessPage from '@/app/(admin)/access/ai/page'
import { AdminPermissionsProvider } from '@/components/admin/AdminPermissions'
import { writeWaits } from '@/components/ui/ConfirmDialog'
import { permittedOperations } from '@/lib/admin-api/operations'
import { parseAiSwitches } from '@/lib/answers/ai-switches'

// The switches of what AIs may reach, with answers as the backend contract writes them.

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', async original => ({ ...await original<typeof import('next/navigation')>(), useRouter: () => router, usePathname: () => window.location.pathname, useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: 'fixture-user', getToken: async () => 'fixture-token' }) }))

const READ = 'GET /v1/admin/ai-access/switches', WRITE = 'POST /v1/admin/ai-access/switches'
const item = (channel: string, changes: object = {}) => ({ channel, on: true, licensed: true, changed_at: '2026-12-29T10:00:00Z', ...changes })
const row = (kind: string, key: string, label: string, changes: [object?, object?] = [], needs: string[] = []) => ({ kind, key, label, needs, description: `About ${label}`, feature: null, switches: [item('site', changes[0]), item('connector', changes[1])] })
const closed = { on: false, licensed: false, changed_at: null }
const answered = (changes: object = {}) => ({
  stopped: false, doors: [{ channel: 'site', feature: 'assistant.chat', state: 'released' }, { channel: 'connector', feature: 'ai.connector', state: 'released' }],
  rows: [row('tool', 'company_brief', 'Company brief'), row('tool', 'company_filings', 'Company filings', [{}, { on: false }]), row('data', 'market_price', 'Market prices', [closed, closed])], ...changes,
})

let permissions: string[], reading: () => Response, writing: () => Response | Promise<Response>, bodies: unknown[]
beforeEach(() => {
  permissions = ['backoffice.access', READ, WRITE]; reading = () => Response.json(answered()); bodies = []
  vi.clearAllMocks(); writeWaits.clear()
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { if (this.open) { this.open = false; this.dispatchEvent(new Event('close')) } }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubEnv('BACKEND_BASE_URL', 'https://backend.fixture.invalid')
  vi.stubGlobal('fetch', async (url: URL | string, init?: RequestInit) => {
    if (typeof url === 'string') { expect(url).toBe('/api/admin/ai-access.turn'); bodies.push(JSON.parse(String(init?.body))); return writing() }
    return url.pathname === '/v1/admin/me' ? Response.json({ user_id: '0d3f3c1e-52f3-4a0b-8a51-1f0a6e1d9c20', permissions }) : reading()
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); window.history.replaceState(null, '', '/') })

const show = async (selected?: string) => {
  window.history.replaceState(null, '', `/access/ai${selected ? `?selected=${selected}` : ''}`)
  render(<AdminPermissionsProvider operations={permittedOperations(permissions)}>{await AiAccessPage()}</AdminPermissionsProvider>)
}
const panel = () => within(screen.getByRole('complementary', { name: 'Detail' }))
const text = () => document.body.textContent ?? ''
const press = (name: string) => fireEvent.click(panel().getByRole('button', { name }))
const confirm = (name: string) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))

test('each tool and kind of data says where it is on', async () => {
  await show()
  const rows = screen.getAllByRole('row').map(line => within(line).queryAllByRole('gridcell').map(cell => cell.textContent)).filter(cells => cells.length >= 2).map(cells => cells.slice(-2).map(words => words!.replace(/^(?:Site assistant|Connected AIs) /, '')))
  expect(rows).toEqual(expect.arrayContaining([['On', 'On'], ['On', 'Off'], ['Off', 'Off']]))
  for (const words of ['Tools', 'Kinds of data', 'Site assistant', 'Connected AIs', 'Something new starts off']) expect(text()).toContain(words)
  expect(text()).not.toContain('only in tests')
})

test('what limits every switch is said above them', async () => {
  reading = () => Response.json(answered({ stopped: true, doors: [{ channel: 'site', state: 'internal' }, { channel: 'connector', state: 'qa' }] }))
  await show()
  for (const words of ['Site assistant: stopped on the server.', 'Site assistant: open to the team only.', 'Connected AIs: open only in tests.']) expect(text()).toContain(words)
})

test('a switch is turned once, after a question, and the page is read again', async () => {
  await show('tool:company_brief')
  press('Turn off Company brief for Connected AIs')
  expect(bodies).toEqual([])
  expect(screen.getByRole('dialog').textContent).toContain('No AI can reach this from its next call.')
  writing = () => Response.json({ channel: 'connector', kind: 'tool', key: 'company_brief', on: false })
  confirm('Turn off')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(bodies).toEqual([{ channel: 'connector', kind: 'tool', key: 'company_brief', on: false }])
  expect(router.refresh).toHaveBeenCalled()
})

test('data without a known licence is turned like any other, after a warning', async () => {
  await show('data:market_price')
  expect(panel().getAllByText(/no licence that lets this data go to an AI/)).toHaveLength(2)
  expect(panel().getByText(/No tool sends this data yet/)).toBeTruthy()
  press('Turn on Market prices for Connected AIs')
  for (const words of ['We know of no licence', 'Nothing goes out yet']) expect(screen.getByRole('dialog').textContent).toContain(words)
  writing = () => Response.json({ channel: 'connector', kind: 'data', key: 'market_price', on: true })
  confirm('Turn on')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(bodies).toEqual([{ channel: 'connector', kind: 'data', key: 'market_price', on: true }])
})

test('data that a tool sends does not say that none does', async () => {
  reading = () => Response.json(answered({ rows: [row('tool', 'prices', 'Prices', [], ['market_price']), row('data', 'market_price', 'Market prices', [closed, closed])] }))
  await show('data:market_price')
  expect(text()).not.toContain('No tool sends this data')
  press('Turn on Market prices for Connected AIs')
  expect(screen.getByRole('dialog').textContent).toContain('can reach this from their next call. We know of no licence')
})

test('a tool whose data is off says so, and names it', async () => {
  reading = () => Response.json(answered({ rows: [row('tool', 'company_brief', 'Company brief', [], ['sec_fact', 'gone']), row('data', 'sec_fact', 'SEC figures', [{}, { on: false }])] }))
  await show('tool:company_brief')
  expect(text()).toContain('On, needs data')
  expect(panel().getByText('Not offered until this data is on: gone.')).toBeTruthy()
  expect(panel().getByText('Not offered until this data is on: SEC figures, gone.')).toBeTruthy()
})

test('what is on without a known licence keeps saying so', async () => {
  reading = () => Response.json(answered({ rows: [row('data', 'market_price', 'Market prices', [{ licensed: false }, closed])] }))
  await show('data:market_price')
  expect(panel().getByText('On, no licence')).toBeTruthy()
  expect(panel().getAllByRole('button', { name: /^Turn / }).map(button => button.getAttribute('aria-label'))).toEqual(['Turn off Market prices for Site assistant', 'Turn on Market prices for Connected AIs'])
})

test('who may only read sees the switches and cannot turn them', async () => {
  permissions = ['backoffice.access', READ]
  await show('tool:company_filings')
  const button = panel().getByRole<HTMLButtonElement>('button', { name: 'Turn on Company filings for Connected AIs' })
  expect(button.disabled).toBe(true)
  expect(panel().getAllByText(WRITE)).toHaveLength(2)
})

test('a refusal says that nothing changed, and any other failure is not known', async () => {
  for (const [response, words] of [
    [() => Response.json({ message: 'x' }, { status: 409 }), 'The backend refused the change. Nothing changed.'],
    [() => Response.json({ message: 'x' }, { status: 403 }), 'You can’t change this.'], [() => Response.json({}, { status: 503 }), "We don't know if it was sent"],
    // An answer that does not show the change proves nothing.
    [() => Response.json({ channel: 'connector', kind: 'tool', key: 'company_filings', on: false }), "We don't know if it was sent"], [() => Response.json({}), "We don't know if it was sent"],
  ] as [() => Response, string][]) {
    writing = response
    await show('tool:company_filings')
    press('Turn on Company filings for Connected AIs')
    confirm('Turn on')
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain(words))
    cleanup()
  }
})

test('an answer with a door this page does not know, or without one, is malformed', () => {
  expect(parseAiSwitches(answered()).rows).toHaveLength(3)
  for (const changes of [{ doors: [] }, { doors: [{ channel: 'email', state: 'released' }] }, { stopped: 'no' }, { rows: [{ ...row('tool', 'a', 'A'), switches: [item('site')] }] }, { rows: [{ ...row('tool', 'a', 'A'), switches: [item('site'), item('site')] }] }, { rows: [row('other', 'a', 'A')] }])
    expect(() => parseAiSwitches(answered(changes)), JSON.stringify(changes)).toThrow()
})

test('a page that cannot be read says why', async () => {
  for (const [response, words] of [[() => Response.json({}, { status: 503 }), 'AI access could not be read'], [() => Response.json({}, { status: 404 }), 'Not on this backend yet'], [() => Response.json({}), 'The answer could not be read']] as [() => Response, string][]) {
    reading = response
    await show()
    expect(text()).toContain(words)
    cleanup()
  }
})
