import type { ReactNode } from 'react'
import FactList from '@/components/ui/FactList'
import { TextLink } from '@/components/ui/LinkButton'
import ListFrame from '@/components/ui/ListFrame'
import { QuietFact } from '@/components/ui/MissingValue'
import PromptPanel from '@/components/ui/PromptPanel'
import SidePanel, { PanelSection } from '@/components/ui/SidePanel'
import StatusBadge from '@/components/ui/StatusBadge'
import Timestamp from '@/components/ui/Timestamp'
import VisuallyHidden from '@/components/ui/VisuallyHidden'
import { toColumnViews, toRowViews, type Column } from '@/components/ui/table-view'
import { shortUser } from '@/lib/access/audit'
import { brief, effectOf, endingNotices, ignoredRoles, ignoredText, KIND_NAMES, STATE_NAMES } from '@/lib/access/roles'
import type { AccessGrant, AccessRole, AccessRoles } from '@/lib/answers/access-roles'
import { hasNoEnd } from '@/lib/ops/access'
import type { FilterSpec } from '@/lib/ui/filters'
import RoleTable from './RoleTable'
import styles from './access.module.css'

const grantKey = ({ id }: AccessGrant) => `grant:${id}`
const roleKey = ({ key }: AccessRole) => `role:${key}`

/** The backend cuts the grants that ended first, so only the active ones can be asked for then. */
const filters = (cut: boolean): FilterSpec => ({ selects: [{ param: 'state', label: 'State', options: [{ value: '', label: 'Any' },
  ...Object.entries(STATE_NAMES).filter(([value]) => !cut || value === 'active').map(([value, label]) => ({ value, label }))] }] })

const NotVerified = ({ cause }: { cause: string }) => <><StatusBadge status="unknown" /> <span className={styles.muted} title={cause}>{cause}</span></>

type EffectProps = { grant: AccessGrant; roles: readonly AccessRole[]; /** Not every grant was read. */ cut: boolean }

function Effect({ grant, roles, cut }: EffectProps) {
  const effect = effectOf(grant, roles, cut)
  if (effect.state === 'none') return <QuietFact fact="None" />
  if (effect.state === 'not_verified') return <NotVerified cause={effect.cause} />
  return <span className={styles.muted}>{effect.note ?? 'In effect'}</span>
}

/** In a table: the sentence where it fits, and fewer words where it would be cut. */
const NotVerifiedCell = ({ cause }: { cause: string }) => <>
  <span className={styles.sentence}><NotVerified cause={cause} /></span>
  <span className={styles.brief} title={cause}><VisuallyHidden>Not verified: </VisuallyHidden><StatusBadge status="unknown" label={brief(cause)} /></span>
</>

function EffectCell(props: EffectProps) {
  const effect = effectOf(props.grant, props.roles, props.cut)
  if (effect.state === 'not_verified') return <NotVerifiedCell cause={effect.cause} />
  if (effect.state === 'in_effect' && effect.note) return <span className={styles.muted}><span className={styles.sentence}>{effect.note}</span><span className={styles.brief} title={effect.note}>{brief(effect.note)}</span></span>
  return <Effect {...props} />
}

const User = ({ id, me }: { id: string; me: string }) => <span title={id}>{shortUser(id)}{id === me ? <span className={styles.muted}> You</span> : null}</span>

const grantColumns = (now: string, me: string, roles: readonly AccessRole[], cut: boolean): Column<AccessGrant>[] => [
  { key: 'who', label: 'Who', width: 116, mono: true, rowHeader: true, phone: 'title', render: grant => <User id={grant.user_id} me={me} /> },
  { key: 'role', label: 'Role', width: 140, mono: true, phone: 'badge', render: grant => <span title={grant.role_key}>{grant.role_key}</span> },
  { key: 'state', label: 'State', width: 84, phone: 'start', phoneLabel: '', render: grant => STATE_NAMES[grant.state] },
  { key: 'effect', label: 'Effect', phone: 'start', phoneLabel: '', render: grant => <EffectCell grant={grant} roles={roles} cut={cut} /> },
  { key: 'from', label: 'From, UTC', width: 124, mono: true, hideBelow: 1200, phone: 'hidden', render: grant => <Timestamp value={grant.valid_from} format="datetime" now={now} /> },
  { key: 'until', label: 'Until, UTC', width: 176, mono: true, phone: 'end', phoneLabel: 'Until', render: grant => hasNoEnd(grant.valid_until) ? <span className={styles.words}>No end date</span>
    : <><Timestamp value={grant.valid_until} format="datetime" now={now} />{grant.state === 'active' ? <span className={styles.phone}><Timestamp value={grant.valid_until} format="relative" now={now} /></span> : null}</> },
  // Empty when there is no end: "None" would say that no time is left.
  { key: 'left', label: 'Time left', width: 84, mono: true, hideBelow: 1000, phone: 'hidden', render: grant => grant.state !== 'active' ? <QuietFact fact="None" /> : hasNoEnd(grant.valid_until) ? <></> : <Timestamp value={grant.valid_until} format="relative" now={now} /> },
]

/** ", in 26 d", only for a grant that works or could work now. */
function Left({ grant, now }: { grant: AccessGrant; now: string }) {
  return grant.state === 'active' ? <>, <Timestamp value={grant.valid_until} format="relative" now={now} /></> : null
}

const roleColumns = (now: string): Column<AccessRole>[] => [
  { key: 'role', label: 'Role', width: 160, mono: true, rowHeader: true, phone: 'title', render: role => <span title={role.key}>{role.key}</span> },
  { key: 'kind', label: 'Kind', width: 128, phone: 'badge', render: role => KIND_NAMES[role.kind] },
  { key: 'effect', label: 'Effect', phone: 'start', phoneLabel: '', render: role => role.effective ? <span className={styles.muted}>In effect</span> : <NotVerifiedCell cause={ignoredText(role)} /> },
  { key: 'permissions', label: 'Permissions', width: 124, align: 'end', mono: true, hideBelow: 640, phone: 'hidden', render: role => role.permissions.length },
  { key: 'created', label: 'Created, UTC', width: 124, mono: true, hideBelow: 840, phone: 'hidden', render: role => <Timestamp value={role.created_at} format="datetime" now={now} /> },
]

const list = { caption: 'Administrative access' }

export function AdminListLoading() {
  return <ListFrame {...list} state="loading" filters={filters(false)} columns={toColumnViews(grantColumns('', '', [], false))} rows={[]} empty={null} />
}

export function AdminListFailed({ prompt }: { prompt: ReactNode }) {
  return <ListFrame {...list} columns={toColumnViews(grantColumns('', '', [], false))} rows={[]} empty={null} failed={prompt} />
}

/** `me`: the person who is reading. The clock of the page is the one of the answer. */
export default function AdminList({ answer, me }: { answer: AccessRoles; me: string }) {
  const { evaluated_at: now, roles, grants } = answer
  const cut = answer.grants_truncated
  const columns = grantColumns(now, me, roles, cut), rolesView = roleColumns(now)
  return (
    <ListFrame
      {...list} columns={toColumnViews(columns)} filters={filters(cut)} notices={<Notices answer={answer} me={me} />}
      rows={toRowViews({ columns, rows: grants, rowKey: grantKey }, grant => ({ values: { state: grant.state } }))}
      toolbarActions={<span className={styles.muted}>Evaluated <Timestamp value={now} format="time" zone="utc" now={now} /></span>}
      // Both tables open the same panel.
      panels={Object.fromEntries([
        ...grants.map(grant => [grantKey(grant), <GrantDetail key={grant.id} grant={grant} roles={roles} cut={cut} me={me} now={now} />]),
        ...roles.map(role => [roleKey(role), <RoleDetail key={role.key} role={role} now={now} />]),
      ])}
      empty={<PromptPanel tone="warning" label="Not expected" title="No grants returned" description="You are signed in as an admin, so this is not expected." />}
      footer={<section className={styles.roles} aria-labelledby="roles">
        <h2 id="roles" className={styles.heading}>Roles</h2>
        {roles.length ? <RoleTable columns={toColumnViews(rolesView)} rows={toRowViews({ columns: rolesView, rows: roles, rowKey: roleKey })} /> : <p className={styles.notes}>No roles returned.</p>}
        <p className={styles.notes}>Grants are changed by the operator, not here. The internal plan is not read here. Its end, if it has one, is in Accounts. <TextLink href="/customers">See accounts</TextLink></p>
      </section>}
    />
  )
}

function Notices({ answer, me }: { answer: AccessRoles; me: string }) {
  const ending = endingNotices(answer, me)
  const line = (title: string, description?: string) => <PromptPanel key={title} size="line" tone="empty" title={title} description={description} />
  return <>
    {ending?.length ? line(ending.join(' ')) : null}
    {ignoredRoles(answer).map(text => line(text))}
    {!answer.grants_truncated ? null : ending ? line('Only the first 500 grants were read.', 'Older ended ones may be missing.')
      : line('Only the first 500 grants were read.', 'Active ones may be missing, so the ones that end soon are not known.')}
    {answer.roles_truncated ? line('Only the first 200 roles were read.') : null}
  </>
}

function GrantDetail({ grant, roles, cut, me, now }: EffectProps & { me: string; now: string }) {
  const { user_id: user } = grant
  const at = (value: string) => <Timestamp value={value} format="datetime" zone="utc" now={now} />
  return (
    <SidePanel title={grant.role_key} meta={`${STATE_NAMES[grant.state]}, ${user === me ? 'you' : shortUser(user)}`}>
      <PanelSection title="Grant">
        <FactList items={[
          { label: 'User', value: user, copy: user, mono: true }, { label: 'Role', value: grant.role_key, mono: true }, { label: 'State', value: STATE_NAMES[grant.state] },
          { label: 'Effect', value: <Effect grant={grant} roles={roles} cut={cut} /> }, { label: 'From', value: at(grant.valid_from) }, { label: 'Until', value: hasNoEnd(grant.valid_until) ? 'No end date' : <span>{at(grant.valid_until)}<Left grant={grant} now={now} /></span> },
          ...(grant.revoked_at ? [{ label: 'Revoked', value: at(grant.revoked_at) }] : []),
          { label: 'Grant id', value: grant.id, copy: grant.id, mono: true },
        ]} />
      </PanelSection>
      <PanelSection title="Audit log">
        <div className={styles.links}><TextLink href={`/access/audit?actor=${user}`}>See activity</TextLink><TextLink href={`/access/audit?subject=${user}`}>See changes</TextLink></div>
      </PanelSection>
    </SidePanel>
  )
}

function RoleDetail({ role, now }: { role: AccessRole; now: string }) {
  const names = (values: readonly string[]) => <div className={`${styles.permissions} ${styles.mono}`}>{[...values].sort().map(value => <span key={value}>{value}</span>)}</div>
  return (
    <SidePanel title={role.key} meta={KIND_NAMES[role.kind]}>
      <PanelSection title="Role">
        <FactList items={[
          { label: 'Kind', value: KIND_NAMES[role.kind] }, { label: 'Effect', value: role.effective ? 'In effect' : <NotVerified cause={ignoredText(role)} /> },
          { label: 'Version', value: role.version, mono: true }, { label: 'Created', value: <Timestamp value={role.created_at} format="datetime" zone="utc" now={now} /> },
        ]} />
      </PanelSection>
      {role.unknown_permissions.length ? <PanelSection title="Not known to this backend">{names(role.unknown_permissions)}</PanelSection> : null}
      <PanelSection title="Permissions" note={role.permissions.length}>{role.permissions.length ? names(role.permissions) : <QuietFact fact="None" />}</PanelSection>
    </SidePanel>
  )
}
