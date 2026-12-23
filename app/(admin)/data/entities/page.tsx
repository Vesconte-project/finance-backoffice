import type { ReactNode } from 'react'
import { ShellData } from '@/components/shell/ShellContext'
import { ReviewList, SourceList } from '@/components/data/ReviewList'
import { FoundList, UnresolvedList } from '@/components/data/UnresolvedList'
import ReadAgain from '@/components/ui/ReadAgain'
import WaitAndRead from '@/components/ui/WaitAndRead'
import { requireAdminUser } from '@/lib/admin-auth'
import { parseEntities, parseEntitySources, parseReviews, parseTail } from '@/lib/data/entities'
import { readState, type ReadState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import type { FilterSpec } from '@/lib/ui/filters'
import { readOffset } from '@/lib/ui/pagination'
import { waitsOf } from '@/lib/ui/unread'

type Search = Record<string, string | string[] | undefined>
const first = (value: string | string[] | undefined): string | null => (Array.isArray(value) ? value[0] : value)?.trim() || null

export default async function EntitiesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requireAdminUser()
  const params = await searchParams
  const view = first(params.view), q = first(params.q)?.slice(0, 128), offset = readOffset(params.offset)
  // Its count is in every view.
  const tailReading = readState('entity-layer.tail', { query: { limit: 1000 } }, parseTail, admin)
  const withTail = async <T,>(reading: Promise<ReadState<T>>, label: string, list: (reading: ReadState<T>, segments: FilterSpec['segments'], actions: ReactNode, tail: Awaited<typeof tailReading>) => ReactNode) => {
    const [tail, other] = await Promise.all([tailReading, reading])
    const count = tail.state === 'ok' && tail.data.published ? tail.data.unresolved : null
    const segments = { param: 'view', label: 'View', options: [{ value: 'unresolved', label: 'Unresolved', count }, { value: 'review', label: 'Review queue' }, { value: 'sources', label: 'Sources' }] }
    return (
      <>
        <ShellData sources={[answerSource('unresolved', 'Unresolved', tail), answerSource(label.toLowerCase(), label, other)]} />
        <WaitAndRead readings={[tail, other]} />
        {list(other, segments, <ReadAgain waits={waitsOf([tail, other])} />, tail)}
      </>
    )
  }

  if (view === 'review') {
    return withTail(readState('entity-layer.review', { query: { limit: 200 } }, parseReviews, admin), 'Reviews',
      (review, segments, actions) => <ReviewList review={review} filters={{ segments }} actions={actions} offset={offset} />)
  }
  if (view === 'sources') {
    return withTail(readState('entity-layer.source-health', { query: { sample_limit: 1 } }, parseEntitySources, admin), 'Sources',
      (sources, segments, actions) => <SourceList sources={sources} filters={{ segments }} actions={actions} />)
  }
  const search = { param: 'q', label: 'Search all entities', placeholder: 'Name, symbol or LEI' }
  return withTail(readState('entity-layer.entities', { query: q ? { q, limit: 100 } : { limit: 1000 } }, parseEntities, admin), 'Entities', (entities, segments, actions, tail) => q
    ? <FoundList entities={entities} filters={{ search, segments }} actions={actions} offset={offset} />
    : <UnresolvedList tail={tail} entities={entities} chosen={{ country: first(params.country), reason: first(params.reason) }} filters={{ search, segments }} actions={actions} offset={offset} />)
}
