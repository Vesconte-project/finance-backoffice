import type { ReactNode } from 'react'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import Timestamp from '@/components/ui/Timestamp'
import { wordsOf } from '@/components/ui/code-words'
import type { Column } from '@/components/ui/table-view'
import type { ModelPointer } from '@/lib/models/pointers'
import styles from './models.module.css'

const said = (value: string | null) => value ? <span title={value}>{wordsOf(value)}</span> : <MissingValue reason="not_recorded" />

const columns = (now: string): Column<ModelPointer & { index: number }>[] => [
  { key: 'strategy', label: 'Strategy', rowHeader: true, strong: true, wrap: true, phone: 'title', render: row => said(row.strategy) },
  { key: 'universe', label: 'Universe', width: 130, wrap: true, phone: 'badge', render: row => said(row.universe) },
  { key: 'model', label: 'Model', width: 190, mono: true, wrap: true, phone: 'start', phoneLabel: '', render: row => said(row.model) },
  { key: 'since', label: 'Active since, UTC', width: 150, mono: true, phone: 'end', phoneLabel: 'Since', render: row => <Timestamp value={row.since} format="datetime" now={now} missing="not_recorded" /> },
]

const list = { caption: 'Production models', rowKey: ({ index }: { index: number }) => String(index) }

export function ModelListLoading() {
  return <ListPage {...list} state="loading" rows={[]} columns={columns('')} empty={null} />
}

export default function ModelList({ pointers, now, failed }: { pointers: readonly ModelPointer[]; now: string; failed?: ReactNode }) {
  return (
    <ListPage
      {...list} rows={pointers.map((pointer, index) => ({ ...pointer, index }))} columns={columns(now)} failed={failed}
      empty={<PromptPanel tone="empty" label="Empty" title="No model in production" description="The registry has no production pointer." />}
      footer={<p className={styles.note}>A pointer is a record. It does not prove that a model runs.</p>}
    />
  )
}
