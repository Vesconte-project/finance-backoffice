import type { AccessRoles } from '../answers/access-roles'

// When administrative access ends. The clock is the one of the answer.

export type AccessEnd = { userId: string; role: string; until: string }

const SOON = 30 * 86_400_000

// Null, or the year 9999. The backend never sends a role without an end, so the operator
// writes 9999-12-31 for access that ends only when it is revoked.
export function hasNoEnd(value: string | null): boolean {
  return value === null || new Date(value).getUTCFullYear() === 9999
}

// One for each person and role: the last end of the grants that work now, the first to end
// first. Null when the list was cut among the grants that are active, which the backend sends
// first: a later grant of the same role may be missing.
function accessEnds({ grants, grants_truncated: cut }: AccessRoles): AccessEnd[] | null {
  if (cut && (grants.at(-1)?.state ?? 'active') === 'active') return null
  const last = new Map<string, AccessEnd>()
  for (const { user_id: userId, role_key: role, state, effective, valid_until: until } of grants) {
    const key = JSON.stringify([userId, role]), known = last.get(key)
    if (state === 'active' && effective && (!known || Date.parse(until) > Date.parse(known.until))) last.set(key, { userId, role, until })
  }
  return [...last.values()].sort((a, b) => Date.parse(a.until) - Date.parse(b.until))
}

const endsSoon = ({ evaluated_at }: AccessRoles) => ({ until }: AccessEnd) => Date.parse(until) - Date.parse(evaluated_at) < SOON

// The ones that end in less than 30 days. Null: not known.
export function accessEndingSoon(roles: AccessRoles): AccessEnd[] | null {
  return accessEnds(roles)?.filter(endsSoon(roles)) ?? null
}

// For Home. `later`: it was read, and no role of this person ends soon.
export function ownAccessEnd(roles: AccessRoles, userId: string): { state: 'ends'; role: string; until: string } | { state: 'later' } | { state: 'not_known' } {
  const own = accessEnds(roles)?.filter(end => end.userId === userId)
  if (!own?.length) return { state: 'not_known' }
  const first = own.find(endsSoon(roles))
  return first ? { state: 'ends', role: first.role, until: first.until } : { state: 'later' }
}
