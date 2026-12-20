export type DataOpsDomain = 'market' | 'fundamentals' | 'earnings' | 'macro' | 'release-calendar'
export type RebuildMode = 'rebuild_missing_only' | 'rebuild_from_start_date' | 'wipe_rebuild'

const REBUILD_MODES: RebuildMode[] = ['rebuild_missing_only', 'rebuild_from_start_date', 'wipe_rebuild']

// The backend refuses wipe_rebuild for publication-dated domains (ENG-1246), so the
// page does not offer it there (ENG-1249).
const NO_WIPE_DOMAINS: ReadonlySet<DataOpsDomain> = new Set(['macro', 'release-calendar'])

export function rebuildModesFor(domain: DataOpsDomain): RebuildMode[] {
  return NO_WIPE_DOMAINS.has(domain) ? REBUILD_MODES.filter(mode => mode !== 'wipe_rebuild') : REBUILD_MODES
}

export function rebuildModeFor(domain: DataOpsDomain, mode: RebuildMode): RebuildMode {
  return rebuildModesFor(domain).includes(mode) ? mode : 'rebuild_missing_only'
}
