import type { ReactNode } from 'react'
import ListFrame from '@/components/ui/ListFrame'
import { TextLink } from '@/components/ui/LinkButton'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import Timestamp from '@/components/ui/Timestamp'
import { toColumnViews, toRowViews, type Column } from '@/components/ui/table-view'
import { DOOR_NAMES, doorNotices, KIND_NAMES, missingData, sentByNone, switchWord } from '@/lib/access/ai'
import { AI_CHANNELS, type AiChannel, type AiSwitchList, type AiSwitchRow } from '@/lib/answers/ai-switches'
import AiSwitchAction from './AiSwitchAction'
import styles from './access.module.css'

const rowKey = ({ kind, key }: AiSwitchRow) => `${kind}:${key}`

const doorColumn = (channel: AiChannel, rows: readonly AiSwitchRow[]): Column<AiSwitchRow> => ({
  key: channel, label: DOOR_NAMES[channel], width: 132, phone: channel === 'site' ? 'start' : 'end', phoneLabel: DOOR_NAMES[channel],
  render: row => { const word = switchWord(row, channel, rows); return <span className={word === 'On' ? undefined : styles.muted}>{word}</span> },
})
const columnsOf = (rows: readonly AiSwitchRow[]): Column<AiSwitchRow>[] => [
  { key: 'name', label: 'Name', rowHeader: true, phone: 'title', render: row => row.label },
  ...AI_CHANNELS.map(channel => doorColumn(channel, rows)),
]
const groups = Object.entries(KIND_NAMES).map(([key, label]) => ({ key, label }))
const list = { caption: 'What AIs may reach', columns: toColumnViews(columnsOf([])) }

export const AiSwitchesLoading = () => <ListFrame {...list} state="loading" rows={[]} empty={null} />
export const AiSwitchesFailed = ({ prompt }: { prompt: ReactNode }) => <ListFrame {...list} rows={[]} empty={null} failed={prompt} />

export default function AiSwitches({ answer, environment, now }: { answer: AiSwitchList; environment: string | null; now: string }) {
  return (
    <ListFrame
      {...list} groups={groups} rows={toRowViews({ columns: columnsOf(answer.rows), rows: answer.rows, rowKey, groupOf: row => row.kind })}
      notices={doorNotices(answer).map(words => <PromptPanel key={words} size="line" tone="empty" title={words} />)}
      panels={Object.fromEntries(answer.rows.map(row => [rowKey(row), <Detail key={rowKey(row)} row={row} rows={answer.rows} environment={environment} now={now} />]))}
      empty={<PromptPanel tone="warning" label="Not expected" title="No switches returned" description="This backend offers nothing to AIs." />}
      footer={<p className={styles.notes}>A change counts from the next call of any AI. Something new starts off. A tool is offered only when every kind of data it needs is on too. <TextLink href="/access/audit?event=write.requested">See changes</TextLink></p>}
    />
  )
}

function Detail({ row, rows, environment, now }: { row: AiSwitchRow; rows: readonly AiSwitchRow[]; environment: string | null; now: string }) {
  const unsent = sentByNone(row, rows)
  return (
    <SidePanel title={row.label} meta={row.kind === 'tool' ? 'Tool' : 'Kind of data'}>
      {AI_CHANNELS.map(channel => {
        const item = row.switches[channel], missing = item.on ? missingData(row, channel, rows) : []
        return (
          <PanelSection key={channel} title={DOOR_NAMES[channel]} note={switchWord(row, channel, rows)}>
            <div className={styles.links}>
              <AiSwitchAction row={row} channel={channel} unsent={unsent} environment={environment} />
              {item.licensed ? null : <p className={styles.text}>We know of no licence that lets this data go to an AI.</p>}
              {missing.length ? <p className={styles.text}>Not offered until this data is on: {missing.join(', ')}.</p> : null}
              {item.changed_at ? <span className={styles.muted}>Changed <Timestamp value={item.changed_at} format="datetime" zone="utc" now={now} /></span> : null}
            </div>
          </PanelSection>
        )
      })}
      <PanelSection title={row.kind === 'tool' ? 'What AIs are told' : 'What it is'}><p className={styles.text}>{row.description}{unsent ? ' No tool sends this data yet, so its switch changes nothing until one does.' : null}</p></PanelSection>
    </SidePanel>
  )
}
