import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'vitest'
import { rebuildModeFor, rebuildModesFor } from '../lib/data-ops-rebuild'

test('wipe_rebuild is not offered for macro and release-calendar (ENG-1249)', () => {
  for (const domain of ['macro', 'release-calendar'] as const) {
    assert.deepEqual(rebuildModesFor(domain), ['rebuild_missing_only', 'rebuild_from_start_date'])
    assert.equal(rebuildModeFor(domain, 'wipe_rebuild'), 'rebuild_missing_only')
    assert.equal(rebuildModeFor(domain, 'rebuild_from_start_date'), 'rebuild_from_start_date')
  }
})

test('the other domains keep every rebuild mode', () => {
  for (const domain of ['market', 'fundamentals', 'earnings'] as const) {
    assert.deepEqual(rebuildModesFor(domain), ['rebuild_missing_only', 'rebuild_from_start_date', 'wipe_rebuild'])
    assert.equal(rebuildModeFor(domain, 'wipe_rebuild'), 'wipe_rebuild')
  }
})

test('the macro and release-calendar series upsert forms and routes are gone (ENG-1249)', () => {
  assert.equal(existsSync('app/api/data-ops/series'), false)
  const page = readFileSync('app/(admin)/data-ops/ui.tsx', 'utf8')
  assert.doesNotMatch(page, /data-ops\/series|submitMacroSeriesJob|submitReleaseSeriesJob|Queue (?:macro|release) upsert/)
  assert.doesNotMatch(page, /<option value="wipe_rebuild">/)
  assert.match(page, /rebuildModesFor\(domain\)/)
})
