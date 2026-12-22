import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'

const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : null)

/** Every file of the repository that a file loads: static, side-effect, re-exported and dynamic imports. */
function loadedBy(entry: string, source: (file: string) => string | null = read): string[] {
  const seen = new Set<string>()
  const visit = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    if (!/\.tsx?$/.test(file)) return
    for (const { fileName } of ts.preProcessFile(source(file)!, true, true).importedFiles) {
      const path = fileName.startsWith('@/') ? fileName.slice(2) : fileName.startsWith('.') ? normalize(join(dirname(file), fileName)) : null
      if (path === null) continue
      const found = [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`].find(name => /\.\w+$/.test(name) && source(name) !== null)
      if (!found) throw new Error(`${file} imports ${fileName}, which was not found.`)
      visit(found)
    }
  }
  visit(entry)
  return [...seen]
}

const NAVIGATION = ['components/shell/navigation.ts', 'components/shell/SidebarNav.tsx', 'components/shell/AppShell.tsx']

test('the access screen loads nothing of the navigation', () => {
  expect(loadedBy('components/shell/AppShell.tsx')).toEqual(expect.arrayContaining(NAVIGATION))
  for (const entry of ['components/shell/AccessScreen.tsx', 'components/shell/AccessAction.tsx', 'app/sign-in/[[...sign-in]]/page.tsx', 'app/error.tsx', 'app/not-found.tsx']) {
    expect(loadedBy(entry).filter(file => NAVIGATION.includes(file)), entry).toEqual([])
  }
})

// Next sends the browser every client component that a layout can render, also behind an import()
// of the server. Only an import() inside a client component keeps a file out of that download.
test('the layout sends the navigation only behind an import of the browser', () => {
  const LAYOUT = 'app/(admin)/layout.tsx'
  const sent = loadedBy(LAYOUT, file => (file === LAYOUT ? read(file) : read(file)?.replace(/^import type .*$/gm, '').replace(/\bimport\(/g, 'later(') ?? null))
  expect(sent).toContain('components/shell/LazyShell.tsx')
  expect(sent.filter(file => NAVIGATION.includes(file))).toEqual([])
  expect(loadedBy('components/shell/LazyShell.tsx')).toEqual(expect.arrayContaining(NAVIGATION))
})

test.each([
  ["import '@/nav'"], ["import { a } from './nav'"], ["export * from './nav'"], ["const later = () => import('@/nav')"], ["import '@/middle'"],
])('the graph follows %s', code => {
  const files: Record<string, string> = { 'entry.tsx': code, 'middle.ts': "export { a } from './nav'", 'nav.ts': 'export const a = 1' }
  expect(loadedBy('entry.tsx', file => files[file] ?? null)).toContain('nav.ts')
})
