import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import { normalizeFrontierPayload } from '../components/relationship-map/RelationshipMapFrontierPanel'
import { CoverageSummaryPanel, DedupPanel, normalizeSourceHealth, ReviewQueuePanel, SourceHealthPanel, TailPanel } from '../components/entity-layer/EntityLayerWorkspace'

test('an unread entity layer shows no zero, no green and no empty queue', () => {
  // A failed request, a malformed answer, and what the backend sends without its tables.
  for (const payload of [null, {}, { availability: false, reason: 'entity_tables_absent', count: 0, summary: {}, rows: [] }]) {
    const html = renderToStaticMarkup(<><CoverageSummaryPanel loading={false} payload={payload} /><DedupPanel groups={[]} loading={false} payload={payload} /><TailPanel loading={false} rows={[]} tailPayload={payload} />
      <ReviewQueuePanel loading={false} queueAvailable={null} rows={[]} /></>)
    assert.match(html, /groups: unknown/)
    assert.match(html, /badge muted">unresolved multi-listing: unknown/)
    assert.doesNotMatch(html, /badge (?:completed|running)|>(?:completed|running|failed)<|groups returned|rows returned|currently queued/i)
  }
})

test('a zero the backend read is stated', () => {
  const html = renderToStaticMarkup(<><DedupPanel groups={[]} loading={false} payload={{ availability: true, count: 0, rows: [] }} />
    <TailPanel loading={false} rows={[]} tailPayload={{ availability: true, summary: { unresolvedMultiListingEntitiesCount: 0 }, rows: [] }} />
    <ReviewQueuePanel loading={false} queueAvailable rows={[]} /></>)
  assert.match(html, /groups: 0/)
  assert.match(html, /badge completed">unresolved multi-listing: 0/)
  assert.match(html, /No review items currently queued/)
})

test('the unresolved listings have a state only after they are read', () => {
  const panel = (loading: boolean, unresolvedCount: number) => renderToStaticMarkup(<CoverageSummaryPanel loading={loading} payload={{ availability: true, counts: { unresolvedCount } }} />)
  assert.match(panel(false, 0), />completed</)
  assert.match(panel(false, 2), />failed</)
  assert.doesNotMatch(panel(true, 0), />completed</)
})

test('a source that was not read has no counts', () => {
  const payload = { availability: true, sources: [{ source: 'openfigi', available: false, reason: 'table_absent', counts: {}, sampleGaps: [] }] }
  assert.doesNotMatch(renderToStaticMarkup(<SourceHealthPanel loading={false} rows={normalizeSourceHealth(payload)} payload={payload} />), /<td>0/)
})

test('a frontier summary without counts stays unknown', () => {
  for (const payload of [null, {}, { summary: { holdingCount: 'x' } }])
    assert.deepEqual(normalizeFrontierPayload(payload).summary, { holdingCount: null, trackedHoldingCount: null, candidateCount: null, untappedThemeCount: null })
  assert.equal(normalizeFrontierPayload({ summary: { holdingCount: 0 } }).summary.holdingCount, 0)
})
