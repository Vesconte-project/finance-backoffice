import { flag, identifier, instant, list, nullable, oneOf, optional, row, text, type Reader } from './shape'

// GET /v1/admin/access/roles. The lists of words are closed: who can do what is not a
// place to guess, so a new word makes the answer malformed.

export type AccessRole = {
  key: string; version: string; created_at: string
  kind: 'administrator' | 'research_reader'
  permissions: string[]; unknown_permissions: string[]
  effective: boolean
  ignored_reason: 'policy_version_mismatch' | 'digest_mismatch' | 'unknown_permission' | 'malformed' | null
  // Undefined on a backend that does not send it yet (C2), here and below.
  missing_backoffice_access?: boolean
}
export type AccessGrant = {
  id: string; user_id: string; user_status: 'active' | 'suspended' | 'deleted'; role_key: string
  state: 'scheduled' | 'active' | 'expired' | 'revoked'; effective: boolean
  valid_from: string; valid_until: string; revoked_at: string | null
  administers?: boolean
}
export type AccessRoles = { evaluated_at: string; policy_version: string; roles: AccessRole[]; grants: AccessGrant[]; roles_truncated: boolean; grants_truncated: boolean }

export function parseAccessRoles(payload: unknown): AccessRoles {
  const answer = row(payload)
  return { evaluated_at: instant(answer.evaluated_at), policy_version: text(answer.policy_version), roles: list(readRole)(answer.roles), grants: list(readGrant)(answer.grants),
    roles_truncated: flag(answer.roles_truncated), grants_truncated: flag(answer.grants_truncated) }
}

const readRole: Reader<AccessRole> = value => {
  const role = row(value)
  return { key: text(role.key), version: text(role.version), created_at: instant(role.created_at), kind: oneOf('administrator', 'research_reader')(role.kind),
    permissions: list(text)(role.permissions), unknown_permissions: list(text)(role.unknown_permissions), effective: flag(role.effective),
    ignored_reason: nullable(oneOf('policy_version_mismatch', 'digest_mismatch', 'unknown_permission', 'malformed'))(role.ignored_reason),
    missing_backoffice_access: optional(flag)(role.missing_backoffice_access) }
}

const readGrant: Reader<AccessGrant> = value => {
  const grant = row(value)
  return { id: identifier(grant.id), user_id: identifier(grant.user_id), user_status: oneOf('active', 'suspended', 'deleted')(grant.user_status), role_key: text(grant.role_key),
    state: oneOf('scheduled', 'active', 'expired', 'revoked')(grant.state), effective: flag(grant.effective),
    valid_from: instant(grant.valid_from), valid_until: instant(grant.valid_until), revoked_at: nullable(instant)(grant.revoked_at), administers: optional(flag)(grant.administers) }
}
