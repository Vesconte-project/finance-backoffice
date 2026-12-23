import { redirect } from 'next/navigation'
import { ShellData } from '@/components/shell/ShellContext'
import DataTable from '@/components/ui/DataTable'
import LinkButton from '@/components/ui/LinkButton'
import ListPage from '@/components/ui/ListPage'
import PageSection from '@/components/ui/PageSection'
import PromptPanel from '@/components/ui/PromptPanel'
import Timestamp from '@/components/ui/Timestamp'
import CandidatePanel from '@/components/universe/CandidatePanel'
import FollowedBatch from '@/components/universe/FollowedBatch'
import FollowedRequest from '@/components/universe/FollowedRequest'
import FollowPlace from '@/components/universe/FollowPlace'
import OnboardBar from '@/components/universe/OnboardBar'
import { candidateColumns } from '@/components/universe/onboarding-columns'
import OnboardingSelection, { SourceChoice, SourceWarning } from '@/components/universe/OnboardingSelection'
import ReadAgain from '@/components/ui/ReadAgain'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import styles from '@/components/universe/Universe.module.css'
import { isPermitted, OPERATIONS } from '@/lib/admin-api/operations'
import { requireAdminUser } from '@/lib/admin-auth'
import { readState } from '@/lib/ops/read'
import { answerSource } from '@/lib/ops/sources'
import { environmentName } from '@/lib/ui/environment'
import { matchesFilters } from '@/lib/ui/filters'
import { changedSearch, type ParamChanges } from '@/lib/ui/url'
import type { Params } from '@/lib/universe/address'
import {
  cleanOnboardingAddress, facetsOf, onboardingFilters, onboardingValues, parseFrontier, parseSearch, PATH, QUERY_MAX, readOnboardingAddress, SEARCH_LIMIT, type Frontier,
} from '@/lib/universe/onboarding'
import { checkRegistry, readFollowed } from '@/lib/universe/registry'

export const metadata = { title: 'Onboarding' }

const PERMISSIONS = { one: OPERATIONS['tickers.request'].permissions.join(', '), many: OPERATIONS['tickers.backfill-bulk'].permissions.join(', ') }

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [admin, params] = [await requireAdminUser(), await searchParams]
  const asked = readOnboardingAddress(params), { source, q, follow } = asked
  const tooLong = q.length > QUERY_MAX
  const [search, frontier, followed, check] = await Promise.all([
    source === 'search' && q && !tooLong ? readState('tickers.onboarding-preview', { query: { q } }, parseSearch) : null,
    source === 'frontier' ? readState('relationship-map.frontier', {}, parseFrontier) : null,
    follow.length ? readFollowed(follow) : null, asked.check.length ? checkRegistry(asked.check) : null])
  const now = new Date().toISOString()
  const reading = search ?? frontier, unread = reading !== null && reading.state !== 'ok'
  const candidates = reading?.state === 'ok' ? reading.data.candidates : []
  const spec = onboardingFilters(source, candidates), values = onboardingValues(spec, params)
  // The backend already searched. The other filters look only at what it sent.
  const rows = source === 'frontier' ? candidates : candidates.filter(item => matchesFilters({ ...spec, search: undefined }, values, facetsOf(item)))
  // With a failed reading the address stays, so that it can be read again.
  const clean = cleanOnboardingAddress(params, asked, unread ? undefined : values, unread || rows.some(({ key }) => key === asked.selected) ? asked.selected : null)
  if (clean) redirect(clean)

  const without = (changes: ParamChanges) => `${PATH}${changedSearch(changedSearch('', Object.fromEntries(Object.entries(params).map(([name, value]) => [name, value ?? null]))), changes)}`
  const allowed = isPermitted('tickers.request', admin.permissions) || isPermitted('tickers.backfill-bulk', admin.permissions)
  const failed = tooLong ? <PromptPanel tone="warning" label="Too long" title={`Use up to ${QUERY_MAX} characters.`} />
    : reading && reading.state !== 'ok' ? <Unread form="page" name={source === 'search' ? 'Companies' : 'Candidates'} reading={reading} clearHref={PATH} />
      : source === 'frontier' || rows.length ? undefined
        : !q ? <PromptPanel tone="empty" icon="search" label="Search" title="Type a name or symbol" description="Search covers companies held by the ETFs we read." />
          : candidates.length ? <PromptPanel tone="empty" label="No match" title="Nothing matches these filters" action={<LinkButton href={without({ exchange: null, theme: null, can: null })}>Clear filters</LinkButton>} />
            : <PromptPanel tone="empty" label="No match" title="No match found" description="The search also returns nothing when its source can't be read." action={<ReadAgain>Try again</ReadAgain>} />
  const closeHref = without({ follow: null })
  const one = followed && follow.length === 1 ? { registryKey: follow[0], reading: followed, closeHref, now } : null
  return <OnboardingSelection now={now}><FollowPlace>
    {reading ? <ShellData sources={[answerSource('candidates', source === 'search' ? 'Search' : 'Frontier', reading)]} /> : null}
    <WaitAndRead readings={reading ? [reading] : []} />
    <div className={styles.overBar} data-bar={allowed || undefined}><ListPage
      mode={source === 'search' ? 'server' : 'browser'} caption="Companies that can be added" columns={candidateColumns(allowed)} rows={rows} rowKey={({ key }) => key} facets={facetsOf}
      openFirst={rows[0]?.key} filters={spec} toolbarActions={<SourceChoice source={source} />} failed={failed}
      panel={item => <CandidatePanel candidate={item} followed={one && item.entryKey === one.registryKey ? one : undefined} />}
      notices={<>
        {one ? <FollowedRequest place="list" {...one} /> : null}
        {followed && follow.length > 1 ? <FollowedBatch keys={follow} reading={followed} closeHref={closeHref} now={now} /> : null}
        <SourceWarning />
        {allowed ? <OnboardBar check={check} permissions={PERMISSIONS} environment={environmentName()} now={now} />
          : <PromptPanel size="line" tone="warning" title="You can't start onboarding." description={<span className={styles.mono}>{PERMISSIONS.one}, {PERMISSIONS.many}</span>} />}
        {search?.state === 'ok' && search.data.found >= SEARCH_LIMIT ? <PromptPanel size="line" tone="empty" title={`The first ${SEARCH_LIMIT} matches are shown.`} description="Narrow the search." /> : null}
      </>}
      footer={frontier?.state === 'ok' ? <FrontierEnd frontier={frontier.data} now={now} /> : undefined}
      empty={<PromptPanel tone="empty" label="Empty" title="No candidates" description="The relationship map has no untracked company to propose." />}
    /></div>
  </FollowPlace></OnboardingSelection>
}

/** What comes after the candidates: how many there are, and the themes with companies to add. */
function FrontierEnd({ frontier: { candidates, total, generatedAt, themes }, now }: { frontier: Frontier; now: string }) {
  return <>
    <p className={styles.built}>{`${candidates.length} of ${total}`}<span>Built <Timestamp value={generatedAt} format="datetime" zone="utc" now={now} /></span></p>
    {themes.length ? <div className={styles.themes}><PageSection title="Untapped themes"><DataTable
      embedded caption="Untapped themes" rows={themes} rowKey={({ theme }) => theme} columns={[
        { key: 'theme', label: 'Theme', rowHeader: true, render: ({ theme }) => theme },
        { key: 'tracked', label: 'Tracked', width: 120, mono: true, render: ({ tracked, total: all }) => `${tracked} of ${all}` },
        { key: 'add', label: 'Can be added', width: 120, align: 'end', mono: true, render: ({ onboardable }) => onboardable },
      ]}
    /></PageSection></div> : null}
  </>
}
