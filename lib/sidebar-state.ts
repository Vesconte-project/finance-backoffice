import { type SidebarHealth } from '@/components/layout/Sidebar'
import { requestBackendJson } from '@/lib/backend-client'
import { asRecord } from '@/lib/payload'

const SIDEBAR_REQUEST_TIMEOUT_MS = 2500
const DATA_HEALTH_DOMAINS = ['market', 'macro', 'release-calendar']

type SidebarState = {
  health: SidebarHealth
}

type TimedFetch = { payload: unknown; upstream: Response } | null

export async function loadSidebarState(): Promise<SidebarState> {
  const today = new Date().toISOString().slice(0, 10)
  const [system, data, production] = await Promise.allSettled([
    requestBackendJsonWithTimeout({ path: '/me' }),
    requestBackendJsonWithTimeout({ path: '/analyst/data-ops/health',
      searchParams: new URLSearchParams({ domains: DATA_HEALTH_DOMAINS.join(','), end_date: today }) }),
    requestBackendJsonWithTimeout({ path: '/analyst/registry/active-pointers',
      searchParams: new URLSearchParams({ environment: 'production' }) }),
  ])
  return { health: {
    data: dotForDataHealth(settledPayload(data)),
    production: production.status === 'fulfilled' && production.value?.upstream.ok ? 'green' : 'gray',
    system: system.status === 'fulfilled' && system.value?.upstream.ok ? 'green' : 'gray',
  } }
}

export function grayHealth(): SidebarHealth {
  return {
    data: 'gray',
    production: 'gray',
    system: 'gray',
  }
}

async function requestBackendJsonWithTimeout(options: Parameters<typeof requestBackendJson>[0]): Promise<TimedFetch> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      requestBackendJson(options),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), SIDEBAR_REQUEST_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function settledPayload(result: PromiseSettledResult<TimedFetch>): unknown {
  return result.status === 'fulfilled' && result.value?.upstream.ok ? result.value.payload : null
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
