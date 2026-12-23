'use client'

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import Checkbox from '@/components/ui/Checkbox'
import PromptPanel from '@/components/ui/PromptPanel'
import SegmentedControl from '@/components/ui/SegmentedControl'
import { MOST, PATH, SOURCES, type SourceName, type Target } from '@/lib/universe/onboarding'
import styles from './Universe.module.css'

type Selection = {
  targets: readonly Target[]
  select: (targets: readonly Target[]) => void
  /** The page on which the registry was asked for. */
  asked: string | null
  ask: (now: string | null) => void
  /** While the registry is read for these, they stay. */
  reading: boolean
  /** The source that was asked for while something was selected. */
  next: SourceName | null
  setNext: (source: SourceName | null) => void
}
const SelectionContext = createContext<Selection | null>(null)

export function useSelection(): Selection {
  const selection = useContext(SelectionContext)
  if (!selection) throw new Error('This needs an OnboardingSelection around it.')
  return selection
}

/** The tickers a person chose. They stay from one search to the next and are never in the address. */
export default function OnboardingSelection({ now, children }: { /** When the page was made. */ now: string; children: ReactNode }) {
  const [targets, select] = useState<readonly Target[]>([])
  const [asked, ask] = useState<string | null>(null)
  const [next, setNext] = useState<SourceName | null>(null)
  return <SelectionContext value={useMemo(() => ({ targets, select, asked, ask, reading: asked === now, next, setNext }), [targets, asked, now, next])}>{children}</SelectionContext>
}

/** The box of one row. `target` is null when it cannot be asked for. */
export function SelectTicker({ target, symbol }: { target: Target | null; symbol: string }) {
  const { targets, select, reading } = useSelection()
  const checked = target !== null && targets.some(({ key }) => key === target.key)
  return <Checkbox
    label={`Select ${symbol}`} className={styles.pick} checked={checked} disabled={!target || reading || (!checked && targets.length >= MOST)}
    onChange={() => { if (target) select(checked ? targets.filter(({ key }) => key !== target.key) : [...targets, target]) }}
  />
}

export function SourceChoice({ source }: { source: SourceName }) {
  const { targets, reading, setNext } = useSelection()
  const { push } = useRouter()
  return <SegmentedControl label="Source" className={styles.source} options={SOURCES} value={source} onChange={chosen => {
    if (reading) return
    if (targets.length) setNext(chosen)
    else push(sourceHref(chosen))
  }} />
}
const sourceHref = (source: SourceName) => source === 'search' ? PATH : `${PATH}?source=${source}`

export function SourceWarning() {
  const { select, next, setNext } = useSelection()
  const { push } = useRouter()
  if (!next) return null
  return <PromptPanel size="line" tone="warning" announce title="Your selection will be cleared." action={<div className={styles.buttons}>
    <Button onClick={() => { select([]); setNext(null); push(sourceHref(next)) }}>{`Go to ${SOURCES.find(({ value }) => value === next)?.label}`}</Button>
    <Button onClick={() => setNext(null)}>Stay here</Button>
  </div>} />
}
