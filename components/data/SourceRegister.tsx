import type { ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import { TextLink } from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import MissingValue, { QuietFact } from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import type { Column } from '@/components/ui/table-view'
import { attentionText, kindDetail, marketsText, ofLines, oldestCheck, standingView, termName, type DataKind, type DataSource, type Newest, type PartKey, type Right, type SourceRegister as Register } from '@/lib/data/sources'
import { dayText } from '@/lib/data/names'
import type { ReadState } from '@/lib/ops/read'
import type { FilterSpec } from '@/lib/ui/filters'
import styles from './Data.module.css'

type Named = (id: string) => DataSource | undefined
type Context = { named: Named; now: string }
const NAMED_SOURCES = 2

const nameOf = (named: Named, id: string) => named(id)?.name ?? 'Name not known'
// One per line: the name of a source can have a comma.
const Names = ({ ids, named }: { ids: readonly string[]; named: Named }) => ids.map(id => <span key={id}>{nameOf(named, id)} </span>)
const Day = ({ value, now }: { value: string | null; now: string }) => <Timestamp value={value} format="day" now={now} missing="not_recorded" />

/** Without a source the data is missing. A group of series always has one, so there it is the register that lacks its name. */
const noSource = (origin: DataKind['origin']) => origin === 'series' ? <MissingValue reason="not_recorded" label="Not registered" /> : <QuietFact fact="None" />

function Sources({ kind: { origin, sources, how }, named }: { kind: DataKind; named: Named }) {
  if (sources.length === 0) return noSource(origin)
  // Three names are as short as two and a count of one.
  const shown = sources.length > NAMED_SOURCES + 1 ? sources.slice(0, NAMED_SOURCES) : sources, more = sources.length - shown.length
  return <span className={styles.lines}><Names ids={shown} named={named} />{more > 0 ? <span className={styles.muted}>and {more} more </span> : null}{how ? <small>{how}</small> : null}</span>
}

const Since = ({ kind: { origin, since }, now }: { kind: DataKind; now: string }) =>
  since === null && origin === 'register' ? <span className={styles.muted}>From the start</span> : <Day value={since} now={now} />

function NewestDay({ newest, now }: { newest: Newest | null; now: string }) {
  switch (newest?.status) {
    case undefined: return <QuietFact fact="None" />
    case 'ok': return <Day value={newest!.date} now={now} />
    case 'not_recorded': return <MissingValue reason="not_recorded" />
    case 'not_measured': return <QuietFact fact="Not measured" />
    case 'unavailable': return <MissingValue reason="not_available" label="Not read" />
    default: return <StatusBadge status="unknown" />
  }
}

// The day is of the last good figure, and never of when figures began to be missing.
const dataToText = ({ date, partialDate }: Newest, now: string) => partialDate && partialDate !== date ? `, data to ${dayText(now)(partialDate)}` : ''

const columnsOf = (kinds: readonly DataKind[], { named, now }: Context): Column<DataKind>[] => [
  { key: 'data', label: 'Data', strong: true, wrap: true, phone: 'title', render: kind => { const detail = kindDetail(kind, kinds); return <>{kind.name}{detail ? <span className={styles.detail}> {detail}</span> : null}</> } },
  { key: 'source', label: 'Source today', wrap: true, phone: 'start', phoneLabel: '', render: kind => <Sources kind={kind} named={named} /> },
  { key: 'standing', label: 'Standing', width: 120, phone: 'badge', render: ({ standing }) => <StatusBadge {...standingView(standing)} /> },
  { key: 'since', label: 'Since', width: 116, hideBelow: 720, phone: 'hidden', render: kind => <Since kind={kind} now={now} /> },
  { key: 'newest', label: 'Newest data', width: 190, wrap: true, phone: 'start', phoneLabel: 'Newest', render: ({ newest }) => {
    const read = newest?.status === 'ok' ? newest : null, late = read?.late ? ofLines(read.late, read.lines) : null
    return (
      <span className={styles.facts}>
        <NewestDay newest={newest} now={now} />
        {late ? <span className={styles.late}> {late} late</span> : null}
        {read?.partial ? <span className={styles.late}> {read.partial} partial{dataToText(read, now)}</span> : null}
      </span>
    )
  } },
]

const PARTS: Record<PartKey, { failed: string; rest: string; empty: string }> = {
  series: { failed: 'The economic series could not be read.', rest: 'They are not in this list, so nothing is counted.', empty: 'No economic series is written yet.' },
  rights: { failed: 'The terms of the sources could not be read.', rest: 'No use is shown as allowed.', empty: 'No terms are written yet.' },
  freshness: { failed: 'The newest days could not be read.', rest: 'The sources were read.', empty: 'No newest day is written yet.' },
}

function Notices({ parts, register }: { parts: Register['parts']; register: NonNullable<Register['register']> }) {
  const { summary, sources, unreadLines } = register, one = unreadLines.length === 1, last = sources.filter(({ lastResort }) => lastResort).map(({ name }) => name)
  const total = summary ? summary.free + summary.lastResort + summary.missing : 0
  return (
    <>
      {summary ? <PromptPanel size="line" tone="empty" title={`${total} ${total === 1 ? 'kind' : 'kinds'} of data: ${summary.free} free, ${summary.lastResort} on the last resort, ${summary.missing} missing.${attentionText(summary.attention)}`} description={last.length > 0 ? `The last resort is ${last.join(', ')}.` : undefined} /> : null}
      {unreadLines.length > 0 ? <PromptPanel size="line" tone="warning" title={`${one ? 'This line' : 'These lines'} could not be read: ${unreadLines.join(', ')}.`} description={`${one ? 'It is' : 'They are'} not in this list, so nothing is counted.`} /> : null}
      {(Object.keys(PARTS) as PartKey[]).map(key => parts[key] === 'read' ? null
        : <PromptPanel key={key} size="line" tone="warning" title={parts[key] === 'empty' ? PARTS[key].empty : PARTS[key].failed} description={parts[key] === 'empty' ? undefined : PARTS[key].rest} />)}
    </>
  )
}

/** Which source gives each kind of data. Read only: the register is written in another repository. */
export default function SourceRegister({ reading, actions, now }: { reading: ReadState<Register>; actions: ReactNode; now: string }) {
  const register = reading.state === 'ok' ? reading.data.register : null
  const rows = register?.rows ?? [], summary = register?.summary ?? null
  const byId = new Map(register?.sources.map(source => [source.id, source])), named: Named = id => byId.get(id)
  const context = { named, now }
  const filters: FilterSpec = { segments: { param: 'standing', label: 'Show', options: [
    { value: 'all', label: 'All', count: summary && rows.length }, { value: 'last_resort', label: 'Last resort', count: summary && summary.lastResort }, { value: 'missing', label: 'Missing', count: summary && summary.missing },
  ] } }
  const empty = <PromptPanel tone="warning" label="No rows" title="The register of sources is empty" description="It was read, and nobody has written a line." />
  const failed = reading.state !== 'ok' ? <Unread form="page" name="Sources" reading={reading} />
    : reading.data.registerState === 'unavailable' ? <Unread name="The register of sources" reading={{ state: 'unavailable' }} />
    : reading.data.registerState === 'empty' ? empty : null
  return (
    <ListPage
      caption="Kinds of data and their sources" filters={filters} toolbarActions={actions} columns={columnsOf(rows, context)} rows={rows} rowKey={({ id }) => id}
      facets={({ standing }) => ({ values: { standing } })} panel={kind => <KindPanel kind={kind} {...context} />}
      notices={reading.state === 'ok' && register ? <Notices parts={reading.data.parts} register={register} /> : undefined}
      failed={failed} empty={empty}
    />
  )
}

function KindPanel({ kind, named, now }: Context & { kind: DataKind }) {
  const { origin, name, fields, standing, sources, how, next, newest, feedsSite, feedsModels, candidates, noneKnown } = kind
  const inRegister = origin === 'register', oldest = newest ? oldestCheck(newest) : undefined
  const partial = newest?.partial === undefined ? undefined : ofLines(newest.partial, newest.lines)
  const feeds = (value: string | null) => value ?? (inRegister ? <QuietFact fact="None" /> : null)
  return (
    <SidePanel title={name} status={standingView(standing)}>
      <PanelSection title="Data">
        <FactList items={[
          { label: 'Includes', value: fields },
          ...(inRegister ? [{ label: 'Markets', value: marketsText(kind) ?? 'All, except those with a line of their own' }] : []),
          { label: 'Newest', value: <NewestDay newest={newest} now={now} /> },
          ...(newest?.status === 'ok' ? [
            { label: 'Last checked', value: <Timestamp value={newest.checkedAt} format="datetime" now={now} missing="not_recorded" /> },
            ...(oldest === undefined ? [] : [{ label: 'Oldest check', value: <Timestamp value={oldest} format="datetime" now={now} missing="not_recorded" /> }]),
            { label: 'Late', value: ofLines(newest.late, newest.lines) },
            ...(partial === undefined ? [] : [{ label: 'Partial', value: partial && `${partial}${dataToText(newest!, now)}` }]),
          ] : []),
        ]} />
      </PanelSection>
      <PanelSection title="Source">
        <FactList items={[
          { label: 'Today', value: sources.length > 0 ? <span className={styles.lines}><Names ids={sources} named={named} /></span> : noSource(origin) },
          ...(how ? [{ label: 'How', value: how }] : []),
          { label: 'Since', value: <Since kind={kind} now={now} /> },
          ...(next ? [{ label: 'Next change', value: `${next.sources.map(id => nameOf(named, id)).join(' and ') || 'No source'} from ${dayText(now)(next.from)}` }] : []),
        ]} />
      </PanelSection>
      <PanelSection title="Where it is used">
        <FactList items={[{ label: 'Site', value: feeds(feedsSite), missing: 'not_recorded' }, { label: 'Models', value: feeds(feedsModels), missing: 'not_recorded' }]} />
      </PanelSection>
      {/* What is free has nothing to replace. */}
      {candidates.length > 0 || noneKnown || (inRegister && standing !== 'free') ? (
        <PanelSection title="What could replace it">
          {candidates.length > 0 ? <div className={styles.replacements}>{candidates.map(({ source, missing }, index) => (
            <FactList key={index} items={[{ label: 'Source', value: nameOf(named, source) }, { label: 'Still missing', value: missing }, { label: 'Cost', value: named(source)?.cost }]} />
          ))}</div> : noneKnown ?? <MissingValue reason="not_recorded" />}
        </PanelSection>
      ) : null}
      {sources.flatMap(id => named(id) ?? []).map(source => (
        <PanelSection key={source.id} title={`Terms of ${source.name}`}><FactList items={termFacts(source, now)} /></PanelSection>
      ))}
    </SidePanel>
  )
}

function Term({ right, use }: { right: Right; use: 'display' | 'storage' | 'models' }) {
  const term = termName(right, use)
  return !term ? <StatusBadge status="unknown" /> : term.missing ? <MissingValue reason="not_available" label={term.text} /> : term.text
}

const termFacts = ({ url, cost, endedOn, right }: DataSource, now: string): Fact[] => [
  { label: 'Show', value: <Term right={right} use="display" /> }, { label: 'Store', value: <Term right={right} use="storage" /> }, { label: 'Train models', value: <Term right={right} use="models" /> },
  ...(right.status === 'ok' ? [{ label: 'Sentence', value: right.evidence, missing: 'not_recorded' as const }, { label: 'Read on', value: <Day value={right.checkedOn} now={now} /> }] : []),
  { label: 'Cost', value: cost },
  ...(endedOn ? [{ label: 'Stopped on', value: <Day value={endedOn} now={now} /> }] : []),
  ...(url ? [{ label: 'Address', value: <TextLink href={url} external>{new URL(url).host}</TextLink> }] : []),
]
