import type { ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import MissingValue from '@/components/ui/MissingValue'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import Skeleton from '@/components/ui/Skeleton'
import Timestamp from '@/components/ui/Timestamp'
import TryAgain from '@/components/customers/TryAgain'
import type { AdminContext } from '@/lib/admin-auth'
import type { AccessRoles } from '@/lib/answers/access-roles'
import { accessEndingSoon } from '@/lib/ops/access'
import type { ReadState } from '@/lib/ops/read'
import type { Theme } from '@/lib/ui/theme'
import { AccountName, SignOut, ThemeChoice } from './AccountControls'
import styles from './account.module.css'

const SOON = 30 * 86_400_000

/** The grants of this person that work now, one line for each. */
function AccessFacts({ reading, userId, now }: { reading: ReadState<AccessRoles>; userId: string; now: string }) {
  if (reading.state !== 'ok') {
    const missing = reading.state === 'not_served' ? <MissingValue reason="not_available" label="Not on this backend yet" /> : <MissingValue reason="not_known" />
    return <>
      <FactList items={[{ label: 'Role', value: missing }, { label: 'Access ends', value: missing }]} />
      <Why reading={reading} now={now} />
    </>
  }
  const { grants, evaluated_at: at } = reading.data
  // The active ones come first, so a cut among the ended ones hides none of them.
  const cut = accessEndingSoon(reading.data) === null
  const own = grants.filter(grant => grant.user_id === userId && grant.state === 'active' && grant.effective)
  const facts: Fact[] = own.length ? own.flatMap(({ role_key: role, valid_until: until }, index) => {
    const end = <><Timestamp value={until} format="datetime" zone="utc" now={at} />, <Timestamp value={until} format="relative" now={at} /></>
    const which = own.length > 1 ? ` ${index + 1}` : ''
    return [{ label: `Role${which}`, value: role, mono: true }, { label: `Access ends${which}`, value: Date.parse(until) - Date.parse(at) < SOON ? <strong>{end}</strong> : end, mono: true }]
  }) : [{ label: 'Role', value: null }, { label: 'Access ends', value: null }]
  return <><FactList items={facts} />{cut ? <p className={styles.note}>Not every grant was read, so one of yours may be missing.</p> : null}</>
}

function Why({ reading, now }: { reading: Exclude<ReadState<AccessRoles>, { state: 'ok' }>; now: string }) {
  if (reading.state === 'not_served') return null
  if (reading.state === 'no_permission') return <p className={styles.note}>Needs <span className={styles.mono}>{reading.permissions.join(', ')}</span></p>
  const wait = reading.state === 'rate_limited' ? reading.retryAfter ?? 60 : 0
  const text = reading.state === 'rate_limited' ? (reading.retryAfter === null ? 'Too many requests. Wait a minute.' : `Too many requests. Wait ${reading.retryAfter} ${reading.retryAfter === 1 ? 'second' : 'seconds'}.`)
    : reading.state === 'malformed' ? 'The answer could not be read.' : 'Roles and access could not be read.'
  return <div className={styles.why}><p className={styles.note}>{text}</p><TryAgain at={now} wait={wait} automatic={wait > 0} /></div>
}

type AccountPageProps = { admin: AdminContext; theme: Theme | undefined; /** Role and end of access. */ children: ReactNode }

export default function AccountPage({ admin, theme, children }: AccountPageProps) {
  return (
    <ObjectPage header={null}>
      <PageSection title="You">
        <FactList items={[{ label: 'Name', value: <AccountName /> }, { label: 'Identifier', value: admin.userId, copy: admin.userId, mono: true }, { label: 'Theme', value: <ThemeChoice initial={theme} /> }]} />
        <div className={styles.end}><SignOut /></div>
      </PageSection>
      <PageSection title="Access">{children}</PageSection>
      <PageSection title="Permissions" note={admin.permissions.length}>
        <ul className={`${styles.permissions} ${styles.mono}`}>{[...admin.permissions].sort().map(permission => <li key={permission}>{permission}</li>)}</ul>
      </PageSection>
    </ObjectPage>
  )
}

export { AccessFacts }

export function AccessFactsLoading() {
  return <div aria-busy="true"><FactList items={[{ label: 'Role', value: <Skeleton width="medium" /> }, { label: 'Access ends', value: <Skeleton width="medium" /> }]} /></div>
}
