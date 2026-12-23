// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest'
import { chooseTheme, currentTheme, parseTheme } from '@/lib/ui/theme'

afterEach(() => {
  chooseTheme(null)
  vi.unstubAllGlobals()
})

const system = (dark: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: dark }))

test('only a known theme is a choice', () => {
  expect(['light', 'dark', 'Dark', '', undefined, 'dark"><script>'].map(parseTheme)).toEqual(['light', 'dark', undefined, undefined, undefined, undefined])
})

test('a choice is applied now, kept for the next request and can be undone', () => {
  system(true)
  expect(currentTheme()).toBe('dark')
  chooseTheme('light')
  expect(currentTheme()).toBe('light')
  expect(document.documentElement.dataset.theme).toBe('light')
  expect(document.cookie).toBe('vesconte_theme=light')
  chooseTheme(null)
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  expect(document.cookie).toBe('')
})

test('the cookie is Secure on https and says so nowhere else', () => {
  const write = vi.spyOn(Document.prototype, 'cookie', 'set')
  chooseTheme('dark')
  expect(write.mock.lastCall![0]).not.toContain('Secure')
  vi.stubGlobal('window', { location: { protocol: 'https:' } })
  chooseTheme('dark')
  expect(write.mock.lastCall![0]).toMatch(/; Secure$/)
  write.mockRestore()
})
