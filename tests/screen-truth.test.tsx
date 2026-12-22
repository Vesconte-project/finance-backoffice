import assert from 'node:assert/strict'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import { afterEach, test, vi } from 'vitest'

type Screen = ComponentType<{ adminActor: string }>
type Props = Record<string, (...values: unknown[]) => void> & { children?: ReactNode }

type Step = (find: (match: (props: Props) => boolean) => Props) => void

function findProps(node: ReactNode, match: (props: Props) => boolean): Props | undefined {
  if (Array.isArray(node)) return node.map(child => findProps(child, match)).find(Boolean)
  const props = (node as ReactElement<Props> | null)?.props
  return props && (match(props) ? props : findProps(props.children, match))
}

// Renders a client screen as a browser would leave it after its first readings,
// without a DOM. The server renderer runs no effect and keeps no state between two
// renders, so both are kept here: state by order of call, as React does.
// Each step then acts on the screen as it is, through the props of one of its elements.
async function renderAfterLoading(load: () => Promise<Screen>, answer: (url: string) => Response, steps: Step[] = []) {
  const calls: string[] = []
  let tree: ReactNode = null
  const slots: unknown[] = []
  let cursor = 0
  let effects: (() => unknown)[] = []
  vi.resetModules()
  vi.doMock('react', async (original) => ({
    ...await original<typeof import('react')>(),
    useState: (initial: unknown) => {
      const slot = cursor++
      if (!(slot in slots)) slots[slot] = typeof initial === 'function' ? (initial as () => unknown)() : initial
      return [slots[slot], (next: unknown) => { slots[slot] = typeof next === 'function' ? (next as (value: unknown) => unknown)(slots[slot]) : next }]
    },
    useEffect: (effect: () => unknown) => { effects.push(effect) },
    useEffectEvent: (callback: unknown) => callback,
  }))
  vi.stubGlobal('window', { setTimeout: (callback: () => void) => { callback(); return 0 }, clearTimeout: () => {},
    setInterval: () => 0, clearInterval: () => {}, history: { replaceState: () => {} } })
  vi.stubGlobal('fetch', async (url: string) => { calls.push(url); return answer(url) })
  try {
    const Screen = await load()
    const { renderToStaticMarkup } = await import('react-dom/server')
    const Probe = () => { tree = (Screen as (props: { adminActor: string }) => ReactNode)({ adminActor: 'fixture' }); return tree }
    const render = () => { cursor = 0; effects = []; return renderToStaticMarkup(<Probe />) }
    // The second round lets a reading that depends on the first one run.
    for (let round = 0; round < 2; round++) {
      render()
      for (const effect of effects) effect()
      await new Promise(resolve => setTimeout(resolve, 5))
    }
    for (const step of steps) {
      render()
      step(match => { const props = findProps(tree, match); assert.ok(props, String(match)); return props })
      await new Promise(resolve => setTimeout(resolve, 5))
    }
    return { html: render(), calls }
  } finally {
    vi.doUnmock('react')
    vi.unstubAllGlobals()
  }
}

const atlas = (tab: string) => async (): Promise<Screen> => {
  vi.doMock('next/navigation', () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams({ tab }) }))
  return (await import('@/components/relationship-map/RelationshipMapHealthWorkspace')).RelationshipMapHealthWorkspace
}

// Every client screen that reads on its own, with the first operation it must call.
const SCREENS: [name: string, operation: string, load: () => Promise<Screen>][] = [
  ['data', 'data-ops.inventory', async () => (await import('@/components/data/DataWorkspace')).default as Screen],
  ['data control', 'data-control.coverage', async () => (await import('@/components/data-control/DataControlWorkspace')).DataControlWorkspace],
  ['entity layer', 'entity-layer.summary', async () => (await import('@/components/entity-layer/EntityLayerWorkspace')).EntityLayerWorkspace],
  ['atlas health', 'relationship-map.source-health', atlas('source-health')],
  ['atlas coverage', 'relationship-map.coverage', atlas('coverage')],
  ['atlas frontier', 'relationship-map.frontier', atlas('frontier')],
  ['daily inference', 'models.daily-inference', async () => (await import('@/app/(admin)/(old)/production/daily-inference/ui')).default as Screen],
  ['filings', 'market.filings/AAPL', async () => (await import('@/components/filings/FilingsWorkspace')).FilingsWorkspace],
  ['financial statements', 'market.financial-statements/AAPL', async () => (await import('@/components/financial-statements/FinancialStatementsWorkspace')).FinancialStatementsWorkspace],
  ['corporate actions', 'market.corporate-actions/AAPL', async () => (await import('@/components/corporate-actions/CorporateActionsWorkspace')).CorporateActionsWorkspace],
  ['earnings events', 'market.earnings-events/AAPL', async () => (await import('@/components/earnings-events/EarningsEventsWorkspace')).EarningsEventsWorkspace],
  ['market metrics', 'market.market-metrics/AAPL', async () => (await import('@/components/market-metrics/MarketMetricsWorkspace')).MarketMetricsWorkspace],
]
afterEach(() => vi.doUnmock('next/navigation'))

// What only a reading can prove: a count of zero, a state, or that nothing exists.
const CLAIMS = [/badge (?:completed|running)/, />0</, /\b0 (?:rows|jobs)\b/, /\bNo [a-z][^<]*\b(?:match|returned|matched|queued|found)\b/, /\bSem \w/]

const noRows = { answer: { available: true, count: 0, rows: [] }, claims: [/\b0 rows</, /match these filters/] }
const ZEROS: Record<string, { answer: unknown; claims: RegExp[] }> = {
  data: { answer: { items: [] }, claims: [/Entities sampled<\/label><div class="metric-value">0</, /No inventory rows match/] },
  'entity layer': { answer: { availability: true, counts: { resolvedCount: 3, provisionalCount: 0, unresolvedCount: 0 }, rows: [], entities: [], sources: [], queueAvailable: true },
    claims: [/Unresolved<\/label><div class="metric-value">0<.*?badge completed">completed/, /No review items currently queued/] },
  'atlas frontier': { answer: { summary: { holdingCount: 0 }, adjacentCandidates: [], untappedThemes: [] }, claims: [/No adjacent candidates were returned/, /No untapped themes were returned/] },
  'daily inference': { answer: { jobs: [] }, claims: [/Jobs<\/label><div class="metric-value">0</, /No daily inference jobs were returned/] },
  filings: noRows, 'financial statements': noRows, 'corporate actions': noRows, 'earnings events': noRows, 'market metrics': noRows,
}

test.each(SCREENS)('%s states nothing it did not read', async (_name, operation, load) => {
  for (const answer of [() => Response.json({ message: 'fixture' }, { status: 500 }), () => Response.json({})]) {
    const { html, calls } = await renderAfterLoading(load, answer)
    assert.equal(calls[0].split('?')[0], `/api/admin/${operation}`)
    for (const claim of CLAIMS) assert.doesNotMatch(html, claim)
  }
})

test.each(SCREENS.filter(([name]) => ZEROS[name]))('%s writes a zero it did read', async (name, _operation, load) => {
  const zero = ZEROS[name]
  const { html } = await renderAfterLoading(load, () => Response.json(zero.answer))
  for (const claim of zero.claims) assert.match(html, claim)
  assert.doesNotMatch(html, /Not read/)
})

test('rows declared unavailable are unknown, whatever the answer counts', async () => {
  for (const [name, , load] of SCREENS.slice(-5)) {
    const { html } = await renderAfterLoading(load, () => Response.json({ available: false, reason: 'table_absent', count: 0, rows: [] }))
    assert.match(html, /unknown rows/, name)
    assert.match(html, /badge failed">unavailable/, name)
    for (const claim of CLAIMS) assert.doesNotMatch(html, claim, name)
  }
})

test('a scan or a month without a coverage list is malformed, not a crash or a complete month', async () => {
  const item = { domain: 'market', table: 't', entity_key: 'SPY', entity_type: 'ticker', row_count: 1, expected_calendar: 'c', status: 'unknown', missing_ranges_count: 0 }
  const { html, calls } = await renderAfterLoading(SCREENS[0][2], url => Response.json(url.includes('data-ops.inventory') ? { items: [item] } : { domain: 'market', entity_key: 'SPY' }))
  assert.ok(calls.some(call => call.startsWith('/api/admin/data-ops.coverage?')))
  assert.match(html, /data-ops\/coverage returned status 200/)
  assert.match(html, /Coverage has not loaded/)
})

test('a month without an expected calendar has an unknown number of missing days', async () => {
  const item = { domain: 'macro', table: 't', entity_key: 'CPI', entity_type: 'series', row_count: 1, expected_calendar: 'c', status: 'unknown', missing_ranges_count: 0 }
  const { html } = await renderAfterLoading(SCREENS[0][2], url => {
    if (url.includes('data-ops.inventory')) return Response.json({ items: [item] })
    const query = new URL(url, 'https://fixture.invalid').searchParams
    return Response.json({ ...item, start_date: query.get('start_date'), end_date: query.get('end_date'), days: [], missing_ranges: [], period_gaps: [],
      summary: { expected_days: 0, covered_days: 0, missing_days: 0, coverage_pct: null, denominator_label: 'days', status: 'unknown', reason: 'fixture' } })
  })
  assert.match(html, /<label>Missing<\/label><strong>Unknown</)
})

test('data control drops the rows of the last answer when the next page or filter fails', async () => {
  const open = (label: string): Step => find => find(props => props.children === label).onClick()
  const apply: Step = find => find(props => 'onLoad' in props).onLoad()
  const event = { domain: 'filings', eventId: '1', symbol: 'OLDROW' }
  const cases: [operation: string, before: Step[], again: Step, row: unknown][] = [
    ['coverage', [], find => find(props => 'onPage' in props).onPage(250), { symbol: 'OLDROW' }],
    ['coverage', [], apply, { symbol: 'OLDROW' }],
    ['calendar', [open('Calendar')], apply, event],
    ['disclosures', [open('Disclosures')], apply, event],
  ]
  for (const [operation, before, again, row] of cases) {
    let failing = false
    const answer = () => failing ? Response.json({ detail: 'Too many requests.' }, { status: 429 })
      : Response.json({ available: true, total: 600, summary: { trackedTickers: 600 }, rows: [row] })
    const first = await renderAfterLoading(SCREENS[1][2], answer, before)
    assert.match(first.html, /badge completed">available.*OLDROW/)
    const { html, calls } = await renderAfterLoading(SCREENS[1][2], answer, [...before, find => { failing = true; again(find) }])
    assert.equal(calls.at(-1)?.split('?')[0], `/api/admin/data-control.${operation}`)
    assert.match(html, /Data control request failed/)
    assert.doesNotMatch(html, /OLDROW|of 600|>600<|badge completed/)
  }
})
