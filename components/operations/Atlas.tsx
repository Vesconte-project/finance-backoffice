import MissingValue from '@/components/ui/MissingValue'
import StatusBadge from '@/components/ui/StatusBadge'
import type { WeeklyHealth } from '@/lib/atlas-weekly-admin'
import { atlasState } from '@/lib/ops/atlas'
import type { ReadState } from '@/lib/ops/read'
import { writtenAt } from '@/lib/operations/written'
import styles from './Facts.module.css'

/** The week of the published map. The hour it was built is not served. */
export default function AtlasWeek({ reading, now }: { reading: ReadState<WeeklyHealth>; now: string }) {
  if (reading.state !== 'ok') return <MissingValue reason="not_known" />
  const { view, week, sentence } = atlasState(reading.data, date => writtenAt(now).day(date) ?? 'a day not known')
  if (!view) return <span className={styles.muted}>{week}</span>
  return <span className={styles.stack}><StatusBadge {...view} />{sentence ? <span className={styles.muted}>{sentence}</span> : null}</span>
}
