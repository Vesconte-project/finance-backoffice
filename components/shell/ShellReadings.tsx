import { shellReadings } from '@/lib/ops/shell-readings'
import { LayoutData } from './ShellContext'

/** Reads the counters on the server and hands them to the shell. `now`: the clock of the layout. */
export default async function ShellReadings({ permissions, now }: { permissions: readonly string[]; now: string }) {
  return <LayoutData readings={{ ...await shellReadings(permissions, new Date(now)), at: now }} />
}
