import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, test } from 'vitest'

type Rule = 'literal-colour' | 'inline-colour' | 'unknown-token' | 'font-family' | 'font-weight' | 'icon-set' | 'stylesheet' | 'remote-sheet' | 'native-dialog' | 'old-brand'

/**
 * What the old pages still break. This list only shrinks: a new breach fails, and so does
 * an entry that is no longer needed. Fix the file instead of adding a line.
 */
const INHERITED: Record<string, readonly Rule[]> = {
  'app/components/backoffice-health-panel.tsx': ['font-weight'],
  'app/(admin)/(old)/old.css': ['font-weight', 'literal-colour'],
  'components/relationship-map/RelationshipMapFrontierPanel.tsx': ['native-dialog'],
}

const TOKENS = 'app/styles/tokens.css'
/** The one place that draws icons. */
const ICONS = 'components/ui/Icon.tsx'
/** Its variables belong to the old pages. */
const OLD_SHEET = 'app/(admin)/(old)/old.css'
/** Drawn by the browser outside the page, where no token reaches. */
const BRAND_FILES = ['app/icon.svg']
/** Its examples below break every rule on purpose. */
const SELF = 'tests/ui/style-guard.test.ts'

const SKIPPED = new Set(['node_modules', '.git', '.next', '.next-platform', '.vercel', 'coverage'])

// The CSS named colours. `transparent`, `currentColor` and system colours are not in it.
const NAMES = `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen
darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia
gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender
lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise
mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow
springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen`.split(/\s+/)

const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/i
const FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i
const NAMED = new RegExp(`(?<![\\w-])(?:${NAMES.join('|')})(?![\\w-])`, 'i')
const COLOUR_PROPERTY = /^(?:--.*|.*colou?r|background.*|border.*|outline.*|fill|stroke|.*shadow|text-?decoration.*|column-?rule|filter)$/i
const OLD_BRAND = /spy[\s_-]?signal/i
const DIALOGS = new Set(['confirm', 'alert', 'prompt'])
const NOT_A_COLOUR = /radius|width|style$|collapse|spacing|size|position|repeat/i
const ICON_PACKAGE = /^(?![./]|@\/).*(?:lucide|icons?(?:$|[/-])|feather|fontawesome|phosphor)/i
const WEIGHT = /^(?:400|500|normal|inherit)$/

const isColour = (name: string) => COLOUR_PROPERTY.test(name) && !NOT_A_COLOUR.test(name)

const variablesIn = (css: string) => [...css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)].map(match => match[1])

/** `var(--name)` without a declaration in the file or in the shared list. */
const unknownToken = (text: string, known: ReadonlySet<string>) => [...text.matchAll(/var\(\s*(--[\w-]+)/g)].some(match => !known.has(match[1]))

function cssBreaches(source: string, shared: ReadonlySet<string>): Set<Rule> {
  const found = new Set<Rule>()
  if (unknownToken(source.replace(/\/\*[\s\S]*?\*\//g, ' '), new Set([...shared, ...variablesIn(source)]))) found.add('unknown-token')
  if (/@import\s+(?:url\(\s*)?["']?(?:[a-z]+:)?\/\//i.test(source.replace(/\/\*[\s\S]*?\*\//g, ' '))) found.add('remote-sheet')
  const css = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, ' ')
  // A declaration ends in ; or }. A selector such as `a:hover {` ends in { and is not one.
  for (const [, name, value] of css.matchAll(/(?<=^|[{};\s])(--[\w-]+|[a-z-]+)\s*:\s*([^{};]+)(?=[;}])/gi)) {
    const property = name.toLowerCase()
    // The names of variables are not colours: var(--red-line).
    const bare = value.replace(/--[\w-]+/g, '')
    if (HEX.test(bare) || FUNCTION.test(bare) || (COLOUR_PROPERTY.test(property) && NAMED.test(bare))) found.add('literal-colour')
    if (property === 'font-family' && !/^(?:var\(--font-(?:sans|mono)\)|inherit)$/.test(value.trim())) found.add('font-family')
    if (property === 'font-weight' && !WEIGHT.test(value.trim())) found.add('font-weight')
    if (property === 'font' && [...value.matchAll(/(?:^|\s)(\d{1,4}|bold|bolder|lighter)(?=\s)/g)].some(match => !WEIGHT.test(match[1]))) found.add('font-weight')
    if (property === 'font' && !/(?:var\(--font-(?:sans|mono)\)|^inherit)$/.test(value.trim())) found.add('font-family')
  }
  return found
}

/**
 * Known limits: `window` kept in another name, `setAttribute` with a colour, and a colour read
 * from a property of a constant. Those are left to review.
 */
function scriptBreaches(source: string, file: string, shared: ReadonlySet<string>): Set<Rule> {
  const found = new Set<Rule>()
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)

  const nameOf = (node: ts.Node): string | null => {
    if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node) || ts.isJsxAttribute(node))
      && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) return node.name.text
    return null
  }
  const declared = new Set<string>()
  // What a name holds, so a colour is found behind a constant too.
  const values = new Map<string, ts.Expression[]>()
  const bare = (node: ts.Node): ts.Node => (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)
    || ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node) ? bare(node.expression) : node)
  const isWindow = (node: ts.Node) => {
    const inner = bare(node)
    return ts.isIdentifier(inner) && ['window', 'globalThis', 'self'].includes(inner.text)
  }
  const keyOf = (node: ts.Node): string | null => (ts.isPropertyAccessExpression(node) ? node.name.text
    : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : null)
  /** `node.style` */
  const isStyle = (node: ts.Node) => keyOf(bare(node)) === 'style'
  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) values.set(node.name.text, [...values.get(node.name.text) ?? [], node.initializer])
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isFunctionDeclaration(node) || ts.isBindingElement(node)
      || ts.isImportSpecifier(node) || ts.isImportClause(node)) && node.name && ts.isIdentifier(node.name)) declared.add(node.name.text)
    ts.forEachChild(node, collect)
  }
  collect(tree)

  const followed = new Set<string>()
  const visit = (node: ts.Node, context: { property: string | null; inStyle: boolean }) => {
    let next = context
    const drawsColour = context.property !== null && !/^data-|^aria-/.test(context.property) && COLOUR_PROPERTY.test(context.property)
    if (ts.isIdentifier(node) && (context.inStyle || drawsColour)) {
      const key = `${node.text} ${context.property} ${context.inStyle}`
      if (!followed.has(key)) {
        followed.add(key)
        for (const value of values.get(node.text) ?? []) visit(value, context)
      }
    }
    const source = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier
      : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments[0] : undefined
    if (source && ts.isStringLiteralLike(source) && file !== ICONS && ICON_PACKAGE.test(source.text)) found.add('icon-set')
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const target = bare(node.left)
      const property = keyOf(target)
      if (property && (ts.isPropertyAccessExpression(target) || ts.isElementAccessExpression(target)) && isStyle(target.expression)) {
        if (isColour(property) || property === 'cssText') found.add('inline-colour')
        if (/^font(?:-?family)?$/i.test(property)) found.add('font-family')
        if (/^font-?weight$/i.test(property)) found.add('font-weight')
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'setProperty' && isStyle(node.expression.expression)) {
      const [name] = node.arguments
      if (!name || !ts.isStringLiteralLike(name) || isColour(name.text)) found.add('inline-colour')
    }
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && isWindow(node.initializer)
      && node.name.elements.some(item => DIALOGS.has((item.propertyName ?? item.name).getText()))) found.add('native-dialog')
    const name = nameOf(node)
    if (name !== null) {
      const inStyle = context.inStyle || name === 'style'
      if (context.inStyle && isColour(name)) found.add('inline-colour')
      if (/^font-?family$/i.test(name) || (context.inStyle && name === 'font')) found.add('font-family')
      if (/^font-?weight$/i.test(name) && !('initializer' in node && node.initializer && /^\W*(?:400|500|normal|inherit)\W*$/.test((node.initializer as ts.Node).getText()))) found.add('font-weight')
      next = { property: name, inStyle }
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (unknownToken(node.text, shared)) found.add('unknown-token')
      const isAnchor = context.property === 'href' && node.text.startsWith('#')
      if (!isAnchor && (HEX.test(node.text) || FUNCTION.test(node.text))) found.add('literal-colour')
      if (context.property && !/^data-|^aria-/.test(context.property) && COLOUR_PROPERTY.test(context.property) && NAMED.test(node.text.replace(/--[\w-]+/g, ''))) found.add('literal-colour')
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && DIALOGS.has(keyOf(node) ?? '') && isWindow(node.expression)) found.add('native-dialog')
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && DIALOGS.has(node.expression.text) && !declared.has(node.expression.text)) found.add('native-dialog')
    ts.forEachChild(node, child => visit(child, next))
  }
  visit(tree, { property: null, inStyle: false })
  return found
}

/** Variables any file can use: the tokens, and what the components set for each other. */
const root = process.cwd()
const sharedVariables: ReadonlySet<string> = new Set(['--font-plex-sans', '--font-plex-mono', ...filesUnder(root).map(file => relative(root, file))
  .filter(file => file.endsWith('.css') && file !== OLD_SHEET).flatMap(file => variablesIn(readFileSync(join(root, file), 'utf8')))])

function breaches(file: string, source: string): Rule[] {
  const found = new Set<Rule>()
  if (OLD_BRAND.test(source)) found.add('old-brand')
  // Test files hold examples and expected values; the page never loads them.
  if (!file.startsWith('tests/')) {
    if (file.endsWith('.css') && file !== TOKENS) for (const rule of cssBreaches(source, sharedVariables)) found.add(rule)
    if (/\.[cm]?[jt]sx?$/.test(file)) for (const rule of scriptBreaches(source, file, sharedVariables)) found.add(rule)
    if (/\.(?:s[ac]ss|less|styl)$/.test(file)) found.add('stylesheet')
    if (file.endsWith('.svg') && !BRAND_FILES.includes(file) && (HEX.test(source) || FUNCTION.test(source))) found.add('literal-colour')
  }
  return [...found].sort()
}

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
    SKIPPED.has(entry.name) ? [] : entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [join(directory, entry.name)])
}

test('the repository follows the style rules, apart from the inherited list', () => {
  const files = filesUnder(root).map(file => relative(root, file))
    .filter(file => /\.(?:css|s[ac]ss|less|styl|svg|json|md|ya?ml|[cm]?[jt]sx?)$/.test(file) && file !== SELF && file !== 'next-env.d.ts')
  expect(files).toContain('app/layout.tsx')
  expect(files).toContain('components/ui/Button.module.css')
  const actual = Object.fromEntries(files.map(file => [file, breaches(file, readFileSync(join(root, file), 'utf8'))] as const).filter(([, rules]) => rules.length > 0))
  const inherited = Object.fromEntries(Object.entries(INHERITED).map(([file, rules]) => [file, [...rules].sort()]))
  expect(actual, 'A line only in "expected" is an exception nobody needs: delete it. A line only in "received" is a new breach: fix the file.').toEqual(inherited)
  // It reads every file of the repository, which is slow on a busy machine.
}, 30_000)

test('new code cannot be on the inherited list', () => {
  expect(Object.keys(INHERITED).filter(file => /^(?:components\/(?:ui|shell|brand)|lib\/ui|app\/(?:styles|fonts))\//.test(file))).toEqual([])
})

describe('the guard catches', () => {
  test.each<[string, string, string, Rule]>([
    ['a hex colour in CSS', 'a.module.css', '.a { color: #0B1220; }', 'literal-colour'],
    ['a short hex without a final semicolon', 'a.module.css', '.a{border:1px solid #fff}', 'literal-colour'],
    ['rgb() in CSS', 'a.module.css', '.a { background: rgb(0 0 0 / .4); }', 'literal-colour'],
    ['hsl() inside a mix', 'a.module.css', '.a { color: color-mix(in srgb, hsl(0 0% 0%) 4%, var(--bg)); }', 'literal-colour'],
    ['a named colour', 'a.module.css', '.a { color: white; }', 'literal-colour'],
    ['a named colour in a gradient', 'a.module.css', '.a { background: linear-gradient(red, var(--bg)); }', 'literal-colour'],
    ['a named colour in a local variable', 'a.module.css', '.a { --tone: Tomato; }', 'literal-colour'],
    ['a colour inside a media query', 'a.module.css', '@media (width > 1px) { .a:hover { fill: #abc } }', 'literal-colour'],
    ['a new colour in the base sheet', 'app/styles/base.css', 'body { color: #000; }', 'literal-colour'],
    ['a font family in CSS', 'a.module.css', '.a { font-family: Inter, sans-serif; }', 'font-family'],
    ['a font family in the shorthand', 'a.module.css', '.a { font: 400 13px/18px Arial; }', 'font-family'],
    ['a hex colour in a script', 'a.ts', "export const line = '#2557D6'", 'literal-colour'],
    ['a colour in a template', 'a.ts', 'export const line = (a: number) => `rgba(0, 0, 0, ${a})`', 'literal-colour'],
    ['a named colour in an SVG attribute', 'a.tsx', 'export const A = () => <path fill="red" />', 'literal-colour'],
    ['a colour in an inline style, even a token', 'a.tsx', "export const A = () => <i style={{ color: 'var(--down)' }} />", 'inline-colour'],
    ['a computed background in an inline style', 'a.tsx', 'export const A = (p: { c: string }) => <i style={{ backgroundColor: p.c }} />', 'inline-colour'],
    ['a font family in an inline style', 'a.tsx', "export const A = () => <i style={{ fontFamily: 'Inter' }} />", 'font-family'],
    ['window.confirm', 'a.ts', "if (window.confirm('Sure?')) go()", 'native-dialog'],
    ['globalThis.alert', 'a.ts', "globalThis.alert('Done')", 'native-dialog'],
    ['window by key', 'a.ts', "window['prompt']('Why?')", 'native-dialog'],
    ['a bare prompt()', 'a.ts', "const why = prompt('Why?')", 'native-dialog'],
    ['window behind a cast', 'a.ts', "(window as any).confirm('Sure?')", 'native-dialog'],
    ['window behind a non-null mark', 'a.ts', "window!.confirm('Sure?')", 'native-dialog'],
    ['a dialog taken out of window', 'a.ts', 'const { confirm } = window', 'native-dialog'],
    ['a dialog taken out under another name', 'a.ts', 'const { prompt: ask } = globalThis', 'native-dialog'],
    ['a style kept in a constant', 'a.tsx', "const s = { color: 'var(--down)' }\nexport const A = () => <i style={s} />", 'inline-colour'],
    ['a style spread from a constant', 'a.tsx', "const s = { color: 'var(--down)' }\nexport const A = () => <i style={{ ...s, left: 1 }} />", 'inline-colour'],
    ['a named colour kept in a constant', 'a.tsx', "const tone = 'green'\nexport const A = () => <path fill={tone} />", 'literal-colour'],
    ['a colour set on a node', 'a.ts', "node.style.color = 'red'", 'inline-colour'],
    ['a colour set by key', 'a.ts', "node.style['backgroundColor'] = tone", 'inline-colour'],
    ['a whole style as text', 'a.ts', 'node.style.cssText = text', 'inline-colour'],
    ['a colour set with setProperty', 'a.ts', "node.style.setProperty('color', 'red')", 'inline-colour'],
    ['a third weight', 'a.module.css', '.a { font-weight: 700; }', 'font-weight'],
    ['a third weight in the shorthand', 'a.module.css', '.a { font: 600 13px/18px var(--font-sans); }', 'font-weight'],
    ['a third weight in an inline style', 'a.tsx', 'export const A = () => <i style={{ fontWeight: 600 }} />', 'font-weight'],
    ['a second icon set', 'a.tsx', "import { FaCheck } from 'react-icons/fa'", 'icon-set'],
    ['a scoped icon set', 'a.tsx', "import { CheckIcon } from '@heroicons/react/24/outline'", 'icon-set'],
    ['an icon that does not go through Icon', 'components/ui/A.tsx', "import { Check } from 'lucide-react'", 'icon-set'],
    ['an icon set under a plain name', 'a.tsx', "import { Check } from 'react-feather'", 'icon-set'],
    ['an icon exported again', 'components/ui/A.ts', "export { Check } from 'lucide-react'", 'icon-set'],
    ['an icon set loaded later', 'a.ts', "const icons = import('lucide-react')", 'icon-set'],
    ['a sheet from another site', 'a.module.css', '@import url("https://fonts.example.com/a.css");', 'remote-sheet'],
    ['a sheet from another site, without url()', 'a.module.css', "@import '//fonts.example.com/a.css';", 'remote-sheet'],
    ['another stylesheet language', 'a.module.scss', '.a { color: var(--text) }', 'stylesheet'],
    ['a colour token that does not exist', 'a.module.css', '.a { color: var(--up); }', 'unknown-token'],
    ['a token of the old sheet', 'a.module.css', '.a { color: var(--muted); }', 'unknown-token'],
    ['a token that does not exist in a script', 'a.tsx', "export const line = 'var(--up)'", 'unknown-token'],
    ['the old brand in text', 'a.tsx', 'export const A = () => <b>Spy Signal</b>', 'old-brand'],
    ['the old brand in a name', 'package.json', '{ "name": "spy-signal-backoffice" }', 'old-brand'],
    ['the old brand in a test', 'tests/a.test.ts', "const title = 'spy_signal'", 'old-brand'],
    ['a colour in a drawing', 'components/a.svg', '<svg><path fill="#1B437B"/></svg>', 'literal-colour'],
  ])('%s', (_name, file, source, rule) => {
    expect(breaches(file, source)).toEqual([rule])
  })

  test('nothing in code that follows the rules', () => {
    expect(breaches('a.module.css', `
      /* #fff, white and Arial in a comment */
      .red:hover, a:hover { --red-line: var(--down); color: var(--red-line); background: transparent; border: 1px solid currentColor; }
      .b { font: 400 12px/16px var(--font-mono); font-family: inherit; fill: CanvasText; grid-area: tan; }
      .c { background: url("data:image/svg+xml,%23fff"); color: color-mix(in srgb, var(--accent) 7%, var(--surface)); }`)).toEqual([])
    expect(breaches('a.tsx', `
      // window.confirm('#fff')
      import { confirm } from './dialog'
      export const A = ({ w }: { w: number }) => <a href="#add" data-tone="red" title="Red line" style={{ width: w, borderRadius: 4 }} onClick={() => confirm('MC.PA')}>white</a>`)).toEqual([])
    expect(breaches('a.module.css', '.a { --gap: 4px; margin: var(--gap); font-weight: 500; font: 500 12px/18px var(--font-sans); }')).toEqual([])
    expect(breaches('b.tsx', `
      import Icon, { type IconName } from './Icon'
      import Other from '@/components/ui/Icon'
      const place = { left: 4 }
      const word = 'green'
      const { location } = window
      export const A = () => <i style={place} title={word} ref={node => { if (node) { node.style.width = '1px'; node.style.setProperty('width', '1px') } }}><Icon name="home" /></i>`)).toEqual([])
    expect(breaches(ICONS, "import { House } from 'lucide-react'")).toEqual([])
    expect(breaches(TOKENS, ':root { --bg: #F2F3F5; --font-sans: Arial; }')).toEqual([])
  })
})
