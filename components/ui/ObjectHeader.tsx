import type { ReactNode } from 'react'
import { describeStatus, type StatusView } from '@/lib/ui/status'
import StatusBadge from './StatusBadge'
import Tabs, { type TabItem } from './Tabs'
import styles from './ObjectHeader.module.css'

/** At most three, the worst first. */
export type HeaderStatuses = readonly [] | readonly [StatusView] | readonly [StatusView, StatusView] | readonly [StatusView, StatusView, StatusView]

type ObjectHeaderProps = {
  /** The page's h1. */
  name: string
  /** Symbol or short id, on a plate. */
  identifier?: string
  /** One short line beside the name, as in "Paris, EUR". */
  context?: ReactNode
  /** A `normal` one is not shown. */
  statuses?: HeaderStatuses
  /** Muted facts after the states. */
  facts?: ReactNode
  /** At most two Buttons or LinkButtons. */
  actions?: ReactNode
  tabs?: { items: readonly TabItem[]; current: string }
}

export default function ObjectHeader({ name, identifier, context, statuses = [], facts, actions, tabs }: ObjectHeaderProps) {
  const shown = (statuses as readonly StatusView[]).filter(view => describeStatus(view).status !== 'normal')
  return (
    <header className={styles.header}>
      <div className={styles.first}>
        <h1 className={styles.name}>{name}</h1>
        {identifier ? <span className={styles.plate}>{identifier}</span> : null}
        {context ? <span className={styles.context}>{context}</span> : null}
      </div>
      {shown.length > 0 || facts ? (
        <div className={styles.second}>
          {shown.map(view => <StatusBadge key={`${view.status} ${view.label ?? ''}`} {...view} />)}
          {facts}
        </div>
      ) : null}
      {actions ? <div className={styles.actions}>{actions}</div> : null}
      {tabs ? <div className={styles.tabs}><Tabs label={`${name} views`} {...tabs} /></div> : null}
    </header>
  )
}
