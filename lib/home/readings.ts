import { cache } from 'react'
import { parseAccessRoles } from '../answers/access-roles'
import { parseCoverage } from '../answers/data-control-coverage'
import { parseTickerRequests } from '../answers/tickers-requests'
import { parseQuality } from '../data/quality'
import { SUSPENDED_QUERY } from '../ops/counters'
import { readState } from '../ops/read'

// What only Home reads in this group (server only).

export const readCoverage = cache(() => readState('data-control.coverage', { query: { limit: 1000 } }, parseCoverage))
export const readSuspended = cache(() => readState('tickers.requests', { query: SUSPENDED_QUERY }, parseTickerRequests))
export const readAccessRoles = cache(() => readState('access.roles', {}, parseAccessRoles))
export const readQuality = cache(() => readState('data-control.quality', {}, parseQuality))
