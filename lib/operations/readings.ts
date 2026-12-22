import { cache } from 'react'
import { parseWeeklyHealth } from '../atlas-weekly-admin'
import { readState } from '../ops/read'
import { parseHostState } from './operational-state'
import { parseRunsPage } from './runs'

// The readings of this group that the shell does not make (server only). One render asks once.

export const readHostState = cache(() => readState('operational-state.read', {}, parseHostState))
export const readAtlas = cache(() => readState('relationship-map.source-health', {}, parseWeeklyHealth))

export const readRunsPage = cache(() => readState('prefect.overview', {}, parseRunsPage))
