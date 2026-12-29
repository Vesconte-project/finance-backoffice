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
  'components/data/SourceRegister.tsx': {
    "`${total} ${total === 1 ? 'kind' : 'kinds'} of data: ${summary.free} free, ${summary.lastResort} on the last resort, ${summary.missing} missing.${attentionText(summary.attention)}`": [1, 'what a source of data costs'],
    "standing !== 'free'": [1, 'what a source of data costs'],
    'summary.free': [2, 'what a source of data costs'],
  },
  'lib/access/audit.ts': {
    "['internal.plan.renewed', 'Internal plan renewed']": [1, 'an event of the audit, which keeps its name'],
    "['internal.plan.revoked', 'Internal plan removed']": [1, 'an event of the audit, which keeps its name'],
  },
  'lib/access/ai.ts': { "internal: 'to the team only'": [1, 'who a feature is open to'] },
  'lib/answers/ai-switches.ts': {
    "'qa' | 'internal' | 'released'": [1, 'who a feature is open to'],
    "oneOf('qa', 'internal', 'released')": [1, 'who a feature is open to'],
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
  'lib/data/sources.ts': {
    "['free', { status: 'normal', label: 'Free' }]": [1, 'what a source of data costs'],
    "label: 'Free'": [1, 'what a source of data costs'],
    "['internal', 'Internal only']": [1, 'what the terms of a source of data allow'],
    'free: count(summary.free)': [1, 'what a source of data costs'],
    'free: number;': [1, 'what a source of data costs'],
    'summary.free': [1, 'what a source of data costs'],
  },
  'lib/ui/status.ts': { "['Completed', 'Wrote rows', 'Off', 'None', 'Free']": [1, 'what a source of data costs'] },
}

// A text that is only a name, that lists several (a pattern too), or that says "the pro plan".
const NAMED = new RegExp(`^\\W*(?:${NAMES})\\W*$|(?<![\\w-])(?:${NAMES})(?:\\W+(?:${NAMES}))+(?![\\w-])|(?<![\\w-])(?:${NAMES}) plans?(?![\\w-])`, 'i')
const MEMBER = new RegExp(`^(?:${NAMES})$`, 'i')
const LOOKUPS = new Set(['get', 'has', 'hasOwn', 'hasOwnProperty', 'includes', 'indexOf', 'test', 'exec', 'is'])
const PARTS = new Set(['startsWith', 'endsWith', 'includes', 'match', 'search'])
const EQUALITY = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken])
const isEquality = (node: ts.Node): node is ts.BinaryExpression => ts.isBinaryExpression(node) && EQUALITY.has(node.operatorToken.kind)

/** Every place of `source` that names a plan, or that chooses by the key or the label of one in a way that the tests below list. */
function places(source: string, file = 'a.tsx'): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /x$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found = new Set<ts.Node>()
  /** `plan.key`, `plan['label']` and `row.plan_key`, with any row or account before them. */
  const isPlanName = (node: ts.Node): boolean => {
    if (ts.isIdentifier(node)) return /^plan_?(?:key|label)$/i.test(node.text)
    const name = ts.isPropertyAccessExpression(node) ? node.name.text : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : ''
    return /^plan_?(?:key|label)$/i.test(name) || (/^(?:key|label)$/.test(name) && /plan(?![a-z])/i.test((node as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression.getText()))
  }
  /** The name, or what is made from it: a part, a copy as text, a text around it. What a comparison or a function inside says is not the name. */
  const hasPlanName = (node: ts.Node): boolean => isPlanName(node) || (!isEquality(node) && !ts.isFunctionLike(node) && ts.forEachChild(node, hasPlanName) === true)
  const isNothing = (node: ts.Expression) => node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === 'undefined')
  const visit = (node: ts.Node) => {
    const { parent } = node
    if ((ts.isStringLiteralLike(node) || ts.isRegularExpressionLiteral(node)) && NAMED.test(node.text)) found.add(ts.isLiteralTypeNode(parent) ? parent.parent : parent)
    if ((ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && NAMED.test(node.text)) found.add(ts.isTemplateHead(node) ? parent : parent.parent)
    if (ts.isJsxText(node) && NAMED.test(node.text)) found.add(node)
    if (ts.isIdentifier(node) && MEMBER.test(node.text) && 'name' in parent && (parent.name === node || ('propertyName' in parent && parent.propertyName === node))
      && (ts.isPropertyAccessExpression(parent) || ts.isBindingElement(parent) || ts.isObjectLiteralElement(parent) || ts.isTypeElement(parent) || ts.isEnumMember(parent))) found.add(parent)
    if (isEquality(node) && [[node.left, node.right], [node.right, node.left]].some(([one, other]) => hasPlanName(one) && !hasPlanName(other) && !isNothing(other))) found.add(node)
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword && hasPlanName(node.left)) found.add(node)
    if (ts.isSwitchStatement(node) && hasPlanName(node.expression)) found.add(node)
    if (ts.isElementAccessExpression(node) && hasPlanName(node.argumentExpression)) found.add(node)
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const { name, expression } = node.expression
      if ((LOOKUPS.has(name.text) && node.arguments.some(hasPlanName)) || (PARTS.has(name.text) && hasPlanName(expression))) found.add(node)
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
  // Any name: a plan is not chosen by its key or its label. These are the ways that it finds.
  "plan.key === 'student'", "account.plan.label !== 'Student'", "row.plan_key == STUDENT", "(plan.key ?? '').toLowerCase() === word", 'LABELS[row.plan_key]', 'LABELS.get(plan.key!)', "['student'].includes(plan.key)", "plan.key?.startsWith('stu')", "/^stu/.test(plan.key)",
  "switch (plan.key) { case 'student': break }", "plan_key === 'student'", "(account.plan ?? other)!.key === 'student'", "plan['key'] === 'student'", "row['plan_key'] === 'student'",
  'plan.key in LABELS', 'row.plan_key in { student: 1 }', 'Object.hasOwn(LABELS, plan.key)', 'LABELS.hasOwnProperty(plan.key)', "Object.is(plan.key, 'student')", '/^stu/.exec(plan.key)',
  // A part of it, or the same made into another text.
  "plan.key.indexOf('stu') === 0", "plan.key.slice(0, 3) === 'stu'", "plan.key[0] === 's'", "String(plan.key) === 'student'", "`${plan.key}` === 'student'", "plan.key + '' === 'student'", 'LABELS[plan.key.toLowerCase()]', 'switch (plan.key.trim()) {}', 'LABELS.get(`${row.plan_key} ${row.month}`)',
])('it finds %s', rule => { expect(places(rule)).toHaveLength(1) })

test('it counts each place, so a second copy of a known one fails', () => {
  expect(places("a.payer === 'internal'\nb.payer === 'internal'")).toEqual(["a.payer === 'internal'", "b.payer === 'internal'"])
})

test.each([
  'plan.key === null', 'row.plan_key !== undefined', 'one.plan.key === two.plan_key', "plan.payer === 'customer'", 'plan.paid', '<b>{plan.label}</b>', 'JSON.stringify([row.plan_key])', '(plan.key === null) === empty', 'rows.map(row => row.plan_key).length === 0', "'plan' in account", 'const free = () => {}; free()', "'free text'", "'Internal caps'", "'pro_plan_required'", "'data-internal'",
])('it leaves %s alone', rule => { expect(places(rule)).toEqual([]) })

/**
 * What it cannot see, and a review has to: a plan chosen by its key or its label in any way that the
 * test above does not list, as in a function that gets the key; a name that is not one of today and
 * is no longer called the key of a plan; a name put together or read while the page runs; an event
 * of the backend with a name inside; a name in a sentence without the word "plan"; a plan chosen by
 * its place in a list. It does not read comments, styles, documents or the tests, which name plans
 * in their answers. And it says nothing about the backend, which has its own test.
 */
test.each([
  'isTeam(plan.key)', 'Object.prototype.hasOwnProperty.call(LABELS, plan.key)', "plan.key > 'student'", "plan.key.indexOf('stu') >= 0", 'const { [plan.key]: name } = LABELS',
  "const { key } = plan; key === 'student'", "const word = plan.key; word === 'student'", "key === 'pr' + 'o'", 'key === process.env.TEAM_PLAN', "event === 'internal.plan.renewed'", '<p>For Pro and up.</p>', 'plans[0]',
])('it does not find %s', rule => { expect(places(rule)).toEqual([]) })
