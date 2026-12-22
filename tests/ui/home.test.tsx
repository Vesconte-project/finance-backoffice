// @vitest-environment jsdom
import { isValidElement } from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import ErrorText from '@/components/ui/ErrorText'
import HomePage, { HomeSection } from '@/components/ui/HomePage'
import Icon from '@/components/ui/Icon'
import { QuietFact } from '@/components/ui/MissingValue'
import ProblemList, { type Problem } from '@/components/ui/ProblemList'
import RowList from '@/components/ui/RowList'
import SidePanel from '@/components/ui/SidePanel'
import { toRowViews } from '@/components/ui/table-view'

afterEach(cleanup)

const problem: Problem = {
  key: 'a', mark: 'failed', effect: 'Source data may be incomplete', subject: 'Nightly sources', failure: 'failed',
  text: 'after 22 min', since: 'Mon 23:32', owner: 'data-ops', clearsWhen: 'A full run completes', action: <a href="/run">See the run</a>,
}

test('the home has one title, its parts and a heading for each section', () => {
  const { container } = render(
    <HomePage title="1 problem" parts={['9 ran']} columns={[
      <HomeSection key="1" title="Last night" phone={3}>a</HomeSection>,
      <HomeSection key="2" title="Coverage" note="412 tickers" phone={4}>b</HomeSection>,
      <HomeSection key="3" title="Waiting on an admin" phone={1}>c</HomeSection>,
    ]} />,
  )
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1 problem')
  expect(screen.getAllByRole('heading', { level: 2 }).map(node => node.textContent)).toEqual(['Last night', 'Coverage', 'Waiting on an admin'])
  expect([...container.querySelectorAll('[data-phone]')].map(node => node.getAttribute('data-phone'))).toEqual(['3', '4', '1'])
})

test('a problem says its effect, its cause and what clears it', () => {
  render(<ProblemList items={[problem]} />)
  const text = screen.getByRole('listitem').textContent
  expect(text).toContain('Source data may be incomplete')
  expect(text).toContain('Nightly sources failed after 22 min')
  expect(text).toContain('data-ops, clears when a full run completes')
  expect(screen.getByRole('link', { name: 'See the run' })).toBeTruthy()
})

test('an owner or a condition that is not known is said, never left blank', () => {
  render(<ProblemList items={[{ ...problem, owner: null, clearsWhen: null }]} />)
  expect(screen.getByRole('listitem').textContent).toMatch(/not known/i)
})

test('only the row above a consequence draws the line', () => {
  const { container } = render(<ProblemList items={[problem, { ...problem, key: 'b', causedByPrevious: true }, { ...problem, key: 'c' }]} />)
  expect([...container.querySelectorAll('li')].map(node => node.hasAttribute('data-cause'))).toEqual([true, false, false])
})

test('a row without a value shows the missing mark and keeps a zero', () => {
  render(<RowList items={[{ label: 'Requests', value: 0, href: '/universe/requests' }, { label: 'Backup', value: null }]} />)
  const [requests, backup] = screen.getAllByRole('listitem')
  expect(requests.textContent).toBe('Requests0')
  expect(within(requests).getByRole('link').getAttribute('href')).toBe('/universe/requests')
  expect(backup.querySelector('[data-missing]')).toBeTruthy()
})

test('a value that would be drawn as a blank is missing', () => {
  const values = [undefined, '', '  ', false, Number.NaN, []]
  render(<RowList items={values.map((value, index) => ({ label: `Row ${index}`, value }))} />)
  expect(screen.getAllByRole('listitem').map(row => row.textContent)).toEqual(values.map((_, index) => `Row ${index}Not known`))
})

test('the owner has its own column, which is not blank when nobody knows it', () => {
  const { container } = render(<ProblemList items={[{ ...problem, owner: null, clearsWhen: null }]} />)
  expect([...container.querySelectorAll('li > div')].map(node => node.textContent).filter(text => /^(?:Owner|Clears when) /.test(text!)))
    .toEqual(['Owner Not known', 'Clears when Not known'])
})

test('an error is shown as it came', () => {
  render(<ErrorText>Worker did not answer in 30 s.</ErrorText>)
  expect(screen.getByText('Worker did not answer in 30 s.')).toBeTruthy()
})

test('the context of an identified object goes before its state, and after it for a run', () => {
  const { container, rerender } = render(<SidePanel title="Sony Group" identifier="6758.T" meta="Tokyo" status={{ status: 'missing', label: '2 missing' }} />)
  expect(container.querySelector('header')?.textContent).toContain('6758.TTokyo2 missing')
  rerender(<SidePanel title="Nightly sources" meta="last run Mon 23:10" status={{ status: 'failed' }} />)
  expect(container.querySelector('header')?.textContent).toContain('Failedlast run Mon 23:10')
})

test('the cells of a table have keys, so a server component can send them', () => {
  const [row] = toRowViews({ rows: [{ id: 'a' }], rowKey: item => item.id, columns: [
    { key: 'one', label: 'One', render: item => <b>{item.id}</b> }, { key: 'two', label: 'Two', render: () => <QuietFact fact="Not counted" /> },
  ] })
  expect(row.cells.map(cell => isValidElement(cell) && cell.key)).toEqual(['one', 'two'])
})

test('an icon keeps a line of 1.5 px at every size', () => {
  for (const size of [12, 14, 16, 19] as const) for (const name of ['home', 'close'] as const) {
    const svg = render(<Icon name={name} size={size} />).container.querySelector('svg')!
    const box = Number(svg.getAttribute('viewBox')!.split(' ')[2])
    expect((Number(svg.getAttribute('stroke-width')) * size) / box).toBeCloseTo(1.5)
  }
})
