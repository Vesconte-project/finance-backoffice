import type { ReactNode } from 'react'
import FactList from '@/components/ui/FactList'
import ListPage from '@/components/ui/ListPage'
import MissingValue from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Unread from '@/components/ui/Unread'
import type { Column } from '@/components/ui/table-view'
import { foundRows, groupReason, groupTail, isGrouped, largestName, reasonName, resolvedText, stateName, type Entities, type EntityRow, type Published, type Tail } from '@/lib/data/entities'
import { countryName } from '@/lib/data/names'
import type { ReadState } from '@/lib/ops/read'
import type { FilterSpec } from '@/lib/ui/filters'
import { shortId } from '@/lib/ui/palette'
import BatchPages, { pageOf } from './BatchPages'
import ClearButton from './ClearButton'
import NotPublished from './NotPublished'
import styles from './Data.module.css'

type ListProps = { filters: FilterSpec; actions: ReactNode; offset: number }
const NAMED_SYMBOLS = 3

const EntityName = ({ entity }: Pick<EntityRow, 'entity'>) => entity ? entity.name ?? <MissingValue reason="not_recorded" /> : <MissingValue reason="not_known" label="Entity not known" />
const countryText = ({ entity }: EntityRow): string => entity ? countryName(entity.country) ?? 'Not recorded' : 'Not known'
const Country = ({ entity }: Pick<EntityRow, 'entity'>) => (entity && countryName(entity.country)) ?? <MissingValue reason={entity ? 'not_recorded' : 'not_known'} />

const COMPANY: Column<EntityRow>[] = [
  { key: 'entity', label: 'Entity', phone: 'title', render: row => <EntityName entity={row.entity} /> },
  { key: 'listings', label: 'Listings', width: 280, mono: true, phone: 'start', render: ({ symbols }) => {
    const more = symbols.length - NAMED_SYMBOLS
    return symbols.length === 0 ? null : <>{symbols.slice(0, NAMED_SYMBOLS).join(', ')}{more > 0 ? <span className={styles.muted}> and {more} more</span> : null}</>
  } },
]

/** The companies with two or more listings that are not matched to one entity. */
export function UnresolvedList({ tail, entities, chosen, filters, ...frame }: ListProps & { tail: ReadState<Published<Tail>>; entities: ReadState<Published<Entities>>; chosen: { country: string | null; reason: string | null } }) {
  const read = tail.state === 'ok' && tail.data.published ? tail.data : null
  const companies = entities.state === 'ok' && entities.data.published ? entities.data : null
  const groups = read ? groupTail(read.rows, companies?.rows ?? []) : []
  const countries = [...new Set(groups.flatMap(({ entity }) => entity?.country && countryName(entity.country) ? [entity.country] : []))]
  const reasons = [...new Set(read?.rows.map(({ reason }) => reason))].filter(reason => reasonName(reason) !== 'Not verified')
  // A filter over part of the list would hide that the rest was not read.
  const selects = !read?.whole || groups.length === 0 ? [] : [
    ...(companies && countries.length > 0 ? [{ param: 'country', label: 'Country', options: [{ value: '', label: 'Any' }, ...countries.map(value => ({ value, label: countryName(value)! })).sort((a, b) => a.label.localeCompare(b.label))] }] : []),
    { param: 'reason', label: 'Reason', options: [{ value: '', label: 'Any' }, ...reasons.map(value => ({ value, label: reasonName(value) }))] },
  ]
  const wanted = (param: 'country' | 'reason') => selects.find(select => select.param === param)?.options.some(({ value }) => value === chosen[param]) ? chosen[param] : null
  const country = wanted('country'), reason = wanted('reason')
  const rows = groups.filter(({ entity, tail }) => (!country || entity?.country === country) && (!reason || tail.some(item => item.reason === reason)))
  const cut = companies !== null && companies.total > companies.rows.length

  let failed: ReactNode = null
  if (tail.state !== 'ok') failed = <Unread name="Entities" reading={tail} />
  else if (!read) failed = <NotPublished />
  else if (groups.length === 0 && read.unresolved !== 0) failed = <PromptPanel tone="warning" label="Not listed" title="The companies are not listed" description="The answer stopped before them." />

  return (
    <ListPage
      mode="server" caption="Companies with two or more unmatched listings, the largest first" filters={{ ...filters, selects }} toolbarActions={frame.actions}
      notices={read && groups.length > 0 ? <>
        {read.whole ? null : <PromptPanel size="line" tone="warning" title="Only part of the listings was read." />}
        {entities.state === 'ok' ? null : <Unread form="line" name="The companies" reading={entities} rest="Listings could not be grouped by company." />}
        {companies && !isGrouped(groups, read.unresolved) ? <PromptPanel size="line" tone="warning" title={cut ? 'Only the first 1,000 entities were read.' : 'Not every entity could be grouped.'} description={cut ? 'Some listings are not grouped.' : undefined} /> : null}
      </> : undefined}
      columns={[
        ...COMPANY,
        { key: 'country', label: 'Country', width: 140, hideBelow: 840, phone: 'start', render: row => <><span className={styles.onPhone}>{countryText(row)}, {groupReason(row.tail)}</span><span className={styles.offPhone}><Country entity={row.entity} /></span></> },
        { key: 'largest', label: 'Largest by value', width: 128, phone: 'hidden', hideBelow: 1000, render: ({ tail }) => largestName(tail) },
        { key: 'reason', label: 'Reason', width: 240, phone: 'hidden', render: ({ tail }) => <Reason text={groupReason(tail)} /> },
      ]}
      rows={pageOf(rows, frame.offset)} rowKey={({ key }) => key} panel={row => <EntityPanel row={row} />}
      failed={failed}
      empty={<PromptPanel tone="empty" label="None" title="No unresolved companies" description="No company has two or more unmatched listings." />}
      footer={<BatchPages batchId={read?.batchId ?? null} offset={frame.offset} total={rows.length} />}
    />
  )
}

const Reason = ({ text }: { text: string }) => text === 'Not verified' ? <StatusBadge status="unknown" /> : text

/** What a search found among all the companies, matched or not. */
export function FoundList({ entities, filters, ...frame }: ListProps & { entities: ReadState<Published<Entities>> }) {
  const read = entities.state === 'ok' && entities.data.published ? entities.data : null
  const rows = foundRows(read?.rows ?? [])
  let failed: ReactNode = null
  if (entities.state !== 'ok') failed = <Unread name="Entities" reading={entities} clearHref="/data/entities" invalid={entities.state === 'invalid' ? entities.message?.replace(/\bq\b/, 'Search') : undefined} />
  else if (!read) failed = <NotPublished />
  else if (read.total === 0) failed = <PromptPanel tone="empty" label="No match" title="No entity matches this search" action={<ClearButton params={['q']} mode="server" />} />
  return (
    <ListPage
      mode="server" caption="Companies that match the search" filters={filters} toolbarActions={frame.actions}
      notices={read && read.total > read.rows.length ? <PromptPanel size="line" tone="warning" title={`Showing ${read.rows.length} of ${read.total}.`} description="Narrow the search." /> : undefined}
      columns={[
        ...COMPANY,
        { key: 'country', label: 'Country', width: 140, hideBelow: 840, phone: 'start', render: row => <Country entity={row.entity} /> },
        { key: 'state', label: 'State', width: 220, phone: 'start', render: ({ entity }) => resolvedText(entity!.listings) ?? <StatusBadge status="unknown" /> },
      ]}
      rows={pageOf(rows, frame.offset)} rowKey={({ key }) => key} panel={row => <EntityPanel row={row} />}
      failed={failed} empty={null}
      footer={<BatchPages batchId={read?.batchId ?? null} offset={frame.offset} total={rows.length} />}
    />
  )
}

function EntityPanel({ row: { entity, symbols, tail } }: { row: EntityRow }) {
  const listings = entity?.listings ?? symbols.map(symbol => ({ symbol, exchange: null, country: null, method: null, confidence: null, status: null }))
  return (
    <SidePanel title={entity ? entity.name ?? 'Name not recorded' : 'Entity not known'} meta={`${listings.length} ${listings.length === 1 ? 'listing' : 'listings'}`}>
      <PanelSection title="Identity">
        <FactList items={[
          { label: 'Entity id', value: entity?.id && <span title={entity.id}>{shortId(entity.id)}</span>, copy: entity?.id, mono: true },
          { label: 'LEI', value: entity?.lei, copy: entity?.lei, mono: true, missing: entity ? 'not_recorded' : 'not_known' },
          { label: 'Country', value: entity && countryName(entity.country), missing: entity ? 'not_recorded' : 'not_known' },
        ]} />
      </PanelSection>
      {listings.map(({ symbol, exchange, country, method, confidence, status }) => {
        const reason = tail.find(item => item.symbol === symbol)?.reason
        const missing = entity ? 'not_recorded' as const : 'not_known' as const
        const state = status && stateName(status)
        return (
          <PanelSection key={symbol} title={symbol}>
            <FactList items={[
              { label: 'Exchange', value: exchange, missing }, { label: 'Country', value: countryName(country), missing }, { label: 'Matched by', value: method, mono: true, missing },
              { label: 'Confidence', value: confidence, mono: true, missing }, { label: 'State', value: status ? state ?? <StatusBadge status="unknown" /> : null, missing },
              ...(status && !state ? [{ label: 'State served', value: status, mono: true }] : []),
              ...(reason ? [{ label: 'Reason', value: <Reason text={reasonName(reason)} /> }] : []),
              ...(reason && reasonName(reason) === 'Not verified' ? [{ label: 'Reason served', value: reason, mono: true }] : []),
            ]} />
          </PanelSection>
        )
      })}
      {tail.length > 0 ? <PanelSection title="Reasons">Reasons may be incomplete.</PanelSection> : null}
    </SidePanel>
  )
}
