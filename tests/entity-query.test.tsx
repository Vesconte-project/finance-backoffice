import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { test } from 'vitest'
import { EntityLayerWorkspace } from '../components/entity-layer/EntityLayerWorkspace'

test('the drill-down sends the query parameters the backend reads', () => {
  const html = renderToStaticMarkup(<EntityLayerWorkspace adminActor="fixture" />)
  const select = html.match(/<select id="entity-query-kind">.*?<\/select>/)?.[0] ?? ''
  // GET /v1/admin/analyst/entity-layer/entities in the finance-backend contract.
  assert.deepEqual([...select.matchAll(/value="([^"]+)"/g)].map(match => match[1]), ['symbol', 'entityId', 'lei', 'q'])
})
