import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import OperationsWorkspace from '../app/(admin)/(old)/operations/ui'
import { normalizePrefectOverview } from '../lib/prefect-overview'

const render = (payload: unknown) => renderToStaticMarkup(<OperationsWorkspace adminActor="fixture" overview={normalizePrefectOverview(payload)} />)

test('a partial reading never shows a green failure count', () => {
  const html = render({ errors: ['Prefect recent failures unavailable: timeout'], recentFailures: [] })
  assert.doesNotMatch(html, /text-green/)
  assert.match(html, /Recent failures could not be confirmed/)
  assert.match(render({ errors: [], recentFailures: [] }), /text-green">0</)
})

test('a failed reading shows no zero anywhere on the page', () => {
  const empty = { workPools: [], deployments: [], scheduledRuns: [], recentRuns: [], recentFailures: [] }
  const failed = render({ ...empty, errors: ['Prefect deployments unavailable', 'Prefect work pools unavailable'] })
  assert.doesNotMatch(failed, />0<|returned\./)
  // Four metrics and five section headers.
  assert.equal(failed.match(/>Unknown</g)?.length, 9)
  assert.equal(failed.match(/could not be confirmed/g)?.length, 5)
  const read = render({ ...empty, errors: [] })
  assert.doesNotMatch(read, /Unknown|could not be confirmed/)
  assert.equal(read.match(/>0</g)?.length, 9)
})

test('a failure row names the run, its deployment and when it failed', () => {
  const html = render({ errors: [], recentFailures: [{ name: 'brave-otter', deploymentName: 'market-daily/market-daily', stateName: 'Failed',
    startTime: '2026-12-01T01:00:00Z', endTime: '2026-12-01T01:05:00Z', message: 'boom', url: 'https://prefect.vesconte.com/r/1' }] })
  for (const text of ['brave-otter', 'market-daily/market-daily', 'boom', new Date('2026-12-01T01:05:00Z').toLocaleString()]) assert.ok(html.includes(text), text)
})
