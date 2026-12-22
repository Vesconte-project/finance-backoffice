import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'vitest'

const sources = (...folders: string[]) => folders.flatMap(folder => readdirSync(join(process.cwd(), folder), { recursive: true, encoding: 'utf8' })
  .filter(file => /\.tsx?$/.test(file)).map(file => join(folder, file)))
const saying = (word: RegExp, files: string[]) => files.filter(file => word.test(readFileSync(join(process.cwd(), file), 'utf8')))

test('a suspended ticker is never said to be delisted', () => {
  assert.deepEqual(saying(/delist/i, sources('app', 'components', 'lib')), [])
})

// A rejection keeps the prices and the history, so nothing is removed.
test('no page of the tickers offers to remove one', () => {
  const files = sources('app/(admin)/universe', 'app/(admin)/tickers', 'components/universe', 'components/tickers', 'components/shell', 'components/ui', 'lib/universe', 'lib/ops')
  assert.ok(files.length > 50)
  assert.deepEqual(saying(/\bRemov(?:e|al)\b/, files), [])
})
