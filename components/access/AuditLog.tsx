import type { ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import Icon from '@/components/ui/Icon'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import Pagination from '@/components/ui/Pagination'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import VisuallyHidden from '@/components/ui/VisuallyHidden'
import { wordsOf } from '@/components/ui/code-words'
import type { Column } from '@/components/ui/table-view'
import { auditChips, auditFilters, dayLabel, eventName, findMore, hiddenNotes, reasonText, RESTORATION_DECIDED, shortRoute, shortUser, targetOf, utcDay, utcHour, writeOf, type AuditItem, type AuditPage, type AuditRequest, type AuditSearch, type WriteTarget } from '@/lib/access/audit'
import { jobDomainName, regionName } from '@/lib/ops/names'
import { shortId } from '@/lib/ui/palette'
import AuditDates from './AuditDates'
import styles from './access.module.css'

const Mono = ({ children, title }: { children: ReactNode; title?: string }) => <span className={styles.mono} title={title}>{children}</span>
const Muted = ({ children }: { children: ReactNode }) => <span className={styles.muted}>{children}</span>
const NOT_RECORDED = <MissingValue reason="not_recorded" />
const NOT_READABLE = <MissingValue reason="not_known" label="Not readable" />

function Event({ event }: { event: string }) {
  if (event === 'access.denied') return <StatusBadge status="refused" label="Request refused" />
  const name = eventName(event)
  return <span className={styles.event}>{name ?? <Mono>{event}</Mono>}</span>
}

function Who({ item: { actor }, me }: { item: AuditItem; me: string }) {
  if (actor.kind === 'operator') return actor.database_actor ? <Mono>{actor.database_actor}</Mono> : NOT_RECORDED
  if (actor.kind === 'agent') return <><Muted>Agent </Muted>{actor.agent_subject ? <Mono>{actor.agent_subject}</Mono> : NOT_RECORDED}</>
  return <><Muted>Person </Muted>{actor.user_id ? <Mono title={actor.user_id}>{shortUser(actor.user_id)}</Mono> : NOT_RECORDED}{actor.user_id === me ? <Muted> You</Muted> : null}</>
}

function TargetText({ item }: { item: AuditItem }) {
  const target = targetOf(item)
  switch (target.kind) {
    case 'account': return <span title={target.account}>account {shortId(target.account)}</span>
    case 'text': return <span title={target.text}>{shortRoute(target.text)}</span>
    case 'not_recorded': return NOT_RECORDED
    case 'not_readable': return NOT_READABLE
  }
}

function Reason({ item }: { item: AuditItem }) {
  const reason = reasonText(item)
  if (!reason) return NOT_READABLE
  return reason === item.reason ? <span title={reason}>{reason}</span> : <Muted>{reason}</Muted>
}

const columns = (me: string): Column<AuditItem>[] => [
  { key: 'time', label: 'UTC', width: 62, mono: true, phone: 'rail', render: item => <time dateTime={item.created_at}>{utcHour(item.created_at)}</time> },
  { key: 'event', label: 'Event', width: 196, rowHeader: true, phone: 'title', render: item => <Event event={item.event} /> },
  { key: 'who', label: 'Who', width: 186, phone: 'start', phoneLabel: '', render: item => <Who item={item} me={me} /> },
  { key: 'target', label: 'Target', mono: true, phone: 'start', phoneLabel: '', render: item => <TargetText item={item} /> },
  { key: 'reason', label: 'Reason', width: 158, hideBelow: 840, phone: 'start', phoneLabel: '', render: item => <Reason item={item} /> },
]

const list = { caption: 'Audit log, newest first', mode: 'server', rowKey: (item: AuditItem) => item.id } as const

export function AuditLoading() {
  return <ListPage {...list} state="loading" filters={auditFilters({})} rows={[]} columns={columns('')} empty={null} />
}

function Strip({ asked, dates }: { asked: AuditSearch; dates: AuditRequest['dates'] }) {
  const chips = auditChips(asked)
  if (!dates && chips.length === 0) return null
  return (
    <div className={styles.strip}>
      {dates ? <AuditDates {...dates} /> : null}
      {chips.map(({ param, label, value, full, href }) => (
        <LinkButton key={param} href={href} className={styles.chip}>
          <VisuallyHidden>Remove </VisuallyHidden><Muted>{label}</Muted><span className={styles.chipValue} title={full}><Mono>{value}</Mono></span><Icon name="close" size={12} />
        </LinkButton>
      ))}
    </div>
  )
}

type AuditLogProps = {
  asked: AuditSearch
  request: AuditRequest
  now: string
  /** The person who is reading. */
  me: string
} & ({ page: AuditPage; prompt?: undefined } | { page?: undefined; /** Why there is no list. */ prompt: ReactNode })

export default function AuditLog({ asked, request, now, me, page, prompt }: AuditLogProps) {
  const items = page?.items ?? []
  const nothing = <PromptPanel tone="empty" label="Empty" title="No events in this period" description="Nothing matches these filters."
    action={request.filtered ? <LinkButton href="/access/audit">Clear filters</LinkButton> : undefined} />
  // The window of the first page goes on to the next ones.
  const window = page ?? { from: String(asked.from ?? ''), to: String(asked.to ?? '') }
  return (
    <ListPage
      {...list} filters={auditFilters(asked)} rows={items} columns={columns(me)} panel={item => <Detail item={item} asked={asked} now={now} me={me} />}
      groupOf={item => utcDay(item.created_at)} groups={[...new Set(items.map(item => utcDay(item.created_at)))].map(day => ({ key: day, label: dayLabel(day, now), count: false }))}
      notices={<Strip asked={asked} dates={request.dates} />}
      // The words of this list, in the place of the general ones.
      failed={prompt ?? (items.length === 0 && !request.deep ? nothing : undefined)} empty={nothing}
      footer={<Pagination mode="cursor" nextCursor={page?.next_cursor ?? null} pinned={{ from: window.from, to: window.to }} note={page ? <span className={styles.hidden}>{hiddenNotes(page).join(' ')}</span> : null} />}
    />
  )
}

/** The values the line has. A write says only the ones it was sent with. */
function writeFacts({ job_id: job, ticker, tickers, exchange, region, domain, mode, scope, dry_run: dry, plan_digest: plan, decision }: WriteTarget): Fact[] {
  const given = (label: string, value: ReactNode, rest: Partial<Fact> = {}): Fact[] => value === null || value === undefined ? [] : [{ label, value, ...rest }]
  const named = (label: string, name: { text: string; code: boolean } | null) => given(label, name?.text, { mono: name?.code })
  return [
    ...given('Ticker', ticker && <TextLink kind="object" href={`/tickers/${encodeURIComponent(ticker)}`}>{ticker}</TextLink>, { mono: true }),
    ...given('Tickers', tickers, { mono: true }),
    ...given('Job', job && <TextLink kind="object" href={`/data/jobs/${encodeURIComponent(job)}`}>{shortId(job)}</TextLink>, { mono: true, copy: job ?? undefined }),
    ...named('Domain', domain ? jobDomainName(domain) : null), ...named('Region', regionName(region)), ...given('Exchange', exchange, { mono: true }),
    ...given('Mode', mode, { mono: true }), ...given('Scope', scope, { mono: true }), ...given('Dry run', dry === null ? null : dry ? 'Yes' : 'No'),
    ...given('Decision', decision && (decision === 'approve' ? 'Approve' : 'Reject')), ...given('Plan digest', plan, { mono: true, copy: plan ?? undefined }),
  ]
}

const KINDS = { human: 'Person', agent: 'Agent', operator: 'Operator' } as const

function Detail({ item, asked, now, me }: { item: AuditItem; asked: AuditSearch; now: string; me: string }) {
  const { actor, event, permission, role_key: role, subject_user_id: subject } = item
  const target = targetOf(item), reason = reasonText(item), write = writeOf(item), more = findMore(asked, item)
  const fact = (label: string, value: string | null): Fact => ({ label, value, missing: 'not_recorded', copy: value, mono: true })
  const given = (label: string, value: string | null): Fact[] => value ? [fact(label, value)] : []
  return (
    <SidePanel title={eventName(event) ?? event} meta={<Timestamp value={item.created_at} format="datetime" zone="utc" now={now} />}>
      <PanelSection title="Who">
        <FactList items={[
          { label: 'Kind', value: actor.user_id === me ? `${KINDS[actor.kind]}, you` : KINDS[actor.kind] },
          ...(actor.kind === 'human' ? [fact('Identifier', actor.user_id)] : []),
          ...(actor.kind === 'agent' ? [fact('Name', actor.agent_subject), fact('Issuer', actor.agent_issuer), fact('Work', actor.work_key), fact('Mandate', actor.mandate_ref)] : []),
          ...(actor.kind === 'operator' ? [fact('Login', actor.database_actor)] : []),
        ]} />
      </PanelSection>
      <PanelSection title="What">
        <FactList items={[
          fact('Event', event), ...given('Permission', permission).map(item => ({ ...item, value: wordsOf(permission!) })), ...given('Role', role),
          // In a request it is the person who asked, again.
          ...(event.startsWith('access.') ? [] : given('User', subject)),
          ...(target.kind === 'account' ? [{ label: 'Account', value: <TextLink kind="object" href={`/customers/${target.account}`}>{shortId(target.account)}</TextLink>, copy: target.account, mono: true }] : []),
          ...(write ? writeFacts(write) : event === 'write.requested' ? [{ label: 'Target', value: NOT_READABLE }] : []),
          event === 'write.requested' ? { label: 'Request', value: reason } : { label: 'Reason', value: reason ? item.reason : NOT_READABLE, mono: reason !== null && reason !== item.reason },
          fact('Line id', item.id),
        ]} />
        {event === 'write.requested' ? <p className={`${styles.text} ${styles.gap}`}>This shows that the write was requested, not that it was done.</p> : null}
        {event === RESTORATION_DECIDED ? <p className={`${styles.text} ${styles.gap}`}>This shows the decision, not that prices were restored. The write beside it has the ticker and the plan.</p> : null}
        {event === 'access.allowed' ? <p className={`${styles.text} ${styles.gap}`}>This shows that the request was allowed, not its result.</p> : null}
        {event === 'account.read' || event === 'ticker.read' ? <p className={`${styles.text} ${styles.gap}`}>The line is written before the read, so it does not show that something was read.</p> : null}
      </PanelSection>
      {more.length ? <PanelSection title="Find more"><div className={styles.links}>{more.map(({ label, href }) => <TextLink key={label} href={href}>{label}</TextLink>)}</div></PanelSection> : null}
    </SidePanel>
  )
}
