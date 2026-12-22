'use client'

import FactList from '@/components/ui/FactList'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { dayText, groupName } from '@/lib/data/names'
import type { SessionRow } from '@/lib/data/quality-view'
import DryRunLink from './DryRunLink'

const KNOWN = ['judged', 'provisional', 'not_judged']

type SessionPanelProps = {
  row: SessionRow
  /** Of the exchange. Null when it is not verified, undefined when the exchange is not in that list. */
  lastSettled?: string | null
  now: string
}

export default function SessionPanel({ row: { group, date, view, expected, usablePrice, written, state }, lastSettled, now }: SessionPanelProps) {
  const facts = [
    ...(lastSettled === undefined ? [] : [{ label: 'Last settled session', value: lastSettled ? <Timestamp value={lastSettled} format="day" now={now} /> : <StatusBadge status="unknown" /> }]),
    ...(KNOWN.includes(state) ? [] : [{ label: 'State served', value: state, mono: true }]),
  ]
  return (
    <SidePanel
      title={`${groupName(group).text}, ${dayText(now)(date)}`} {...('word' in view ? { meta: view.word } : { status: view })}
      next={{ text: 'The missing tickers are not listed here.', action: <DryRunLink values={{ domain: 'market', from: date, to: date }} /> }}
    >
      <PanelSection title="Companies">
        <FactList items={[{ label: 'Expected', value: expected, mono: true }, { label: 'Usable price', value: usablePrice, mono: true }, { label: 'Written', value: written, mono: true }]} />
      </PanelSection>
      {facts.length > 0 ? <PanelSection title="Exchange"><FactList items={facts} /></PanelSection> : null}
    </SidePanel>
  )
}
