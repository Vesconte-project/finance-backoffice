'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import ActionStatus from '@/components/ui/ActionStatus'
import Button from '@/components/ui/Button'
import LinkButton from '@/components/ui/LinkButton'
import { follow, NO_REJECTION } from '@/lib/ops/follow'
import { validationReason } from '@/lib/ops/names'
import { followedText, forgetRequest, isSettled, keepRequest, keptRequest, parseRequest, watchRequests } from '@/lib/universe/follow'
import { waitsOf } from '@/lib/ui/unread'
import type { FollowReading } from '@/lib/universe/registry'
import { tickerHref } from '@/lib/universe/tickers'
import { useFollowPlace } from './FollowPlace'
import KeepFocus from './KeepFocus'
import NameText from './NameText'
import ReadAgain from '@/components/ui/ReadAgain'
import { UnreadText } from '@/components/ui/UnreadPanel'
import styles from './Universe.module.css'

export type FollowedRequestProps = { registryKey: string; /** `panel`: at the top of the detail of this entry. The list does not repeat it. */ place: 'list' | 'panel'; reading: FollowReading; /** The same page without this block. */ closeHref: string; now: string }

/** Follows one onboarding or rejection by the registry. It is read again only when asked. */
export default function FollowedRequest({ registryKey, place, reading: { runs, entries: [entry], entryReadAt, failure }, closeHref, now }: FollowedRequestProps) {
  // Only the browser that sent the request knows it. Undefined on the server.
  const kept = useSyncExternalStore<string | null | undefined>(watchRequests, () => keptRequest(registryKey), () => undefined)
  const block = useRef<HTMLDivElement>(null)
  const shown = useFollowPlace(place) && kept !== undefined
  const request = parseRequest(kept ?? null, registryKey)
  const followed = follow({ registryKey, request, entry, entryReadAt, runs })
  const settled = isSettled(followed)
  const waits = useMemo(() => waitsOf([failure, runs]), [failure, runs])
  // It comes above what was being read in the detail.
  useLayoutEffect(() => { if (shown) block.current?.closest('aside')?.scrollTo?.(0, 0) }, [shown])
  useEffect(() => {
    const sent = parseRequest(kept ?? null, registryKey)
    if (settled && sent && !sent.settled) keepRequest({ ...sent, settled: true })
  }, [kept, registryKey, settled])
  if (!shown) return null
  const ticker = registryKey.split('|')[0]
  const unread = [failure && { name: 'Registry', reading: failure }, runs.state !== 'ok' && { name: 'Runs', reading: runs }].filter(item => item !== false && item !== null)
  return <div ref={block} className={styles.followed} data-followed>
    <KeepFocus />
    <ActionStatus
      subject={request ? `${request.action === 'reject' ? 'Reject' : 'Onboard'} ${ticker}` : ticker} phase={followed.phase} message={followedText(followed, request)}
      code={followed.refusal ? followed.refusal.code : undefined} startedAt={followed.startedAt ?? undefined} readAt={failure ? null : entryReadAt} now={now}
      details={[...(followed.reason ? [{ label: 'Reason', value: <NameText name={validationReason(followed.reason)} /> }] : []), ...(unread.length ? [{ label: 'Not read', value: unread.map(item => <span key={item.name} className={styles.entry}><UnreadText {...item} /></span>) }] : [])]}
      action={<div className={styles.buttons}>
        <ReadAgain waits={waits} />
        {followed.checkTicker && !(place === 'panel' && entry?.normalized_symbol) ? <LinkButton href={tickerHref(entry?.normalized_symbol ?? ticker)}>Open ticker</LinkButton> : null}
        {/* It sends nothing. The button of the rejection is on again. */}
        {followed.lines[0] === NO_REJECTION ? <Button onClick={event => {
          event.currentTarget.parentElement?.querySelector<HTMLElement>('a:last-child')?.focus()
          forgetRequest(registryKey)
        }}>Stop following</Button> : null}
        <LinkButton href={closeHref}>Close</LinkButton>
      </div>}
    />
  </div>
}
