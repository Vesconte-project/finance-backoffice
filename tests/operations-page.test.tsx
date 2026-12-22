import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import OperationsWorkspace from '../app/(admin)/operations/ui'
import { normalizePrefectOverview } from '../lib/prefect-overview'

const render = (payload: unknown) => renderToStaticMarkup(<OperationsWorkspace adminActor="fixture" overview={normalizePrefectOverview(payload)} />)

test('a partial reading never shows a green failure count', () => {
  const html = render({ errors: ['Prefect recent failures unavailable: timeout'], recentFailures: [] })
  assert.doesNotMatch(html, /text-green/)
  assert.match(html, /Recent failures could not be confirmed/)
  assert.match(render({ errors: [], recentFailures: [] }), /text-green">0</)
})

test('a failure row names the run, its deployment and when it failed', () => {
  const html = render({ errors: [], recentFailures: [{ name: 'brave-otter', deploymentName: 'market-daily/market-daily', stateName: 'Failed',
    startTime: '2026-12-01T01:00:00Z', endTime: '2026-12-01T01:05:00Z', message: 'boom', url: 'https://prefect.vesconte.com/r/1' }] })
  for (const text of ['brave-otter', 'market-daily/market-daily', 'boom', new Date('2026-12-01T01:05:00Z').toLocaleString()]) assert.ok(html.includes(text), text)
})
