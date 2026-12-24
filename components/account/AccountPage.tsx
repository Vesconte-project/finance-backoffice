import type { ReactNode } from 'react'
import FactList, { type Fact } from '@/components/ui/FactList'
import MissingValue from '@/components/ui/MissingValue'
import ObjectPage from '@/components/ui/ObjectPage'
import PageSection from '@/components/ui/PageSection'
import Skeleton from '@/components/ui/Skeleton'
import Timestamp from '@/components/ui/Timestamp'
import Unread from '@/components/ui/Unread'
import WaitAndRead from '@/components/ui/WaitAndRead'
import type { AdminContext } from '@/lib/admin-auth'
import type { AccessRoles } from '@/lib/answers/access-roles'
import { accessEndingSoon, hasNoEnd } from '@/lib/ops/access'
import type { ReadState } from '@/lib/ops/read'
import type { Theme } from '@/lib/ui/theme'
import { AccountName, SignOut, ThemeChoice } from './AccountControls'
import styles from './account.module.css'

const SOON = 30 * 86_400_000

/** The grants of this person that work now, one line for each. */
function Grants({ reading, userId }: { reading: ReadState<AccessRoles>; userId: string }) {
  if (reading.state !== 'ok') {
    const missing = reading.state === 'not_served' ? <MissingValue reason="not_available" label="Not on this backend yet" /> : <MissingValue reason="not_known" />
    return <>
      <FactList items={[{ label: 'Role', value: missing }, { label: 'Access ends', value: missing }]} />
      {/* The facts above already say that it is not served. */}
      {reading.state === 'not_served' ? null : <div className={styles.why}><Unread form="line" name="Roles and access" reading={reading} /></div>}
    </>
  }
  const { grants, evaluated_at: at } = reading.data
  // The active ones come first, so a cut among the ended ones hides none of them.
  const cut = accessEndingSoon(reading.data) === null
  const own = grants.filter(grant => grant.user_id === userId && grant.state === 'active' && grant.effective)
  const facts: Fact[] = own.length ? own.flatMap(({ role_key: role, valid_until: until }, index) => {
    const end = <><Timestamp value={until} format="datetime" zone="utc" now={at} />, <Timestamp value={until} format="relative" now={at} /></>
    const which = own.length > 1 ? ` ${index + 1}` : ''
    return [{ label: `Role${which}`, value: role, mono: true }, hasNoEnd(until) ? { label: `Access ends${which}`, value: 'No end date' }
      : { label: `Access ends${which}`, value: Date.parse(until) - Date.parse(at) < SOON ? <strong>{end}</strong> : end, mono: true }]
  }) : [{ label: 'Role', value: null }, { label: 'Access ends', value: null }]
  return <><FactList items={facts} />{cut ? <p className={styles.note}>Not every grant was read, so one of yours may be missing.</p> : null}</>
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

/** The memory that it was already read again stays, whatever the next answer is. */
export function AccessFacts(props: { reading: ReadState<AccessRoles>; userId: string }) {
  return <><WaitAndRead readings={[props.reading]} /><Grants {...props} /></>
}

export function AccessFactsLoading() {
  return <div aria-busy="true"><FactList items={[{ label: 'Role', value: <Skeleton width="medium" /> }, { label: 'Access ends', value: <Skeleton width="medium" /> }]} /></div>
}
