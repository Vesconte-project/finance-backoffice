import { backendBaseUrlConfigured, readOperation } from '@/lib/admin-api/server'
import { AdminApiError } from '@/lib/admin-api/upstream'
import { requireAdminUser } from '@/lib/admin-auth'

export type HealthState = 'reachable' | 'unreachable' | 'missing' | 'configured'

export type RouteProbe = {
  label: string
  method: 'GET'
  path: string
  status: HealthState
  httpStatus?: number
  message: string
}

export type BackofficeHealthSnapshot = {
  checkedAt: string
  adminActor: string
  backendApi: {
    status: HealthState
    configured: boolean
    baseUrlConfigured: boolean
    message: string
  }
  registryApi: {
    status: HealthState
    configured: boolean
    message: string
  }
  routeChecks: RouteProbe[]
}

export async function loadBackofficeHealth(adminActor: string): Promise<BackofficeHealthSnapshot> {
  const checkedAt = new Date().toISOString()
  const backendConfigured = backendBaseUrlConfigured()

  const routeChecks = await Promise.all([
    probe('Backend administrative identity', '/me', requireAdminUser),
    probe('Data quality health', '/analyst/data-ops/health',
      () => readOperation('data-ops.health', { query: { domains: 'market', end_date: checkedAt.slice(0, 10) } })),
    probe('Registry proxy', '/analyst/registry/active-pointers', () => readOperation('models.active-pointers', {})),
  ])

  const backendHealthProbe = routeChecks[0]
  const registryProbe = routeChecks[2]

  return {
    checkedAt,
    adminActor,
    backendApi: {
      status: backendConfigured ? backendHealthProbe.status : 'missing',
      configured: backendConfigured,
      baseUrlConfigured: backendConfigured,
      message: backendConfigured
        ? backendHealthProbe.message
        : 'BACKEND_BASE_URL is not configured.',
    },
    registryApi: {
      status: registryProbe.status,
      configured: registryProbe.status === 'reachable',
      message: registryProbe.message,
    },
    routeChecks,
  }
}

async function probe(label: string, path: string, read: () => Promise<unknown>): Promise<RouteProbe> {
  const route = { label, method: 'GET', path } as const
  if (!backendBaseUrlConfigured()) return { ...route, status: 'missing', message: 'Backend base URL is missing.' }
  try {
    const payload = await read()
    if (!payload || typeof payload !== 'object') return { ...route, status: 'unreachable', message: 'The answer does not have the expected format.' }
    return { ...route, status: 'reachable', httpStatus: 200, message: 'Reachable.' }
  } catch (error) {
    return { ...route, status: 'unreachable', message: error instanceof AdminApiError ? error.message : 'Route probe failed.' }
  }
}
