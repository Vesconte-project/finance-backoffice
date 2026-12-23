import MissingValue from '@/components/ui/MissingValue'
import Timestamp from '@/components/ui/Timestamp'
import type { FilterOption } from '@/lib/ui/filters'
import { numberText } from '@/lib/universe/ticker-tabs'
import { storedDay } from '@/lib/universe/tickers'

export const NOT_RECORDED = <MissingValue reason="not_recorded" />
export const stored = (value: string | null) => value ?? NOT_RECORDED
export const amount = (value: number | null) => value === null ? NOT_RECORDED : numberText(value)
export const day = (value: string | null, now: string) => <Timestamp value={value && storedDay(value)} format="day" now={now} missing="not_recorded" />
export const time = (value: string | null, now: string) => <Timestamp value={value && storedDay(value)} format="datetime" zone="utc" now={now} missing="not_recorded" />
/** A code outside the list is never the nearest one. */
export const option = (options: readonly FilterOption[], value: string) => value === 'unknown' ? null : options.find(item => item.value === value)?.label ?? null
