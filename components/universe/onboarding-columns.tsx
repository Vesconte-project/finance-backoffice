import { Fragment } from 'react'
import MissingValue from '@/components/ui/MissingValue'
import StatusBadge from '@/components/ui/StatusBadge'
import type { Column } from '@/components/ui/table-view'
import type { Candidate } from '@/lib/universe/onboarding'
import { SelectTicker } from './OnboardingSelection'
import styles from './Universe.module.css'

// A long code takes another line between its words.
const wordsOf = (code: string) => code.split(/(?<=[_:])/).map((part, index) => <Fragment key={index}>{index ? <wbr /> : null}{part}</Fragment>)

export function CandidateState({ state }: { state: Candidate['state'] }) {
  if (typeof state === 'object' && 'registry' in state) return state.registry
  switch (state) {
    case 'ready': return 'Ready to add'
    case 'tracked': return 'Already tracked'
    case 'no_region': return <MissingValue reason="not_recorded" label="Region not recorded" />
    default: return state.blocked ? <span className={`${styles.mono} ${styles.whole}`}>{wordsOf(state.blocked)}</span> : <StatusBadge status="unknown" label="Can't be added" />
  }
}

/** `select`: whether this administrator can ask for one. */
export function candidateColumns(select: boolean): Column<Candidate>[] {
  return [
    ...(select ? [{ key: 'select', label: 'Select', width: 64, phone: 'rail', phoneLabel: '', render: ({ target, symbol }) => <SelectTicker target={target} symbol={symbol} /> } satisfies Column<Candidate>] : []),
    { key: 'symbol', label: 'Symbol', width: 104, mono: true, strong: true, rowHeader: true, phone: 'title', render: ({ symbol }) => <span className={styles.whole}>{symbol}</span> },
    { key: 'name', label: 'Name', phone: 'start', phoneLabel: '', render: ({ name }) => name ?? <MissingValue reason="not_recorded" /> },
    { key: 'exchange', label: 'Exchange', width: 104, hideBelow: 640, mono: true, phone: 'hidden', render: ({ exchange }) => exchange ?? <MissingValue reason="not_recorded" /> },
    { key: 'country', label: 'Country', width: 104, hideBelow: 840, phone: 'hidden', render: ({ country }) => country ?? <MissingValue reason="not_recorded" /> },
    { key: 'theme', label: 'Theme', width: 152, hideBelow: 720, phone: 'hidden', render: ({ themes }) => themes.length ? `${themes.slice(0, 2).join(', ')}${themes.length > 2 ? ` +${themes.length - 2}` : ''}` : <MissingValue reason="not_recorded" /> },
    { key: 'state', label: 'State', width: 176, phone: 'badge', render: ({ state }) => <CandidateState state={state} /> },
  ]
}
