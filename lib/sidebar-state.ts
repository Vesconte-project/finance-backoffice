import { type SidebarHealth } from '@/components/layout/Sidebar'
import type { OperationInput, ReadOperationId } from '@/lib/admin-api/operations'
import { readOperation } from '@/lib/admin-api/server'
import type { AdminContext } from '@/lib/admin-auth'
import { asRecord } from '@/lib/payload'

const SIDEBAR_REQUEST_TIMEOUT_MS = 2500
const DATA_HEALTH_DOMAINS = ['market', 'macro', 'release-calendar']

type SidebarState = {
  health: SidebarHealth
}

// The caller already holds the admission, which is the proof that the system answers.
export async function loadSidebarState(admin: AdminContext): Promise<SidebarState> {
  const today = new Date().toISOString().slice(0, 10)
  const [data, production] = await Promise.all([
    readInTime(admin, 'data-ops.health', { query: { domains: DATA_HEALTH_DOMAINS.join(','), end_date: today } }),
    readInTime(admin, 'models.active-pointers', {}),
  ])
  return { health: {
    data: dotForDataHealth(data),
    production: Array.isArray(asRecord(production)?.active_pointers) ? 'green' : 'gray',
    system: 'green',
  } }
}

export function grayHealth(): SidebarHealth {
  return {
    data: 'gray',
    production: 'gray',
    system: 'gray',
  }
}

// Null when the reading failed or took too long: the dot then stays gray.
async function readInTime<Id extends ReadOperationId>(admin: AdminContext, id: Id, input: OperationInput<Id>): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      readOperation(id, input, admin),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), SIDEBAR_REQUEST_TIMEOUT_MS)
      }),
    ])
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

// Green needs proof: every requested domain present on every day, no missing day
// and at least one day with rows in each domain. `n/a` is a day without expected
// data. Anything the contract does not define is unknown, which is gray.
export function dotForDataHealth(payload: unknown, domains: string[] = DATA_HEALTH_DOMAINS): SidebarHealth['data'] {
  const rows = asRecord(payload)?.rows
  if (!Array.isArray(rows) || rows.length === 0) return 'gray'
  const covered = new Set<string>()
  let missing = false
  let unknown = false
  for (const row of rows) {
    const cells = asRecord(asRecord(row)?.domains)
    for (const domain of domains) {
      const status = asRecord(cells?.[domain])?.status
      if (status === 'missing') missing = true
      else if (status === 'ok') covered.add(domain)
      else if (status !== 'n/a') unknown = true
    }
  }
  if (missing) return 'red'
  return !unknown && domains.every(domain => covered.has(domain)) ? 'green' : 'gray'
}
