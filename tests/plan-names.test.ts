import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { expect, test } from 'vitest'

// The backend says what a plan is called (`label`) and who pays for it (`payer`), so a new plan
// needs no change here. This reads the code and fails where it names a plan.

/** What plans are called today. The list of plans is in the backend: a new one is not here. */
const NAMES = 'free|pro|premium|internal'

/** The same words where they name something else, with the number of places. Nothing that names a plan enters. */
const OTHER_WORDS: Record<string, Record<string, [places: number, what: string]>> = {
  'components/customers/UsageSections.tsx': { "internal: 'Internal'": [1, 'the origin of a job'] },
  'lib/access/audit.ts': {
    "['internal.plan.renewed', 'Internal plan renewed']": [1, 'an event of the audit, which keeps its name'],
    "['internal.plan.revoked', 'Internal plan removed']": [1, 'an event of the audit, which keeps its name'],
  },
  'lib/customers/accounts.ts': {
    "'customer' | 'internal' | 'platform' | null": [1, 'who pays for the plan'],
    "oneOf('customer', 'internal', 'platform')": [1, 'who pays for the plan'],
    "internal: 'Team'": [1, 'who pays for the plan'],
    "plan.payer === 'internal'": [1, 'who pays for the plan'],
  },
  'lib/customers/usage.ts': {
    "'customer' | 'internal' | 'platform'": [1, 'the origin of a job'],
    "oneOf('customer', 'internal', 'platform')": [1, 'the origin of a job'],
  },
}

// A text that is only a name, that lists several (a pattern too), or that says "the pro plan".
const NAMED = new RegExp(`^\\W*(?:${NAMES})\\W*$|(?<![\\w-])(?:${NAMES})(?:\\W+(?:${NAMES}))+(?![\\w-])|(?<![\\w-])(?:${NAMES}) plans?(?![\\w-])`, 'i')
const MEMBER = new RegExp(`^(?:${NAMES})$`, 'i')
const LOOKUPS = new Set(['get', 'has', 'includes', 'indexOf', 'test'])
const PARTS = new Set(['startsWith', 'endsWith', 'includes', 'match', 'search'])
const EQUALITY = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken])

/** Every place of `source` that names a plan, or that chooses by the name of one, whatever the name. */
function places(source: string, file = 'a.tsx'): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found = new Set<ts.Node>()
  const bare = (node: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) ? bare(node.expression)
    : ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ? bare(node.left)
    : ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(?:to(?:Lower|Upper)Case|trim)$/.test(node.expression.name.text) ? bare(node.expression.expression) : node)
  /** `plan.key`, `plan.label` and `row.plan_key`, with any row or account before them. */
  const isPlanName = (node: ts.Expression): boolean => {
    const inner = bare(node), name = ts.isPropertyAccessExpression(inner) ? inner.name.text : ts.isIdentifier(inner) ? inner.text : ''
    return /^plan_?(?:key|label)$/i.test(name) || (ts.isPropertyAccessExpression(inner) && /^(?:key|label)$/.test(name) && /plan$/i.test(bare(inner.expression).getText()))
  }
  const isNothing = (node: ts.Expression) => node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === 'undefined')
  const visit = (node: ts.Node) => {
    const { parent } = node
    if ((ts.isStringLiteralLike(node) || ts.isRegularExpressionLiteral(node)) && NAMED.test(node.text)) found.add(ts.isLiteralTypeNode(parent) ? parent.parent : parent)
    if ((ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && NAMED.test(node.text)) found.add(ts.isTemplateHead(node) ? parent : parent.parent)
    if (ts.isJsxText(node) && NAMED.test(node.text)) found.add(node)
    if (ts.isIdentifier(node) && MEMBER.test(node.text) && 'name' in parent && (parent.name === node || ('propertyName' in parent && parent.propertyName === node))
      && (ts.isPropertyAccessExpression(parent) || ts.isBindingElement(parent) || ts.isObjectLiteralElement(parent) || ts.isTypeElement(parent) || ts.isEnumMember(parent))) found.add(parent)
    if (ts.isBinaryExpression(node) && EQUALITY.has(node.operatorToken.kind)
      && [[node.left, node.right], [node.right, node.left]].some(([one, other]) => isPlanName(one) && !isPlanName(other) && !isNothing(other))) found.add(node)
    if (ts.isSwitchStatement(node) && isPlanName(node.expression)) found.add(node)
    if (ts.isElementAccessExpression(node) && isPlanName(node.argumentExpression)) found.add(node)
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression } = node.expression
      if ((LOOKUPS.has(name.text) && node.arguments.some(isPlanName)) || (PARTS.has(name.text) && isPlanName(expression))) found.add(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return [...found].map(node => node.getText().replace(/\s+/g, ' ').trim())
}

const root = process.cwd()
const SKIPPED = new Set(['node_modules', '.git', '.next', '.next-platform', '.vercel', 'coverage'])
const filesUnder = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap(entry =>
  SKIPPED.has(entry.name) ? [] : entry.isDirectory() ? filesUnder(join(directory, entry.name)) : [relative(root, join(directory, entry.name))])

test('no page and no rule names a plan', () => {
  const files = filesUnder(root).filter(file => /\.[cm]?[jt]sx?$/.test(file) && !file.startsWith('tests/'))
  for (const file of ['lib/customers/accounts.ts', 'components/customers/account-facts.tsx', 'app/(admin)/customers/usage/page.tsx', 'proxy.ts', 'scripts/dev-platform.mjs']) expect(files).toContain(file)
  const actual = files.flatMap(file => places(readFileSync(join(root, file), 'utf8'), file).map(place => `${file}: ${place}`)).sort()
  const known = Object.entries(OTHER_WORDS).flatMap(([file, words]) => Object.entries(words).flatMap(([place, [times]]) => Array.from({ length: times }, () => `${file}: ${place}`))).sort()
  expect(actual, 'A line only in "received" names a plan: read `label`, `paid` or `payer` instead. If the word is not a plan, say what it is in OTHER_WORDS. A line only in "expected" is gone: delete it.').toEqual(known)
}, 30_000)

test.each([
  "plan.key === 'pro'", "'internal' !== key", "['pro', 'premium'].includes(key)", "const TEAM = 'internal'", "const NAMES = new Map([['free', 'Free']])", "const NAMES = { free: 1 }", 'NAMES.pro', 'const { pro: a } = NAMES',
  "type Key = 'free' | 'other'", 'type Names = { premium: string }', 'enum Plan { Pro }', "oneOf('gold', 'pro')", "switch (word) { case 'pro': break }", "'free pro premium'.split(' ')", '/^(free|pro)$/.test(key)',
  "label === 'Internal'", '<b>Premium</b>', '<p>The internal plan is not here.</p>', '`${count} internal plans end soon.`', '`Internal plan ends ${end}`',
  // Whatever the name: a plan is never chosen by it.
  "plan.key === 'student'", "account.plan.label !== 'Student'", "row.plan_key == STUDENT", "(plan.key ?? '').toLowerCase() === word", 'LABELS[row.plan_key]', 'LABELS.get(plan.key!)', "['student'].includes(plan.key)", "plan.key?.startsWith('stu')", "/^stu/.test(plan.key)",
  "switch (plan.key) { case 'student': break }", "plan_key === 'student'",
])('it finds %s', rule => { expect(places(rule)).toHaveLength(1) })

test('it counts each place, so a second copy of a known one fails', () => {
  expect(places("a.payer === 'internal'\nb.payer === 'internal'")).toEqual(["a.payer === 'internal'", "b.payer === 'internal'"])
})

test.each([
  'plan.key === null', 'row.plan_key !== undefined', 'one.plan.key === two.plan_key', "plan.payer === 'customer'", 'plan.paid', '<b>{plan.label}</b>', 'JSON.stringify([row.plan_key])', 'const free = () => {}; free()', "'free text'", "'Internal caps'", "'pro_plan_required'", "'data-internal'",
])('it leaves %s alone', rule => { expect(places(rule)).toEqual([]) })

/**
 * What it cannot see, and a review has to: a name that is not one of today and is no longer
 * called the key of a plan; a name put together or read while the page runs; an event of the
 * backend with a name inside; a name in a sentence without the word "plan"; a plan chosen by its
 * place in a list. It does not read comments, styles, documents or the tests, which name plans in
 * their answers. And it says nothing about the backend, which has its own test.
 */
test.each([
  "const { key } = plan; key === 'student'", "key === 'pr' + 'o'", 'key === process.env.TEAM_PLAN', "event === 'internal.plan.renewed'", '<p>For Pro and up.</p>', 'plans[0]',
])('it does not find %s', rule => { expect(places(rule)).toEqual([]) })
