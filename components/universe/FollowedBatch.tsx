'use client'

import { useMemo, useSyncExternalStore } from 'react'
import DataTable, { type Column } from '@/components/ui/DataTable'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import { follow, type Followed } from '@/lib/ops/follow'
import { validationReason } from '@/lib/ops/names'
import { describeAction } from '@/lib/ui/action'
import { waitsOf } from '@/lib/ui/unread'
import { followedText, keptRequest, parseRequest, watchRequests, type SentRequest } from '@/lib/universe/follow'
import type { FollowReading } from '@/lib/universe/registry'
import { tickerHref } from '@/lib/universe/tickers'
import KeepFocus from './KeepFocus'
import NameText from './NameText'
import ReadAgain from '@/components/ui/ReadAgain'
import { UnreadText } from '@/components/ui/UnreadPanel'
import styles from './Universe.module.css'

type Line = { id: string; ticker: string; href: string; request: SentRequest | null; followed: Followed; absent: boolean }

/** Follows the tickers of one request, each by its own entry. It is read again only when asked. */
export default function FollowedBatch({ keys, reading: { runs, entries, entryReadAt, failure }, closeHref, now }: { keys: string[]; reading: FollowReading; closeHref: string; now: string }) {
  // One text, because a new list at each reading would never settle. Undefined on the server.
  const kept = useSyncExternalStore<string | undefined>(watchRequests, () => JSON.stringify(keys.map(keptRequest)), () => undefined)
  const waits = useMemo(() => waitsOf([failure, runs]), [failure, runs])
  if (kept === undefined) return null
  const requests = (JSON.parse(kept) as (string | null)[]).map((text, index) => parseRequest(text, keys[index]))
  const lines = keys.map((key, index): Line => {
    const entry = entries[index], request = requests[index], ticker = key.split('|')[0]
    return { id: key, ticker, request, href: tickerHref(entry?.normalized_symbol ?? ticker), followed: follow({ registryKey: key, request, entry, entryReadAt, runs }), absent: entry === undefined && !failure }
  })
  const columns: Column<Line>[] = [
    { key: 'ticker', label: 'Ticker', width: 104, mono: true, rowHeader: true, phone: 'title', render: line => <TextLink kind="object" className={styles.whole} href={line.href}>{line.ticker}</TextLink> },
    { key: 'state', label: 'State', width: 128, phone: 'badge', render: ({ followed }) => <StatusBadge {...describeAction(followed.phase).status} /> },
    { key: 'result', label: 'Result', phone: 'start', phoneLabel: '', render: line => <Result {...line} now={now} /> },
  ]
  const known = requests.filter(request => request !== null)
  return <section className={styles.followed} aria-label="Onboarding request">
    <KeepFocus />
    <div className={styles.batch}>
      <div role="status">
        <p className={styles.strong}>{known.length === 0 ? `${keys.length} tickers` : known.every(({ answered }) => answered) ? `Request sent for ${keys.length} tickers. Follow each ticker for its result.` : "We don't know if it was sent."}</p>
        <p className={styles.quiet}>{failure ? <UnreadText name="The registry" reading={failure} /> : <>Read at <Timestamp value={entryReadAt} format="time" zone="utc" now={now} /></>}{runs.state === 'ok' ? null : <> <UnreadText name="Runs" reading={runs} /></>}</p>
      </div>
      <div className={styles.buttons}><ReadAgain waits={waits} /><LinkButton href={closeHref}>Close</LinkButton></div>
    </div>
    <div className={styles.lines}><DataTable embedded caption="Tickers of this request" rows={lines} rowKey={({ id }) => id} columns={columns} /></div>
  </section>
}

function Result({ followed, request, absent, now }: Line & { now: string }) {
  const { phase, startedAt, reason } = followed
  // The changed entries come first, so this one may only be further down.
  const text = absent && phase === 'unknown' ? 'Not known yet.' : followedText(followed, request) ?? describeAction(phase).sentence
  const code = followed.refusal?.code
  return <span className={styles.result}>
    {text}
    {code ? <> <span className={styles.mono}>{code}</span></> : null}
    {reason ? <> <NameText name={validationReason(reason)} /></> : null}
    {startedAt && (phase === 'running' || phase === 'accepted') ? <> Started <Timestamp value={startedAt} format="time" zone="utc" now={now} />.</> : null}
  </span>
}
