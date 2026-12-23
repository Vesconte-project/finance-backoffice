import type { ReactNode } from 'react'
import type { MarkName } from '@/lib/ui/status'
import Icon, { type IconName } from './Icon'
import StatusMark from './StatusMark'
import styles from './PromptPanel.module.css'

export type PromptTone = 'empty' | 'warning' | 'error'

type CommonProps = {
  /** `empty`: read, and nothing there. `warning`: something is in the way. `error`: it could not be read. */
  tone: PromptTone
  /** 2 to 6 words. */
  title: string
  /** One sentence, up to 14 words. */
  description?: ReactNode
  /** A Button or a LinkButton. */
  action?: ReactNode
  /** Announces the panel when it replaces content already on screen. */
  announce?: boolean
}

type PromptPanelProps = CommonProps & (
  | {
    /** `short`: read, and nothing to do. */
    size?: 'band' | 'short'
    /** 1 or 2 words over the title. */
    label: string
    secondary?: ReactNode
    /** `lock` only for a missing permission, `wait` only for a real wait. */
    icon?: IconName
    /** A permission or a path, in Mono. */
    detail?: string
    headingLevel?: 1 | 2 | 3
  }
  | {
    /** 44 px, above content that is still useful. In the `notices` of a page it has no frame. */
    size: 'line'
    /** Red only for a confirmed failure. A plain notice, of tone `empty`, has none unless given. */
    mark?: MarkName
  }
)

const ICONS: Record<PromptTone, IconName> = { empty: 'inbox', warning: 'minus', error: 'warning' }
const MARKS: Record<PromptTone, MarkName | null> = { empty: null, warning: 'unknown', error: 'unknown' }
const BAD_MARKS: readonly MarkName[] = ['failed', 'stuck', 'missed', 'false_success', 'stale', 'missing']

const CENTRE = { x: 480, y: 36 }
const NEAR = [[406, 20], [424, 54], [554, 18], [566, 54], [334, 40], [636, 36]] as const
// [x, y, index of the near node it hangs from]
const FAR = [[356, 16, 0], [270, 30, 4], [710, 22, 5], [680, 56, 3], [216, 50, 4], [760, 46, 5]] as const

/** The site's constellation: whole when read, one link cut for a warning, every other one for an error. */
function Constellation({ tone }: { tone: PromptTone }) {
  const broken = (index: number) => (tone === 'error' ? index % 2 === 1 : tone === 'warning' && index === 1)
  return (
    <svg className={styles.stars} viewBox="0 0 960 72" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      {tone === 'empty' ? null : NEAR.map(([x, y], index) => {
        const length = Math.hypot(x - CENTRE.x, y - CENTRE.y)
        // Links start on the edge of the icon's circle.
        const startX = CENTRE.x + ((x - CENTRE.x) / length) * 22
        const startY = CENTRE.y + ((y - CENTRE.y) / length) * 22
        const reach = broken(index) ? 0.5 : 1
        return <line key={index} className={styles.link} data-broken={broken(index) || undefined} x1={round(startX)} y1={round(startY)} x2={round(startX + (x - startX) * reach)} y2={round(startY + (y - startY) * reach)} />
      })}
      {tone === 'empty' ? null : FAR.map(([x, y, from], index) => (tone === 'error' && index % 2 === 1 ? null
        : <line key={index} className={styles.link} x1={NEAR[from][0]} y1={NEAR[from][1]} x2={x} y2={y} />))}
      {[...NEAR, ...FAR].map(([x, y]) => <circle key={`${x} ${y}`} className={styles.node} cx={x} cy={y} r="2.3" />)}
    </svg>
  )
}

// Server and browser must print the same digits.
const round = (value: number) => Number(value.toFixed(2))

/** The only pattern for a state without content, and for a notice above content. */
export default function PromptPanel(props: PromptPanelProps) {
  const { tone, title, description, action, announce = false } = props
  const role = announce ? 'status' : undefined
  if (props.size === 'line') {
    const mark = props.mark ?? MARKS[tone]
    return (
      <div className={styles.line} role={role} data-prompt={tone} data-bad={(mark && BAD_MARKS.includes(mark)) || undefined}>
        {mark ? <StatusMark mark={mark} /> : null}
        <p className={styles.lineText}><strong className={styles.lineTitle}>{title}</strong>{description ? <> {description}</> : null}</p>
        {action ? <div className={styles.lineAction}>{action}</div> : null}
      </div>
    )
  }
  const { size, label, secondary, icon = ICONS[tone], detail, headingLevel = 2 } = props
  const Heading = `h${headingLevel}` as const
  return (
    <section className={styles.panel} role={role} data-prompt={tone} data-short={size === 'short' || undefined}>
      <div className={styles.band}>
        <Constellation tone={tone} />
        <span className={styles.glyph}><Icon name={icon} /></span>
      </div>
      <div className={styles.body}>
        <p className={styles.label}>{label}</p>
        <Heading className={styles.title}>{title}</Heading>
        {description ? <p className={styles.description}>{description}</p> : null}
        {detail ? <p className={styles.detail}>{detail}</p> : null}
        {action || secondary ? <div className={styles.actions}>{action}{secondary}</div> : null}
      </div>
    </section>
  )
}
