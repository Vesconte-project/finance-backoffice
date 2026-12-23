import FactList, { type Fact } from '@/components/ui/FactList'
import LinkButton, { TextLink } from '@/components/ui/LinkButton'
import MissingValue from '@/components/ui/MissingValue'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import type { TickerRequest } from '@/lib/answers/tickers-requests'
import { reviewOverdue } from '@/lib/ops/counters'
import { exchangeName, regionName, registryName, suspensionReason, validationReason } from '@/lib/ops/names'
import { rejection } from '@/lib/universe/requests'
import { tickerHref } from '@/lib/universe/tickers'
import FollowedRequest, { type FollowedRequestProps } from './FollowedRequest'
import NameText from './NameText'
import RejectTicker from './RejectTicker'
import styles from './Universe.module.css'

export const ReasonText = ({ entry }: { entry: TickerRequest }) =>
  <NameText name={entry.status === 'suspended' ? { text: suspensionReason(entry.suspension_reason), code: false } : validationReason(entry.validation_reason)} />

export function ReviewBy({ entry, now }: { entry: TickerRequest; now: string }) {
  return <span className={styles.review}>
    <Timestamp value={entry.review_by} format="day" now={now} missing="not_recorded" />
    {reviewOverdue(entry, new Date(now)) ? <StatusBadge status="partial" label="Review overdue" /> : null}
  </span>
}

const SENTENCES: Record<string, string> = { pending_validation: 'This request is waiting for validation.', rejected: 'The ticker was rejected.', active: 'The ticker is active in the registry.', suspended: 'The ticker is suspended.' }
const run = (label: string, id: string | null): Fact => ({ label, value: id && <TextLink href={`/operations/runs?selected=${encodeURIComponent(id)}`}>{`${id.slice(0, 8)}${id.length > 8 ? '…' : ''}`}</TextLink>, copy: id, mono: true, missing: 'not_recorded' })

type RequestPanelProps = { entry: TickerRequest; /** What [Reject ticker] needs. */ permission: string; environment: string | null; /** The clock of the server at the reading. */ readAt: string; now: string; /** The request that is followed, when it is about this entry. */ followed?: Pick<FollowedRequestProps, 'reading' | 'closeHref'> }

export default function RequestPanel({ entry: listed, permission, environment, readAt: listReadAt, now, followed }: RequestPanelProps) {
  // The registry was read again after the list, and one panel does not say two states.
  const read = followed?.reading.entries[0], entry = read ?? listed, readAt = read && followed ? followed.reading.entryReadAt : listReadAt
  const { normalized_symbol: symbol, input_symbol } = entry, reject = rejection(entry)
  const code = (label: string, value: string | null): Fact => ({ label, value, mono: true, missing: 'not_recorded' })
  const time = (label: string, value: string | null): Fact => ({ label, value: <Timestamp value={value} format="datetime" zone="utc" now={now} missing="not_recorded" /> })
  const open = symbol ? <LinkButton variant="primary" href={tickerHref(symbol)}>Open ticker</LinkButton> : undefined
  const sentence = SENTENCES[entry.status] ?? 'The state of this entry is not known.'
  const button = reject ? <RejectTicker key={entry.registry_key} rejection={reject} updatedAt={entry.updated_at} readAt={readAt} permission={permission} environment={environment} followed={followed !== undefined} now={now} /> : undefined
  return (
    <SidePanel
      title={symbol ?? input_symbol} meta={registryName(entry.status) ?? <MissingValue reason="not_known" />}
      next={followed ? undefined : { text: sentence, action: open, secondary: button }}
    >
      {followed ? <>
        <FollowedRequest registryKey={entry.registry_key} place="panel" {...followed} now={now} />
        <PanelSection title="Entry"><p className={styles.note}>{sentence}</p><div className={styles.buttons}>{open}{button}</div></PanelSection>
      </> : null}
      {entry.status === 'suspended' ? <PanelSection title="Suspension"><FactList items={[
        { label: 'Reason', value: <ReasonText entry={entry} /> }, time('Since', entry.suspended_at), { label: 'Review by', value: <ReviewBy entry={entry} now={now} /> },
      ]} /></PanelSection> : null}
      <PanelSection title="Registry"><FactList items={[
        code('Registry key', entry.registry_key), code('Requested', input_symbol),
        { label: 'Exchange', value: <NameText name={exchangeName({ mic: entry.exchange_mic, exchange: entry.exchange })} /> }, { label: 'Region', value: <NameText name={regionName(entry.region)} /> },
        code('Status', entry.status), code('Validation', entry.validation_status), code('Promotion', entry.promotion_status),
        ...(entry.status === 'suspended' ? [] : [{ label: 'Reason', value: <ReasonText entry={entry} /> }]),
        code('Instrument', entry.instrument_type), code('Currency', entry.currency), time('Last validated', entry.last_validated_at), time('Last change', entry.updated_at),
      ]} /></PanelSection>
      <PanelSection title="Runs">
        <p className={styles.note}>These may belong to an earlier attempt.</p>
        <FactList items={[run('Validation run', entry.validation_flow_run_id), run('Backfill run', entry.backfill_flow_run_id), run('Onboarding run', entry.onboarding_flow_run_id)]} />
      </PanelSection>
    </SidePanel>
  )
}
