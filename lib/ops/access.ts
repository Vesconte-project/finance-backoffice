import type { AccessRoles } from '../answers/access-roles'

// When administrative access ends. The clock is the one of the answer.

export type AccessEnd = { userId: string; role: string; until: string }

const SOON = 30 * 86_400_000

// One for each person and role: the last end of the grants that work now, the first to end
// first.
function accessEnds({ grants }: AccessRoles): AccessEnd[] {
  const last = new Map<string, AccessEnd>()
  for (const { user_id: userId, role_key: role, state, effective, valid_until: until } of grants) {
    const key = JSON.stringify([userId, role]), known = last.get(key)
    if (state === 'active' && effective && (!known || Date.parse(until) > Date.parse(known.until))) last.set(key, { userId, role, until })
  }
  return [...last.values()].sort((a, b) => Date.parse(a.until) - Date.parse(b.until))
}

// The ones that end in less than 30 days.
export function accessEndingSoon(roles: AccessRoles): AccessEnd[] {
  return accessEnds(roles).filter(({ until }) => Date.parse(until) - Date.parse(roles.evaluated_at) < SOON)
}

// For Home. `later`: it was read, and no role of this person ends soon.
export function ownAccessEnd(roles: AccessRoles, userId: string): { state: 'ends'; role: string; until: string } | { state: 'later' } | { state: 'not_known' } {
  // A list that was cut may lack a later grant of the same role.
  if (roles.grants_truncated || !accessEnds(roles).some(end => end.userId === userId)) return { state: 'not_known' }
  const first = accessEndingSoon(roles).find(end => end.userId === userId)
  return first ? { state: 'ends', role: first.role, until: first.until } : { state: 'later' }
}
