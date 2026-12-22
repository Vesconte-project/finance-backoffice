import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'vitest'
import { activeNavigationHref } from '../lib/navigation'

const hrefs = [...readFileSync('components/layout/Sidebar.tsx', 'utf8').matchAll(/href: '([^']+)'/g)].map(match => match[1])

test('one navigation entry is active for each path', () => {
  assert.equal(activeNavigationHref('/production/daily-inference', hrefs), '/production/daily-inference')
  assert.equal(activeNavigationHref('/production', hrefs), '/production')
  assert.equal(activeNavigationHref('/data-control', hrefs), '/data-control')
  assert.equal(activeNavigationHref('/data', hrefs), '/data')
  assert.equal(activeNavigationHref('/', hrefs), '/')
  assert.equal(activeNavigationHref('/filings', hrefs), null)
})

test('every navigation entry leads to its own page, never to a redirect', () => {
  assert.ok(hrefs.length > 5)
  assert.equal(new Set(hrefs).size, hrefs.length)
  for (const href of hrefs) {
    const page = `app/(admin)${href === '/' ? '' : href}/page.tsx`
    assert.ok(existsSync(page), page)
    assert.doesNotMatch(readFileSync(page, 'utf8'), /redirect\(/, page)
  }
})
