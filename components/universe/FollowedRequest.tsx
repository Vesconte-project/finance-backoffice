'use client'

import { useSyncExternalStore } from 'react'
import ActionStatus from '@/components/ui/ActionStatus'
import LinkButton from '@/components/ui/LinkButton'
import { follow } from '@/lib/ops/follow'
import { validationReason } from '@/lib/ops/names'
import { followedText, keptRequest, parseRequest } from '@/lib/universe/follow'
import type { FollowReading } from '@/lib/universe/registry'
import { tickerHref } from '@/lib/universe/tickers'
import NameText from './NameText'
import ReadAgain from './ReadAgain'
import { UnreadText } from './Unread'
import styles from './Universe.module.css'

type FollowedRequestProps = { registryKey: string; reading: FollowReading; /** The same page without this block. */ closeHref: string; now: string }

const never = () => () => {}

/** Follows one onboarding or rejection by the registry. It is read again only when asked. */
export default function FollowedRequest({ registryKey, reading: { runs, entries: [entry], entryReadAt, failure }, closeHref, now }: FollowedRequestProps) {
  // Only the browser that sent the request knows it. Undefined on the server.
  const kept = useSyncExternalStore<string | null | undefined>(never, () => keptRequest(registryKey), () => undefined)
  if (kept === undefined) return null
  const request = parseRequest(kept, registryKey)
  const followed = follow({ registryKey, request, entry, entryReadAt, runs })
  const ticker = registryKey.split('|')[0]
  const unread = [failure && { name: 'Registry', failure }, runs.state !== 'ok' && { name: 'Runs', failure: runs }].filter(item => item !== false && item !== null)
  return <div className={styles.followed}>
    <ActionStatus
      subject={request ? `${request.action === 'reject' ? 'Reject' : 'Onboard'} ${ticker}` : ticker} phase={followed.phase} message={followedText(followed, request)}
      code={followed.refusal ? followed.refusal.code : undefined} startedAt={followed.startedAt ?? undefined} readAt={failure ? null : entryReadAt} now={now}
      details={[...(followed.reason ? [{ label: 'Reason', value: <NameText name={validationReason(followed.reason)} /> }] : []), ...(unread.length ? [{ label: 'Not read', value: unread.map(item => <span key={item.name} className={styles.entry}><UnreadText {...item} /></span>) }] : [])]}
      action={<div className={styles.buttons}>
        <ReadAgain label="Read again" />
        {followed.checkTicker ? <LinkButton href={tickerHref(entry?.normalized_symbol ?? ticker)}>Open ticker</LinkButton> : null}
        <LinkButton href={closeHref}>Close</LinkButton>
      </div>}
    />
  </div>
}
