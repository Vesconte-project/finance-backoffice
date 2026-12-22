import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'vitest'
import { isPermitted, OPERATIONS, permittedOperations, type Operation, type OperationId } from '../lib/admin-api/operations'

const operations = Object.entries(OPERATIONS) as [OperationId, Operation][]

test('every line of the table is complete and stays inside the closed surface', () => {
  for (const [id, operation] of operations) {
    assert.match(id, /^[a-z][a-z.-]*$/)
    assert.match(operation.path, /^\/v1\/(?:admin|tickers)\/[a-z{}_/-]+$/)
    assert.doesNotMatch(operation.path, /model-lab|fund-rebalances|\/series\//)
    assert.equal(operation.method, operation.access === 'read' ? 'GET' : 'POST')
    assert.equal(operation.maxBodyBytes > 0, operation.access === 'write')
    assert.deepEqual(Object.keys(operation.params), [...operation.path.matchAll(/\{(\w+)\}/g)].map(match => match[1]))
    // The browser client sends path parameters in object order.
    assert.ok(Object.keys(operation.params).length <= 1)
    // Only market reads have no permission of their own.
    assert.equal(operation.permissions.length === 0, operation.path.startsWith('/v1/tickers/'))
    for (const name of Object.keys(operation.fixed)) assert.ok(!(name in operation.query), `${id} ${name}`)
    if (operation.path.startsWith('/v1/admin/') && id !== 'resource-access') assert.ok(operation.permissions.includes(`${operation.method} ${operation.path}`))
  }
})

test('no two lines are the same call', () => {
  const calls = operations.map(([, { method, path, fixed }]) => `${method} ${path} ${JSON.stringify(fixed)}`)
  assert.equal(new Set(calls).size, calls.length)
})

test('an operation is offered only with every permission it needs', () => {
  assert.deepEqual(permittedOperations([]), [])
  assert.deepEqual(permittedOperations(['GET /v1/admin/contracts']), [], 'nothing is offered without the admission')
  assert.ok(permittedOperations(['backoffice.access']).every(id => id.startsWith('market.')))
  assert.ok(isPermitted('contracts.read', ['backoffice.access', 'GET /v1/admin/contracts']))
  assert.ok(isPermitted('resource-access', ['backoffice.access', 'administration.resource-access']))
  const state = ['backoffice.access', 'GET /v1/admin/operational-state']
  assert.deepEqual([isPermitted('operational-state.read', state), isPermitted('operational-state.restricted', state)], [true, false])
  assert.ok(isPermitted('operational-state.restricted', [...state, 'operational-state.restricted']))
  const retry = 'POST /v1/admin/analyst/data-ops/rebuild-jobs/{job_id}/retry'
  assert.equal(isPermitted('data-ops.jobs.retry', ['backoffice.access', retry]), false, 'a retry reads the job first')
})

test('browser code imports only types from the table', () => {
  const files = [...readdirSync('components', { recursive: true, encoding: 'utf8' }).map(file => `components/${file}`), 'lib/admin-api/client.ts'].filter(file => /\.tsx?$/.test(file))
  for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /^import (?!type ).*(?:admin-api\/|\.\/)(?:operations|server|upstream|http)'/m, file)
})
