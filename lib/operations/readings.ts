import { cache } from 'react'
import { parseWeeklyHealth } from '../atlas-weekly-admin'
import { readState } from '../ops/read'
import { parseBackendContract } from '../backend-contract'
import { parseHostState, parseSystemState } from './operational-state'
import { parseRunsPage } from './runs'
import { parseConfiguration, parseWorkPools } from './system'

// The readings of this group that the shell does not make (server only). One render asks once.

export const readHostState = cache(() => readState('operational-state.read', {}, parseHostState))
export const readAtlas = cache(() => readState('relationship-map.source-health', {}, parseWeeklyHealth))

export const readRunsPage = cache(() => readState('prefect.overview', {}, parseRunsPage))

// The page of the system. It reads more of the same answers than the other pages do.
export const readSystemState = cache(() => readState('operational-state.read', {}, parseSystemState))
export const readWorkPools = cache(() => readState('prefect.overview', {}, parseWorkPools))
export const readContract = cache(() => readState('contracts.read', {}, parseBackendContract))
export const readConfiguration = cache(() => readState('ops.configuration', {}, parseConfiguration))
