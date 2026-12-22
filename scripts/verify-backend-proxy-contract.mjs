import { readFile, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'

// Compares the closed operation table with the backend contract. It loads the
// real table, so what is checked is what the server uses.
const TABLE = 'lib/admin-api/operations.ts'
const repositoryRoot = resolve(import.meta.dirname, '..')
const ts = createRequire(import.meta.url)('typescript')

const contractPath = process.env.FINANCE_BACKEND_CONTRACT_PATH
if (!contractPath) throw new Error('FINANCE_BACKEND_CONTRACT_PATH is required and must point to finance-backend/docs/api-contract.json.')
const contract = JSON.parse(await readFile(resolve(contractPath), 'utf8'))
if (!Array.isArray(contract.operations)) throw new Error('Backend contract does not contain an operations array.')
// The OpenAPI document next to the contract has the query parameters.
const openapiPath = resolve(dirname(resolve(contractPath)), 'openapi.json')
const openapi = existsSync(openapiPath) ? JSON.parse(await readFile(openapiPath, 'utf8')) : null

const { OPERATIONS, ADMISSION } = loadModule(resolve(repositoryRoot, TABLE))
const operations = Object.entries({ ...OPERATIONS, admission: ADMISSION })
const declared = new Map(contract.operations.map(operation => [`${operation.method.toUpperCase()} ${operation.path}`, operation]))
const problems = []

for (const [id, operation] of operations) {
  const key = `${operation.method} ${operation.path}`
  const backend = declared.get(key)
  if (!backend) { problems.push(`${id}: ${key} is not in the contract.`); continue }
  if (!backend.consumers.includes('backoffice')) problems.push(`${id}: ${key} is not declared for the backoffice.`)
  if (openapi) problems.push(...queryProblems(id, operation, openapi.paths?.[operation.path]?.[operation.method.toLowerCase()]))
}
if (problems.length) throw new Error(`The operation table does not match the backend contract:\n${problems.map(problem => `- ${problem}`).join('\n')}`)

if (process.env.ENG196_CONSUMERS_JSON) {
  const targets = operations.map(([, { method, path }]) => ({ method, path: path.replace(/\{[^}]+\}/g, '{}'), source: TABLE }))
  await writeFile(process.env.ENG196_CONSUMERS_JSON, JSON.stringify(targets, null, 2) + '\n')
}

const unused = contract.operations.filter(operation => operation.consumers.includes('backoffice') &&
  !operations.some(([, { method, path }]) => method === operation.method.toUpperCase() && path === operation.path)).length
console.log(`Validated ${operations.length} operations of ${TABLE} against contract ${contract.contract_version}${openapi ? ', with their query parameters' : ' (no openapi.json next to it: query parameters not checked)'}.`)
console.log(`${unused} operations declared for the backoffice are not in the table; it is not required to be exhaustive.`)

// Every parameter we send must exist, every required one must be required here too,
// and no numeric range may be wider than the backend's.
function queryProblems(id, { query, fixed }, backend) {
  if (!backend) return [`${id}: the operation is not in openapi.json.`]
  const parameters = new Map((backend.parameters ?? []).filter(parameter => parameter.in === 'query').map(parameter => [parameter.name, parameter]))
  const found = []
  for (const name of [...Object.keys(query), ...Object.keys(fixed)]) if (!parameters.has(name)) found.push(`${id}: the backend has no query parameter ${name}.`)
  for (const [name, { required, schema }] of parameters) {
    if (required && !query[name]?.required && !(name in fixed)) found.push(`${id}: the backend requires ${name}.`)
    for (const beyond of [schema?.maximum + 1, schema?.minimum - 1]) {
      if (!query[name] || !Number.isFinite(beyond)) continue
      try { query[name].parse(String(beyond)); found.push(`${id}: ${name} accepts ${beyond}, which the backend refuses.`) } catch { /* refused, as it should be */ }
    }
  }
  return found
}

function loadModule(file) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const loaded = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(path => loadModule(resolve(dirname(file), `${path}.ts`)), loaded, loaded.exports)
  return loaded.exports
}
