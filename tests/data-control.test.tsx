import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import { DataControlWorkspace } from '../components/data-control/DataControlWorkspace'
import { countLabel, emptyRowsLabel, normalizeCoverage, normalizeDomains, normalizeSources } from '../lib/data-control'

test('a number the backend did not send is unknown, never zero', () => {
  for (const payload of [null, {}, { available: true, rows: [], summary: { trackedTickers: '', coreHealthy: 'x', coreMissing: null } }]) {
    const coverage = normalizeCoverage(payload)
    assert.deepEqual(coverage.summary, { trackedTickers: null, coreHealthy: null, coreMissing: null, coreUnavailable: null })
    assert.equal(coverage.total, null)
  }
  assert.equal(normalizeCoverage({ rows: [{ symbol: 'SPY', domains: { filings: { state: 'healthy' } } }] }).rows[0].domains.filings.recordCount, null)
  const source = normalizeSources({ rows: [{ domain: 'filings' }] }).rows[0]
  assert.deepEqual([source.recordCount, source.symbolCount, source.lowConfidenceRecords], [null, null, null])
  const domain = normalizeDomains({ rows: [{ domain: 'filings', latestBuild: { status: 'success' } }] }).rows[0]
  assert.deepEqual([domain.rowCount, domain.latestBuild?.rowCount], [null, null])
  assert.equal(countLabel(null), 'Unknown')
})

test('the zero that fills a table the backend could not read is unknown', () => {
  const rows = [{ domain: 'filings', available: false, state: 'read_model_unavailable', reason: 'filings_unavailable', rowCount: 0 }, { domain: 'earnings', available: true, state: 'no_observations', rowCount: 0 }]
  assert.deepEqual(normalizeDomains({ available: true, rows }).rows.map(row => row.rowCount), [null, 0])
  const domains = { filings: { state: 'unavailable', recordCount: 0 }, marketMetrics: { state: 'missing', recordCount: 0 }, corporateActions: { state: 'not_observed', recordCount: 0 } }
  const row = normalizeCoverage({ available: true, rows: [{ symbol: 'SPY', domains }] }).rows[0]
  assert.deepEqual(Object.values(row.domains).map(domain => domain.recordCount), [null, 0, 0])
})

test('a reported zero stays zero', () => {
  const coverage = normalizeCoverage({ available: true, total: 0, rows: [], summary: { trackedTickers: 3, coreHealthy: 0, coreMissing: 0, coreUnavailable: 3 } })
  assert.deepEqual(coverage.summary, { trackedTickers: 3, coreHealthy: 0, coreMissing: 0, coreUnavailable: 3 })
  assert.equal(coverage.total, 0)
  assert.equal(countLabel(0), '0')
})

test('an empty table says there is nothing only after a readable answer', () => {
  assert.equal(emptyRowsLabel(normalizeCoverage({ available: true, rows: [] }).available, 'None.'), 'None.')
  assert.equal(emptyRowsLabel(normalizeCoverage({ available: false, rows: [] }).available, 'None.'), 'Unavailable.')
  for (const payload of [null, {}, { available: true }]) assert.equal(emptyRowsLabel(normalizeCoverage(payload).available, 'None.'), 'Not loaded.')
})

test('the page shows no zero before the coverage is read', () => {
  const html = renderToStaticMarkup(<DataControlWorkspace adminActor="fixture" />)
  assert.match(html, /Core missing/)
  assert.doesNotMatch(html, /metric-value">0</)
})

test('the workspace keeps its five views and says what they mean', () => {
  const source = readFileSync('components/data-control/DataControlWorkspace.tsx', 'utf8')
  for (const text of ['Tracked universe coverage', 'Canonical pipeline inventory', 'Source lineage', 'Operational calendar', 'Disclosure monitor', 'Low confidence',
    'successful empty build means no safe canonical observations']) assert.ok(source.includes(text), text)
  assert.doesNotMatch(source, /source_cache/)
})
