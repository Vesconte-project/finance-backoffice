'use client'

import { useEffect } from 'react'
import Button from '@/components/ui/Button'
import DataTable from '@/components/ui/DataTable'
import StatusBadge from '@/components/ui/StatusBadge'
import Unread from '@/components/ui/Unread'
import type { Duplicates } from '@/lib/data/domains'
import type { ReadState } from '@/lib/ops/read'
import { useUrlParams } from '@/lib/ui/use-url-params'
import styles from './Data.module.css'

/**
 * A weak check, read only when asked: it proves nothing about the rows it does not reach. The
 * click asks the page for it in the address, which forgets it once it was read, so that neither
 * a reload nor a copied link reads it again.
 */
export default function PriceDuplicates({ answer }: { /** Null until it is asked for. */ answer: ReadState<Duplicates> | null }) {
  const { written, change, changing } = useUrlParams()
  const asked = written('duplicates') !== null
  useEffect(() => { if (answer && asked) change({ duplicates: null }, { mode: 'browser' }) }, [answer, asked, change])
  return (
    <>
      <p className={styles.note}>This reads up to 5,000 of the oldest price rows. Statements and earnings are not checked.</p>
      <div className={styles.check}><Button pending={changing} pendingLabel="Reading" onClick={() => change({ duplicates: '1' }, { mode: 'server' })}>Check price duplicates</Button></div>
      <div aria-live="polite">{answer ? <Result answer={answer} /> : null}</div>
    </>
  )
}

function Result({ answer }: { answer: ReadState<Duplicates> }) {
  if (answer.state !== 'ok') return <Unread name="Duplicates" reading={answer} again={false} />
  if (answer.data.state === 'not_verified') return <p className={styles.result}><StatusBadge status="unknown" /></p>
  const { total, groups } = answer.data
  if (total === 0) return <p className={styles.result}>None found in the rows read.</p>
  return (
    <>
      <p className={styles.result}>{total} {total === 1 ? 'group' : 'groups'} found in the rows read.{groups.length < total ? ` Showing ${groups.length} of ${total}.` : ''}</p>
      <DataTable
        embedded caption="Groups of duplicate price rows" rows={groups.map((group, index) => ({ ...group, index }))} rowKey={({ index }) => String(index)} empty={null}
        columns={[{ key: 'key', label: 'Group', mono: true, render: ({ key }) => key }, { key: 'rows', label: 'Rows', width: 90, align: 'end', mono: true, render: ({ rows }) => rows }]}
      />
    </>
  )
}
