import FactList, { type Fact } from '@/components/ui/FactList'
import MissingValue from '@/components/ui/MissingValue'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import { regionName } from '@/lib/ops/names'
import type { Candidate } from '@/lib/universe/onboarding'
import { CandidateState } from './onboarding-columns'
import FollowedRequest, { type FollowedRequestProps } from './FollowedRequest'
import NameText from './NameText'

/** Who the company is, and how that is known. */
export default function CandidatePanel({ candidate, followed }: { candidate: Candidate; /** The request that is followed, when it is about this company. */ followed?: Omit<FollowedRequestProps, 'place'> }) {
  const { symbol, name, state, region, exchange, country, listingCountry, isin, etfs, themes, resolvedBy, confidence, registry } = candidate
  const fact = (label: string, value: string | null, mono = false): Fact => ({ label, value, mono, missing: 'not_recorded' })
  return <SidePanel title={name ?? symbol} identifier={symbol} meta={<CandidateState state={state} />}>
    {followed ? <FollowedRequest place="panel" {...followed} /> : null}
    <PanelSection title="Identity"><FactList items={[
      { label: 'Region', value: <NameText name={regionName(region)} /> }, fact('Exchange', exchange, true), fact('Country', country), fact('Listed in', listingCountry), fact('ISIN', isin, true),
      fact('ETF', etfs.join(', '), true), fact('Theme', themes.join(', ')), fact('Resolved by', resolvedBy, true), fact('Confidence', confidence?.toFixed(2) ?? null, true),
      { label: 'Registry', value: registry === undefined ? <MissingValue reason="not_read" /> : registry },
    ]} /></PanelSection>
  </SidePanel>
}
