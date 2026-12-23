'use client'

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { NavigationCounts } from './navigation'
import type { SourceReading } from './StatusBar'

export type PageShortcut = {
  /** `KeyboardEvent.key` values. The status bar shows them as keys: `ArrowUp` is ↑. */
  keys: readonly string[]
  /** 1 or 2 words: "filter", "close detail". */
  label: string
  /** Leave it out when the component that has the focus already answers to the key. */
  onPress?: () => void
}

type Announced = Pick<PageShortcut, 'keys' | 'label'>

type Page = { sources?: readonly SourceReading[]; shortcuts?: readonly Announced[] }

/** `at`: the clock of the layout that read it. */
export type LayoutReadings = { counts: NavigationCounts; sources: readonly SourceReading[]; at: string }

type Registry = {
  layout: (readings: LayoutReadings) => void
  declare: (id: string, page: Page | null) => void
  count: (counts: NavigationCounts) => void
  /** Returns the function that removes the handler. */
  listen: (handler: (key: string) => boolean) => () => void
}

/** `at`: the clock of the layout when the page delivered it. */
type PageCounts = Readonly<Record<string, { count: NavigationCounts[string]; at: string }>>

/** `layout` is null until its readings arrive. */
type State = { layout: LayoutReadings | null; counts: PageCounts; sources: readonly SourceReading[]; shortcuts: readonly Announced[]; press: (key: string) => boolean }

const RegistryContext = createContext<Registry | null>(null)
const StateContext = createContext<State | null>(null)

/** `now` changes each time the server renders the layout. */
export default function ShellProvider({ now, children }: { now: string; children: ReactNode }) {
  const [pages, setPages] = useState<Readonly<Record<string, Page>>>({})
  const [counts, setCounts] = useState<PageCounts>({})
  const [layout, setLayout] = useState<LayoutReadings | null>(null)
  const layoutNow = useRef(now)
  useLayoutEffect(() => { layoutNow.current = now })
  const handlers = useRef(new Set<(key: string) => boolean>())

  // Never changes, so declaring something does not render the page again.
  const registry = useMemo<Registry>(() => ({
    layout: setLayout,
    declare: (id, page) => setPages(current => {
      const next = { ...current }
      if (page) next[id] = page
      else delete next[id]
      return next
    }),
    count: added => {
      const at = layoutNow.current
      setCounts(current => ({ ...current, ...Object.fromEntries(Object.entries(added).map(([href, count]) => [href, { count, at }])) }))
    },
    listen: handler => {
      handlers.current.add(handler)
      return () => { handlers.current.delete(handler) }
    },
  }), [])

  const press = useCallback((key: string) => [...handlers.current].some(handler => handler(key)), [])
  const state = useMemo<State>(() => ({
    layout,
    counts,
    sources: Object.values(pages).flatMap(page => page.sources ?? []),
    shortcuts: Object.values(pages).flatMap(page => page.shortcuts ?? []),
    press,
  }), [layout, counts, pages, press])

  return <RegistryContext value={registry}><StateContext value={state}>{children}</StateContext></RegistryContext>
}

/**
 * The newest reading of each count. A page renders with the layout or after it, never before,
 * and the readings of the layout can arrive after those of the page.
 */
export function newestCounts(layout: Pick<LayoutReadings, 'counts' | 'at'>, counts: PageCounts): NavigationCounts {
  const fromPages = Object.entries(counts).filter(([href, { at }]) => Date.parse(at) >= Date.parse(layout.at) || layout.counts[href] === undefined)
  return { ...layout.counts, ...Object.fromEntries(fromPages.map(([href, { count }]) => [href, count])) }
}

export function useShellState(): State {
  const state = useContext(StateContext)
  if (!state) throw new Error('useShellState needs a ShellProvider.')
  return state
}

/** What a page has read replaces what the layout read, by answer. */
export function newestSources(layout: readonly SourceReading[], page: readonly SourceReading[]): SourceReading[] {
  const answerOf = ({ answer, id }: SourceReading) => answer ?? id
  const answers = new Set(page.map(answerOf))
  return [...layout.filter(source => !answers.has(answerOf(source))), ...page]
}

/** The readings of the layout, from inside a Suspense so that no page waits for them. */
export function LayoutData({ readings }: { readings: LayoutReadings }) {
  const registry = useContext(RegistryContext)
  useEffect(() => { registry?.layout(readings) }, [registry, readings])
  return null
}

/**
 * What a page read, for the shell around it. A page is rendered again on each visit and the
 * layout is not, so the readings of the page replace those of the layout. The sources go
 * away with the page; the counts stay until the layout reads them again.
 */
export function ShellData({ sources, counts }: { sources?: readonly SourceReading[]; counts?: NavigationCounts }) {
  const registry = useContext(RegistryContext)
  const id = useId()
  useEffect(() => {
    if (!registry || !sources) return
    registry.declare(id, { sources })
    return () => registry.declare(id, null)
  }, [registry, id, sources])
  useEffect(() => { if (counts) registry?.count(counts) }, [registry, counts])
  return null
}

/**
 * Announces the shortcuts of a page and answers to them. They do nothing in a field, with
 * Ctrl, Cmd or Alt, or with a dialog open. Outside the shell it does nothing.
 */
export function usePageShortcuts(shortcuts: readonly PageShortcut[]): void {
  const registry = useContext(RegistryContext)
  const id = useId()
  const latest = useRef(shortcuts)
  useLayoutEffect(() => { latest.current = shortcuts })
  // By content: a page can write the list inline without declaring it again on each render.
  const announced = JSON.stringify(shortcuts.map(({ keys, label }) => ({ keys, label })))
  useEffect(() => {
    if (!registry) return
    registry.declare(id, { shortcuts: JSON.parse(announced) as Announced[] })
    return () => registry.declare(id, null)
  }, [registry, id, announced])
  useEffect(() => registry?.listen(key => {
    const shortcut = latest.current.find(({ keys, onPress }) => onPress && keys.includes(key))
    shortcut?.onPress?.()
    return shortcut !== undefined
  }), [registry])
}
