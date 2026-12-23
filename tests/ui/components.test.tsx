// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { BrandLogo, BrandSymbol } from '@/components/brand/Brand'
import Button, { IconButton } from '@/components/ui/Button'
import Checkbox from '@/components/ui/Checkbox'
import Duration from '@/components/ui/Duration'
import FactList from '@/components/ui/FactList'
import LinkButton from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import ObjectHeader from '@/components/ui/ObjectHeader'
import PromptPanel from '@/components/ui/PromptPanel'
import Relations from '@/components/ui/Relations'
import SegmentedControl, { type Segment } from '@/components/ui/SegmentedControl'
import SelectField from '@/components/ui/SelectField'
import Skeleton from '@/components/ui/Skeleton'
import StatusBadge from '@/components/ui/StatusBadge'
import StatusMark from '@/components/ui/StatusMark'
import Tabs from '@/components/ui/Tabs'
import TextField from '@/components/ui/TextField'
import Timestamp from '@/components/ui/Timestamp'
import { STATUSES, type StatusView } from '@/lib/ui/status'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const NOW = '2026-12-22T09:02:00Z'

test('every status has a decorative mark and a word, except normal, which has only its word', () => {
  for (const status of STATUSES) {
    const view: StatusView = status === 'normal' ? { status, label: 'Wrote rows' } : { status }
    const { container, unmount } = render(<StatusBadge {...view} />)
    expect(container.textContent).not.toBe('')
    const mark = container.querySelector('svg')
    if (status === 'normal') expect(mark).toBeNull()
    else expect([mark?.getAttribute('data-mark'), mark?.getAttribute('aria-hidden')]).toEqual([status, 'true'])
    unmount()
  }
})

test('a status from outside the type system is shown as not verified', () => {
  const { container } = render(<StatusBadge {...({ status: 'HEALTHY', label: 'Healthy' } as unknown as StatusView)} />)
  expect(container.textContent).toBe('Not verified')
  expect(container.querySelector('[data-status="unknown"]')).not.toBeNull()
})

test('a missing or unreadable value always says so', () => {
  const { container } = render(<>
    <MissingValue reason="not_read" />
    <Timestamp value={null} format="time" now={NOW} missing="not_recorded" />
    <Timestamp value="soon" format="time" now={NOW} />
    <Duration seconds={null} />
    <Duration seconds={Number.NaN} />
  </>)
  expect([...container.querySelectorAll('[data-missing]')].map(node => node.textContent))
    .toEqual(['Not read here', 'Not recorded', 'Not readable', 'Not known', 'Not known'])
  expect(container.querySelector('time')).toBeNull()
})

test('a time carries its machine value and Lisbon in the title', () => {
  render(<><Timestamp value="2026-07-01T23:30:00Z" format="day" now={NOW} /><Duration seconds={0} /></>)
  const time = screen.getByText('Jul 1')
  expect(time.getAttribute('datetime')).toBe('2026-07-01T23:30:00.000Z')
  expect(time.title).toBe('Jul 1, 2026, 23:30 UTC, 00:30 Lisbon, Jul 2')
  expect(screen.getByText('0 s').getAttribute('datetime')).toBe('PT0S')
})

test('a pending button keeps the focus, says it is sending and sends once', async () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault())
  const click = vi.fn()
  const form = (pending: boolean) => (
    <form onSubmit={submit}><input aria-label="Word" /><Button type="submit" pending={pending} onClick={click}>Retry MC.PA</Button></form>
  )
  const user = userEvent.setup()
  const { rerender } = render(form(false))
  await user.click(screen.getByRole('button', { name: 'Retry MC.PA' }))
  rerender(form(true))
  const button = screen.getByRole('button', { name: 'Sending' })
  expect(document.activeElement).toBe(button)
  expect(button.getAttribute('aria-disabled')).toBe('true')
  await user.click(button)
  await user.type(screen.getByLabelText('Word'), 'x{Enter}')
  expect([submit.mock.calls.length, click.mock.calls.length]).toEqual([1, 1])
})

test('Button is a client component, so a server page can render it pending', () => {
  expect(readFileSync('components/ui/Button.tsx', 'utf8').startsWith("'use client'")).toBe(true)
})

test('buttons do not submit by accident and icon buttons have a name', () => {
  render(<><Button>Cancel</Button><IconButton icon="close" label="Close detail" /></>)
  for (const button of screen.getAllByRole<HTMLButtonElement>('button')) expect(button.type).toBe('button')
  expect(screen.getByRole('button', { name: 'Close detail' })).toBeTruthy()
})

test('an external link opens apart and says so', () => {
  render(<><LinkButton href="/universe">Open ticker</LinkButton><LinkButton href="https://example.com/" external>See run</LinkButton></>)
  expect(screen.getByRole('link', { name: 'Open ticker' }).getAttribute('target')).toBeNull()
  const external = screen.getByRole('link', { name: 'See run (opens in a new tab)' })
  expect([external.getAttribute('target'), external.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer'])
})

test('fields are named by their label and explain an error', async () => {
  const change = vi.fn()
  render(<>
    <TextField label="Type EUROPE to retry" error="Write it in capitals" mono />
    <TextField label="Filter" hideLabel shortcut="/" placeholder="Name or key" />
    <SelectField label="Owner" options={[{ value: '', label: 'Any' }, { value: 'data-ops', label: 'data-ops' }]} onChange={change} />
    <Checkbox label="Include allowed requests" onChange={change} />
    <Checkbox label="Include old ones" unavailable="Only with a period" />
    <SelectField label="Region" options={[{ value: '', label: 'Choose' }]} error="Choose a region" />
  </>)
  const field = screen.getByLabelText('Type EUROPE to retry')
  expect(field.getAttribute('aria-invalid')).toBe('true')
  expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toBe('Write it in capitals')
  expect(screen.getByRole('textbox', { name: 'Filter' }).getAttribute('aria-describedby')).toBeNull()
  const region = screen.getByRole('combobox', { name: 'Region' })
  expect([region.getAttribute('aria-invalid'), document.getElementById(region.getAttribute('aria-describedby')!)?.textContent]).toEqual(['true', 'Choose a region'])
  expect(screen.getByRole('combobox', { name: 'Owner' }).getAttribute('aria-describedby')).toBeNull()
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /^Include old ones/ }).disabled).toBe(true)
  expect(screen.getByText('. Only with a period')).toBeTruthy()
  const user = userEvent.setup()
  await user.selectOptions(screen.getByRole('combobox', { name: 'Owner' }), 'data-ops')
  await user.click(screen.getByRole('checkbox', { name: 'Include allowed requests' }))
  expect(change).toHaveBeenCalledTimes(2)
})

type Filter = 'all' | 'attention' | 'off'
const SEGMENTS: Segment<Filter>[] = [
  { value: 'all', label: 'All', count: 16 }, { value: 'attention', label: 'Needs attention', count: 0 }, { value: 'off', label: 'Off', count: null },
]

test('the segmented control is one tab stop, moved by the keyboard', async () => {
  const change = vi.fn()
  function Host() {
    const [value, setValue] = useState<Filter>('all')
    return <SegmentedControl label="Show" options={SEGMENTS} value={value} onChange={next => { change(next); setValue(next) }} />
  }
  render(<Host />)
  const user = userEvent.setup()
  const radios = within(screen.getByRole('radiogroup', { name: 'Show' })).getAllByRole('radio')
  expect(radios.map(radio => radio.textContent)).toEqual(['All 16', 'Needs attention 0', 'Off, count not known'])
  await user.tab()
  expect(document.activeElement).toBe(radios[0])
  await user.keyboard('{ArrowRight}{End}{ArrowRight}{ArrowLeft}')
  expect(change.mock.calls.flat()).toEqual(['attention', 'off', 'all', 'off'])
  expect(document.activeElement).toBe(radios[2])
  expect(radios.map(radio => radio.tabIndex)).toEqual([-1, -1, 0])
  await user.click(radios[2])
  expect(change).toHaveBeenCalledTimes(4)
  await user.tab()
  expect(document.activeElement).toBe(document.body)
})

test('the bubble moves to the chosen option', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60)
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return 2 + 60 * [...this.parentElement!.querySelectorAll('button')].indexOf(this as HTMLButtonElement)
  })
  const control = (value: Filter) => <SegmentedControl label="Show" options={SEGMENTS} value={value} onChange={() => {}} />
  const { container, rerender } = render(control('all'))
  const bubble = container.querySelector<HTMLElement>('span[aria-hidden]')!
  expect([bubble.style.transform, bubble.style.width]).toEqual(['translateX(2px)', '60px'])
  rerender(control('off'))
  expect(bubble.style.transform).toBe('translateX(122px)')
})

test('one option is not a choice', () => {
  const { container } = render(<>
    <SegmentedControl label="Show" options={[SEGMENTS[0]]} value="all" onChange={() => {}} />
    <Tabs label="Views" current="overview" items={[{ id: 'overview', label: 'Overview', href: '?tab=overview' }]} />
    <Relations items={[]} />
  </>)
  expect(container.textContent).toBe('')
})

test('facts keep zero, name what is missing and copy the whole value', async () => {
  const user = userEvent.setup()
  render(<FactList items={[
    { label: 'Rows', value: 0 }, { label: 'Exchange', value: null, missing: 'not_recorded', copy: 'x' }, { label: 'Country', value: ' ' },
    { label: 'Entity id', value: '0d95ea94…3d78', copy: '0d95ea94-full-3d78', mono: true },
  ]} />)
  expect(screen.getAllByRole('definition').map(node => node.textContent)).toEqual(['0', 'Not recorded', 'Not known', '0d95ea94…3d78'])
  await user.click(screen.getByRole('button', { name: 'Copy Entity id' }))
  expect(await navigator.clipboard.readText()).toBe('0d95ea94-full-3d78')
  expect(await screen.findByText('Entity id copied')).toBeTruthy()
})

test('a copy that the browser refuses is not reported as done', async () => {
  const user = userEvent.setup()
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
  render(<FactList items={[{ label: 'Job id', value: '9c41e07b', copy: '9c41e07b' }]} />)
  await user.click(screen.getByRole('button', { name: 'Copy Job id' }))
  expect(await screen.findByText('Job id not copied')).toBeTruthy()
  expect(screen.queryByText('Job id copied')).toBeNull()
})

test('an object header names the object, hides the normal state and marks the current view', () => {
  render(<ObjectHeader
    name="LVMH" identifier="MC.PA" context="Paris, EUR"
    statuses={[{ status: 'missing', label: 'Earnings missing' }, { status: 'normal', label: 'Completed' }]}
    tabs={{ current: 'overview', items: [{ id: 'overview', label: 'Overview', href: '?tab=overview' }, { id: 'filings', label: 'Filings', href: '?tab=filings' }] }}
  />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('LVMH')
  expect(screen.getByText('Earnings missing')).toBeTruthy()
  expect(screen.queryByText('Completed')).toBeNull()
  const links = within(screen.getByRole('navigation', { name: 'LVMH views' })).getAllByRole('link')
  expect(links.map(link => link.getAttribute('aria-current'))).toEqual(['page', null])
  expect(screen.queryByRole('tab')).toBeNull()
})

test('the states of an object come before what can be done with it', () => {
  const { container } = render(<ObjectHeader name="LVMH" statuses={[{ status: 'missing', label: 'Earnings missing' }]} actions={<button type="button">Dry run repair</button>} />)
  expect(container.textContent).toBe('LVMHEarnings missingDry run repair')
})

test('the current tab is brought into view without moving the page', () => {
  const size = (name: string, value: number) => vi.spyOn(HTMLElement.prototype, name as 'offsetLeft', 'get').mockReturnValue(value)
  const spies = [size('offsetLeft', 400), size('offsetWidth', 60)]
  const { container } = render(<Tabs label="LVMH views" current="b" items={[{ id: 'a', label: 'Overview', href: '?tab=a' }, { id: 'b', label: 'Filings', href: '?tab=b' }]} />)
  expect(container.querySelector('nav')!.scrollLeft).toBe(430)
  for (const spy of spies) spy.mockRestore()
})

test('a relation says what it is before the object', () => {
  render(<Relations items={[{ relation: 'Prices from', href: '/operations?selected=eu', label: 'Europe prices', status: { status: 'unknown' } }]} />)
  expect(screen.getByRole('listitem').textContent).toBe('Prices fromEurope pricesNot verified')
  expect(screen.getByRole('link', { name: 'Europe prices' })).toBeTruthy()
})

test('the constellation breaks with the tone', () => {
  const links = (tone: 'empty' | 'warning' | 'error') => {
    const { container, unmount } = render(<PromptPanel tone={tone} label="Label" title="Title" />)
    const result = [container.querySelectorAll('line').length, container.querySelectorAll('line[data-broken]').length, container.querySelectorAll('svg circle[r="2.3"]').length]
    unmount()
    return result
  }
  expect([links('empty'), links('warning'), links('error')]).toEqual([[0, 0, 12], [12, 1, 12], [9, 3, 12]])
})

test('a line is red only with a mark of a confirmed failure', () => {
  const { container } = render(<>
    <PromptPanel size="line" tone="error" title="Builds could not be read." />
    <PromptPanel size="line" tone="error" mark="stuck" title="A run is stuck." announce />
    <PromptPanel size="line" tone="warning" mark="partial" title="One source did not answer." />
    <PromptPanel size="line" tone="empty" title="Internal plan ends in 25 d." />
  </>)
  expect([...container.querySelectorAll('[data-prompt]')].map(node => node.hasAttribute('data-bad'))).toEqual([false, true, false, false])
  // A ring would look like a choice to make.
  expect(container.querySelector('[data-prompt="empty"] svg')).toBeNull()
  expect(screen.getByRole('status').textContent).toBe('A run is stuck.')
})

test('the brand has one name and placeholders say nothing', () => {
  const { container } = render(<><BrandLogo /><BrandSymbol decorative /><Skeleton /></>)
  expect(screen.getAllByRole('img', { name: 'Vesconte' })).toHaveLength(1)
  expect(container.textContent).toBe('')
})

test('a mark without a drawing is the unknown one', () => {
  for (const mark of ['HEALTHY', 'constructor', 'normal']) {
    const { container, unmount } = render(<StatusMark mark={mark as never} />)
    const svg = container.querySelector('svg')!
    expect([svg.dataset.mark, svg.childElementCount > 0]).toEqual(['unknown', true])
    unmount()
  }
})

test('an object header hides only a normal state that brings its word', () => {
  const { container } = render(<ObjectHeader name="LVMH" statuses={[{ status: 'normal' } as unknown as StatusView, { status: 'normal', label: 'Off' }]} />)
  expect(container.querySelector('header')?.textContent).toBe('LVMHNot verified')
})
