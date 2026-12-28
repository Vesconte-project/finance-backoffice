import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { test } from 'vitest'

const root = process.cwd()
const SKIPPED = new Set(['node_modules', '.git', '.next', '.next-platform', '.vercel'])

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
    SKIPPED.has(entry.name) ? [] : entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [relative(root, join(directory, entry.name))])
}

// Ask the runner itself, so the answer follows the real configuration.
function discoveredFiles(): string[] {
  const output = execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'list', '--filesOnly', '--json'],
    { cwd: root, encoding: 'utf8' })
  return (JSON.parse(output) as { file: string }[]).map(({ file }) => relative(root, file)).sort()
}

test('every test file of the repository runs in npm test', () => {
  // `tests/contracts` has the examples that are the same file in other repositories.
  const expected = filesUnder(root).filter(file => (file.startsWith('tests/') && !/^tests\/contracts\/\w+\.json$/.test(file)) || /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)).sort()
  assert.ok(expected.includes('tests/test-discovery.test.ts'))
  assert.deepEqual(discoveredFiles(), expected)
}, 30_000)

test('npm test and the CI run the whole suite without a file list', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
  assert.equal(scripts.test, 'vitest run')
  assert.match(readFileSync('.github/workflows/ci.yml', 'utf8'), /^\s+run: npm test$/m)
})
