import type { AccessGrant, AccessRole, AccessRoles } from '../answers/access-roles'
import { accessEndingSoon } from '../ops/access'
import { formatTimestamp } from '../ui/format'
import { shortUser } from './audit'

// What the grants and roles mean. A grant that is active and does nothing is not verified,
// with its cause; nothing here says that access is good.

export const STATE_NAMES = { active: 'Active', scheduled: 'Scheduled', expired: 'Expired', revoked: 'Revoked' } as const
export const KIND_NAMES = { administrator: 'Administrator', research_reader: 'Research reader' } as const
const IGNORED = {
  policy_version_mismatch: 'Written for another policy version', digest_mismatch: 'Its contents do not match its signature',
  unknown_permission: 'Has a permission this backend does not know', malformed: 'Its permissions could not be read',
} as const
/** The same words for a table without room for a sentence. The panel has the sentence. */
const BRIEF = new Map([
  ['The user is suspended', 'User suspended'], ['The user is deleted', 'User deleted'], ['Adds nothing to an administrator', 'Adds nothing to an admin'],
  [IGNORED.policy_version_mismatch, 'Other policy version'], [IGNORED.digest_mismatch, 'Signature does not match'], [IGNORED.unknown_permission, 'Unknown permission'], [IGNORED.malformed, 'Permissions not readable'],
  ['Does not open the backoffice on its own', 'Not enough for the backoffice'], ['Not known if it opens the backoffice', 'In effect, role not read'],
])
export const brief = (words: string): string => BRIEF.get(words) ?? words
export const ignoredText = ({ ignored_reason: reason }: AccessRole): string => reason ? IGNORED[reason] : 'Cause not known'

/**
 * Null: not known. Without the role only one thing can be said: a person whose grants were all
 * read and who does not administer has no role that opens the backoffice.
 */
function opensBackoffice(role: AccessRole | undefined, { administers }: AccessGrant, cut: boolean): boolean | null {
  if (!role) return administers === false && !cut ? false : null
  if (role.kind === 'research_reader') return false
  return role.missing_backoffice_access === undefined ? role.permissions.includes('backoffice.access') : !role.missing_backoffice_access
}

export type Effect = { state: 'in_effect'; note: string | null } | { state: 'not_verified'; cause: string } | { state: 'none' }

/** `cut`: not every grant was read. */
export function effectOf(grant: AccessGrant, roles: readonly AccessRole[], cut: boolean): Effect {
  if (grant.state !== 'active') return { state: 'none' }
  const role = roles.find(({ key }) => key === grant.role_key)
  if (grant.effective) {
    const opens = opensBackoffice(role, grant, cut)
    return { state: 'in_effect', note: opens ? null : opens === false ? 'Does not open the backoffice on its own' : 'Not known if it opens the backoffice' }
  }
  const cause = grant.user_status !== 'active' ? `The user is ${grant.user_status}`
    : role?.effective === false ? ignoredText(role)
    : role?.kind === 'research_reader' ? 'Adds nothing to an administrator' : 'Cause not known'
  return { state: 'not_verified', cause }
}

/** Active grants of a role that the backend ignores, one sentence for each role. */
export function ignoredRoles({ roles, grants }: AccessRoles): string[] {
  return roles.filter(role => !role.effective).flatMap(({ key }) => {
    const count = grants.filter(({ role_key: role, state }) => role === key && state === 'active').length
    return count === 0 ? [] : [`${key} is ignored by the backend. Its ${count === 1 ? '1 active grant has' : `${count} active grants have`} no effect.`]
  })
}

/** Null when an active grant may be missing, so the ends are not known. */
export function endingNotices(answer: AccessRoles, me: string): string[] | null {
  const ending = accessEndingSoon(answer)
  if (!ending || ending.length > 3) return ending && [`${ending.length} grants end in under 30 days.`]
  const now = answer.evaluated_at
  const said = (value: string, format: 'day' | 'relative') => { const time = formatTimestamp(value, { format, now }); return time.state === 'ok' ? time.text : 'not readable' }
  // The number stays with its unit.
  return ending.map(({ userId, role, until }) => `${userId === me ? `Your access as ${role}` : `${role} for ${shortUser(userId)}`} ends ${said(until, 'day')}, ${said(until, 'relative').replaceAll(' ', '\u00a0')}.`)
}
