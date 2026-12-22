import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync('app/styles/tokens.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function block(selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`)
  expect(start, selector).toBeGreaterThanOrEqual(0)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return new Map(body.split(';').map(line => line.trim()).filter(Boolean).map(line => {
    const colon = line.indexOf(':')
    return [line.slice(0, colon), line.slice(colon + 1).trim()]
  }))
}

const light = block("[data-theme='light']")
const dark = block(":root[data-theme='dark']")

type Rgb = [number, number, number]

function resolve(value: string, theme: Map<string, string>): Rgb {
  const variable = /^var\((--[\w-]+)\)$/.exec(value)
  if (variable) return resolve(theme.get(variable[1]) ?? light.get(variable[1])!, theme)
  const mix = /^color-mix\(in srgb, (var\([^)]+\)) (\d+)%, (var\([^)]+\))\)$/.exec(value)
  if (mix) {
    const [a, b] = [resolve(mix[1], theme), resolve(mix[3], theme)]
    return a.map((channel, index) => channel * (Number(mix[2]) / 100) + b[index] * (1 - Number(mix[2]) / 100)) as Rgb
  }
  const hex = /^#([0-9a-f]{6})$/.exec(value)
  if (!hex) throw new Error(`Cannot read ${value}`)
  return [0, 2, 4].map(at => parseInt(hex[1].slice(at, at + 2), 16)) as Rgb
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(channel => channel / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string, theme: Map<string, string>): number {
  const [x, y] = [a, b].map(name => luminance(resolve(`var(${name})`, theme))).sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('the system theme and the chosen dark theme are the same', () => {
  expect([...block(':root:not([data-theme])')]).toEqual([...dark])
})

test('both themes pass WCAG AA on every surface', () => {
  const surfaces = ['--bg', '--surface', '--surface-soft', '--surface-raised', '--row-selected']
  for (const [name, theme] of [['light', light], ['dark', dark]] as const) {
    for (const surface of surfaces) {
      for (const text of ['--text', '--text-body', '--text-small', '--text-muted', '--link', '--down']) {
        // On a dark dialog red is for marks only: its sentence is written in --text.
        const least = name === 'dark' && text === '--down' && surface === '--surface-raised' ? 3 : 4.5
        expect(contrast(text, surface, theme), `${name} ${text} on ${surface}`).toBeGreaterThanOrEqual(least)
      }
      for (const mark of ['--accent', '--data', '--line-control']) {
        expect(contrast(mark, surface, theme), `${name} ${mark} on ${surface}`).toBeGreaterThanOrEqual(3)
      }
    }
    expect(contrast('--btn-fg', '--btn-bg', theme)).toBeGreaterThanOrEqual(4.5)
  }
})
