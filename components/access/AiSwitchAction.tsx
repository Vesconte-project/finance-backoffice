'use client'

import { useState } from 'react'
import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import ConfirmDialog, { type ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { DOOR_NAMES, SWITCH_PERMISSION, switchFailure } from '@/lib/access/ai'
import { writeOperation } from '@/lib/admin-api/client'
import type { AiChannel, AiSwitchRow } from '@/lib/answers/ai-switches'
import { useReadPage } from '@/lib/ui/use-read-page'
import styles from './access.module.css'

type Change = { channel: AiChannel; kind: AiSwitchRow['kind']; key: string; on: boolean }

async function turn(change: Change): Promise<ConfirmOutcome> {
  try {
    const now = await writeOperation('ai-access.turn', { body: change }) as Record<string, unknown> | null
    return now?.channel === change.channel && now.kind === change.kind && now.key === change.key && now.on === change.on ? { outcome: 'accepted' } : { outcome: 'unknown' }
  } catch (error) { return switchFailure(error) }
}

/** One switch at one door. The question keeps what was asked, also when the page is read under it. */
export default function AiSwitchAction({ row, channel, environment }: { row: AiSwitchRow; channel: AiChannel; environment: string | null }) {
  const allowed = useCan()('ai-access.turn')
  const [asked, setAsked] = useState<Change | null>(null)
  const [reading, readPage] = useReadPage()
  const on = !row.switches[channel].on, door = DOOR_NAMES[channel]
  return (
    <>
      <Button aria-label={`Turn ${on ? 'on' : 'off'} ${row.label} for ${door}`} disabled={!allowed} pending={reading} pendingLabel="Reading"
        onClick={() => setAsked({ channel, kind: row.kind, key: row.key, on })}>{on ? 'Turn on' : 'Turn off'}</Button>
      {allowed ? null : <p className={styles.text}>Needs <code>{SWITCH_PERMISSION}</code></p>}
      {asked ? (
        <ConfirmDialog
          open title={`Turn ${asked.on ? 'on' : 'off'} ${row.label}?`} target={`${row.label}, ${door}`} environment={environment}
          effect={asked.on ? 'AIs of the people who use it can reach this from their next call.' : 'No AI can reach this from its next call.'}
          confirmLabel={asked.on ? 'Turn on' : 'Turn off'} waitName="ai-access.turn" check={{ href: '/access/ai', label: 'Read the switches' }}
          lostText="The page shows the switch as it is. Read it before you send this again."
          onConfirm={() => turn(asked)} onClose={() => { setAsked(null); readPage() }}
        />
      ) : null}
    </>
  )
}
