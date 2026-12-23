'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCan } from '@/components/admin/AdminPermissions'
import Button from '@/components/ui/Button'
import ConfirmDialog, { type ConfirmOutcome } from '@/components/ui/ConfirmDialog'
import { TextLink } from '@/components/ui/LinkButton'
import { writeOperation } from '@/lib/admin-api/client'
import { changedSearch } from '@/lib/ui/url'
import { forgetRequest, keepRequest, keptRequest, parseRequest, watchRequests, type SentRequest } from '@/lib/universe/follow'
import type { Rejection } from '@/lib/universe/requests'
import { rejectionFailure } from '@/lib/universe/write'
import KeepFocus, { nearest } from './KeepFocus'
import { useReadPage } from '@/lib/ui/use-read-page'
import styles from './Universe.module.css'

type RejectTickerProps = {
  rejection: Rejection | { refused: string }
  /** Of the entry, and the clock of the server when it was read: what tells later whether the request changed it. */
  updatedAt: string; readAt: string
  /** What the button needs. */
  permission: string
  environment: string | null
  /** The request about this entry is followed in this same panel. */
  followed: boolean
  /** When the page was made. Another one is another reading. */
  now: string
}

/** `nothing`: it was answered, and no run was started. */
async function reject({ registryKey, ticker, body }: Rejection, updatedAt: string, readAt: string): Promise<{ outcome: ConfirmOutcome; nothing?: string }> {
  const request: SentRequest = { action: 'reject', registryKey, updatedAt, readAt, runId: null, answered: false }
  // Before sending, so that a lost answer can still be followed.
  keepRequest(request)
  try {
    const answer = await writeOperation('tickers.remove', { body }) as { result?: unknown; removal_flow_run_id?: unknown } | null
    if (answer?.result === 'already_rejected') {
      forgetRequest(registryKey)
      return { outcome: { outcome: 'accepted' }, nothing: `${ticker} is already rejected. Nothing was started.` }
    }
    if (answer?.result !== 'scheduled') return { outcome: { outcome: 'unknown' } }
    keepRequest({ ...request, answered: true, runId: typeof answer.removal_flow_run_id === 'string' ? answer.removal_flow_run_id : null })
    return { outcome: { outcome: 'accepted' } }
  } catch (error) {
    const outcome = rejectionFailure(error, ticker)
    if (outcome.outcome !== 'unknown') forgetRequest(registryKey)
    return { outcome }
  }
}

/** The page is read again before the question, so an entry that is no longer pending has no question. */
export default function RejectTicker({ rejection, updatedAt, readAt, permission, environment, followed, now }: RejectTickerProps) {
  const allowed = useCan()('tickers.remove')
  const [asked, setAsked] = useState<string | null>(null)
  const [nothing, setNothing] = useState<string | null>(null)
  // Read when the dialog closes, which is before this renders again.
  const unsent = useRef<string | null>(null)
  const [reading, readPage] = useReadPage()
  const router = useRouter(), pathname = usePathname(), search = useSearchParams()
  const button = useRef<HTMLButtonElement>(null), line = useRef<HTMLParagraphElement>(null)
  const registryKey = 'refused' in rejection ? null : rejection.registryKey
  const kept = useSyncExternalStore(watchRequests, () => registryKey && keptRequest(registryKey), () => null)
  const request = registryKey ? parseRequest(kept, registryKey) : null
  // Sent from this tab, and nobody read how it ended. While the question is open, the dialog says it.
  const waiting = asked === null && request?.action === 'reject' && !request.settled ? request : null
  // The question was closed after sending, and the button that opened it is off.
  const answered = useRef(false)
  useEffect(() => {
    if (!answered.current || asked !== null) return
    answered.current = false
    const next = line.current?.querySelector('a') ?? nearest(button.current)
    next?.focus()
  })
  if (!allowed || 'refused' in rejection) {
    return <>
      <Button disabled>Reject ticker</Button>
      <p className={styles.why}>{!allowed ? <>Needs <span className={styles.mono}>{permission}</span></> : 'refused' in rejection ? rejection.refused : null}</p>
    </>
  }
  const { ticker, listing } = rejection
  const followHref = `${pathname}${changedSearch(search.toString(), { follow: registryKey })}`
  return <>
    <Button ref={button} disabled={waiting !== null} pending={reading} pendingLabel="Reading" onClick={() => {
      setNothing(null); setAsked(now)
      readPage()
    }}>Reject ticker</Button>
    {!waiting ? null : followed ? <p className={styles.why}>The result of this rejection is not known yet.</p>
      : <p ref={line} className={styles.why} role="status">{waiting.answered ? 'Rejection scheduled.' : "We don't know if it was sent."} <TextLink href={followHref}>Read the registry</TextLink><KeepFocus /></p>}
    {nothing ? <p className={styles.why} role="status">{nothing}</p> : null}
    <ConfirmDialog
      open={asked !== null && asked !== now} title={`Reject ${ticker} (${listing})?`} target={`${ticker}, ${listing}`} environment={environment}
      effect="This marks the ticker as rejected in the registry."
      warnings={[{ title: 'It does not delete prices or history, and it does not stop runs already in progress.', description: 'A run in progress may make the ticker active again.' }]}
      confirmLabel={`Reject ${ticker}`} onConfirm={async () => {
        const { outcome, nothing: text } = await reject(rejection, updatedAt, readAt)
        unsent.current = text ?? null
        return outcome
      }} check={{ href: followHref, label: 'Read the registry' }}
      onClose={reason => {
        setAsked(null)
        if (reason === 'cancelled') return
        answered.current = true
        if (unsent.current) setNothing(unsent.current)
        // The address is already the one that follows it, so going there would read nothing.
        if (unsent.current || followed) readPage()
        else if (reason === 'accepted') router.push(followHref)
      }}
    />
  </>
}
