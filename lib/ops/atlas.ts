import type { WeeklyHealth } from '../atlas-weekly-admin'

// The state of the weekly Atlas for Home, Pipelines and its own page. The backend serves
// the week of the map, not the hour it was built.

export type AtlasState = {
  // Null: "Week to {date}" as plain text, with no mark.
  view: { status: 'stale' | 'missing' | 'unknown'; label: string } | null
  week: string | null
  sentence: string | null
}

const DAY = 86_400_000
const unknown = (sentence: string): AtlasState => ({ view: { status: 'unknown', label: 'Not verified' }, week: null, sentence })

// `day` writes a date.
export function atlasState({ status, latestAsOf, expectedAsOf, expectedWeekStart, generatedAt }: WeeklyHealth, day: (date: string) => string): AtlasState {
  if (status === 'missing') return { view: { status: 'missing', label: 'Missing' }, week: null, sentence: 'No weekly map is published.' }
  if (status === 'calendar_unavailable') return unknown('The market calendar could not be read.')
  if (status === 'unknown' || !latestAsOf) return unknown('The state of the map is not known.')
  if (status === 'current') return { view: null, week: `Week to ${day(latestAsOf)}`, sentence: null }
  // The backend says `stale` of any day that is not the expected one, a later one too.
  if (expectedAsOf && latestAsOf > expectedAsOf) return unknown('The state of the map is not known.')
  // The backend takes the week as closed on Saturday and the map is built on Sunday.
  const start = Date.parse(expectedWeekStart), latest = Date.parse(latestAsOf), read = Date.parse(generatedAt)
  const justClosed = read >= start + 5 * DAY && read < start + 7 * DAY
  if (justClosed && latest >= start - 7 * DAY && latest < start) return unknown('This week’s map is not seen yet.')
  return { view: { status: 'stale', label: 'Behind' }, week: null, sentence: `The newest map is from ${day(latestAsOf)}.${expectedAsOf ? ` ${day(expectedAsOf)} was expected.` : ''}` }
}
