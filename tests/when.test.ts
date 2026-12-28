import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { readWhen, timeLeft, whenWords, type When } from '@/lib/when'

// The words of when an event happens are those of the site: the same file and the same examples, byte for byte.
// Who changes one of them here changes it in finance-frontoffice too.
const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url))
const EXAMPLES = 'tests/contracts/when_examples.json'
type Example = { id: string; event: { kind: string }; now: string; when: When; says: { moment: string; left: string | null } }
const { examples } = JSON.parse(read(EXAMPLES).toString()) as { examples: Example[] }

test.each([
  ['lib/when.ts', 'b948d3c109e94c88234745174989db00faca86eb7afd7977319cee7df3e60caa'],
  [EXAMPLES, 'c4cf478c94f8105f4fb7b338a63af910784fad796e2899789ef45dcf51c68171'],
])('%s is the file of the site', (file, digest) => {
  expect(createHash('sha256').update(read(file)).digest('hex')).toBe(digest)
})

test('there are 51 examples', () => expect(examples).toHaveLength(51))

test.each(examples.map(example => [example.id, example] as const))('example %s', (_id, { event, now, when, says }) => {
  const block = readWhen(when)!
  expect(whenWords(block, event.kind).line).toBe(says.moment)
  expect(timeLeft(block, Date.parse(now))).toBe(says.left)
})
