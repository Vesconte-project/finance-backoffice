'use client'

import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatTimestamp, type Clock } from '@/lib/ui/format'
import { brokenLine, indexAt, lonePoints, percent, sessionState, valueScale, type Session } from '@/lib/ui/scale'
import MissingValue from './MissingValue'
import SessionStrip, { SessionKey } from './SessionStrip'
import VisuallyHidden from './VisuallyHidden'
import styles from './PriceLine.module.css'

export type PriceDay = Session & { /** Null when there is no close to read. */ close: number | null }

type PriceLineProps = {
  /** What is drawn, as in "Close, EUR". */
  label: string
  /** Every expected session, oldest first, with or without a close. */
  days: readonly PriceDay[]
  now: Clock
  /** Digits after the point in a value. */
  decimals?: number
}

const WIDTH = 600
const HEIGHT = 132
const TOP = 12
const BOTTOM = 128

const hasClose = (day: PriceDay) => typeof day.close === 'number' && Number.isFinite(day.close)

/** Closes with a strip of sessions under them. The line stops at a session without a close. */
export default function PriceLine({ label, days, now, decimals = 2 }: PriceLineProps) {
  const [active, setActive] = useState<number | null>(null)
  const [spoken, setSpoken] = useState('')
  const scale = valueScale(days.map(day => (hasClose(day) ? day.close : null)))

  const dayText = (day: PriceDay) => {
    const text = formatTimestamp(day.date, { format: 'day', now })
    return text.state === 'ok' ? text.text : 'Date not known'
  }
  const describe = (day: PriceDay) => {
    if (hasClose(day)) return `${dayText(day)}  ${(day.close as number).toFixed(decimals)}`
    const state = sessionState(day.state)
    return `${dayText(day)}, ${state === 'missing' ? 'close missing' : state === 'unknown' ? 'not verified' : 'close not known'}`
  }

  const key = days.length > 0 ? <SessionKey sessions={days} className={styles.key} /> : null
  if (!scale) {
    return (
      <div>
        <div className={styles.nothing}><MissingValue reason="not_known" label="No close to show" /></div>
        <SessionStrip sessions={days} now={now} />
        {key}
      </div>
    )
  }

  const y = (value: number) => BOTTOM - ((value - scale.low) / (scale.high - scale.low)) * (BOTTOM - TOP)
  const x = (index: number) => ((index + 0.5) / days.length) * WIDTH
  const points = days.map((item, index) => (hasClose(item) ? { x: x(index), y: y(item.close as number) } : null))
  const alone = lonePoints(points)
  const withClose = days.filter(hasClose)
  const gaps = days.length - withClose.length
  const day = active === null ? undefined : days[active]
  const position = active === null ? 0 : (active + 0.5) / days.length

  function read(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    setActive(indexAt(event.clientX - box.left, box.width, days.length))
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const last = days.length - 1
    const from = active ?? last
    const next = event.key === 'ArrowRight' ? Math.min(last, from + 1)
      : event.key === 'ArrowLeft' ? Math.max(0, from - 1)
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last : null
    if (next === null) return
    event.preventDefault()
    setActive(next)
    setSpoken(describe(days[next]))
  }

  return (
    <div className={styles.chart}>
      <div className={styles.main}>
        <div
          className={styles.plot}
          role="img"
          tabIndex={0}
          aria-label={`${label}, ${days.length} sessions to ${dayText(days[days.length - 1])}, from ${Math.min(...withClose.map(item => item.close as number)).toFixed(decimals)} to ${Math.max(...withClose.map(item => item.close as number)).toFixed(decimals)}. ${gaps === 0 ? 'Every session has a close.' : `${gaps} without a close.`} Arrow keys read each session.`}
          onPointerDown={read}
          onPointerMove={read}
          onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null) }}
          // A tap already chose its session before the focus arrives.
          onFocus={() => setActive(current => current ?? days.length - 1)}
          onBlur={() => { setActive(null); setSpoken('') }}
          onKeyDown={handleKeyDown}
        >
          <svg className={styles.drawing} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
            {scale.ticks.map(tick => <path key={tick} className={styles.rule} d={`M0 ${Number(y(tick).toFixed(2))}H${WIDTH}`} />)}
            {/* As wide as the line, a close between two gaps would not be seen. */}
            {alone ? <path className={styles.line} data-alone="" d={alone} /> : null}
            <path className={styles.line} d={brokenLine(points)} />
          </svg>
          {day ? (
            <>
              <i className={styles.cursor} style={{ left: percent(position) }} />
              <span className={styles.tip} style={{ left: percent(Math.min(0.88, Math.max(0.12, position))) }} aria-hidden="true">{describe(day)}</span>
            </>
          ) : null}
        </div>
        <div className={styles.strip}><SessionStrip sessions={days} now={now} /></div>
      </div>
      <div className={styles.values} aria-hidden="true">
        {scale.ticks.map(tick => <span key={tick} style={{ top: Number(y(tick).toFixed(2)) }}>{tick.toFixed(scale.decimals)}</span>)}
      </div>
      <VisuallyHidden live>{spoken}</VisuallyHidden>
      {key}
    </div>
  )
}
