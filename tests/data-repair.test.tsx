import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import { RepairDrawer } from '../components/data/DataWorkspace'
import { dayRepairRefusal } from '../lib/data-ops-jobs'

function drawer(domain: 'market' | 'macro' | 'release-calendar', status: string) {
  return renderToStaticMarkup(<RepairDrawer coverage={null} repairError={null} repairState="idle" onClose={() => {}} onDryRun={() => {}}
    selected={{ domain, table: 't', entity_key: 'KEY', entity_type: 'series', row_count: 1, expected_calendar: 'c', status: 'missing', missing_ranges_count: 1 }}
    selectedDay={{ date: '2026-12-01', status, count: 0, expected: true }} />)
}
const DISABLED = /<button class="primary" type="button" disabled="">Run repair dry run/

test('a missing day can be repaired only where the backend accepts the job (ENG-1298)', () => {
  assert.doesNotMatch(drawer('market', 'missing'), DISABLED)
  for (const domain of ['macro', 'release-calendar'] as const) {
    assert.match(drawer(domain, 'missing'), DISABLED)
    assert.match(drawer(domain, 'missing'), /The backend refuses repair jobs for it/)
  }
  assert.match(drawer('market', 'ok'), DISABLED)
})

test('the refusal rule covers every domain and state', () => {
  assert.equal(dayRepairRefusal('market', 'missing'), null)
  assert.match(dayRepairRefusal('market', 'unknown') ?? '', /missing expected days/)
  for (const domain of ['macro', 'release-calendar', 'other']) assert.match(dayRepairRefusal(domain, 'missing') ?? '', /refuses/)
})
