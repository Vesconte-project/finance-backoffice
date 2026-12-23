import Link from 'next/link'
import { BrandSymbol } from '@/components/brand/Brand'
import { IconButton } from '@/components/ui/Button'
import Icon from '@/components/ui/Icon'
import Kbd from '@/components/ui/Kbd'
import MissingValue from '@/components/ui/MissingValue'
import { formatTimestamp } from '@/lib/ui/format'
import { ACCOUNT_ROUTE, OLD_PAGES, type Location } from './navigation'
import styles from './TopBar.module.css'

type TopBarProps = {
  pathname: string
  location: Location
  /** Already moving: see useClock. */
  now: string
  /** As the server knows it. Null shows as not known. */
  environment: string | null
  searchLabel: string
  onToggleSidebar: () => void
  onSearch: () => void
  onToggleTheme: () => void
}

export default function TopBar({
  pathname, location, now, environment, searchLabel, onToggleSidebar, onSearch, onToggleTheme,
}: TopBarProps) {
  return (
    <header className={styles.bar}>
      <span className={styles.symbol}><BrandSymbol decorative /></span>
      <IconButton icon="sidebar" label="Toggle sidebar" aria-keyshortcuts="[" className={styles.toggle} onClick={onToggleSidebar} />
      <Breadcrumb pathname={pathname} location={location} />
      <button type="button" className={styles.search} aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}>
        <Icon name="search" /><span className={styles.searchLabel}>{searchLabel}</span><Kbd>Ctrl K</Kbd>
      </button>
      <Hours now={now} />
      <span className={styles.environment}>
        {environment?.trim() ? environment : <>
          <span className={styles.long}><MissingValue reason="not_known" label="Environment not known" /></span>
          <span className={styles.short} aria-hidden="true"><MissingValue reason="not_known" label="Env. not known" /></span>
        </>}
      </span>
      <IconButton icon="theme" label="Switch theme" className={styles.theme} onClick={onToggleTheme} />
    </header>
  )
}

/**
 * On a list the last step is the h1 of the page, because nothing else names it. Home and
 * the pages of an object have a better one of their own.
 */
function Breadcrumb({ pathname, location: { group, entry, object } }: Pick<TopBarProps, 'pathname' | 'location'>) {
  const steps = [
    ...(group && !group.direct ? [<span key="group">{group.label}</span>] : []),
    ...(entry && object !== null ? [<Link key="list" href={entry.href}>{entry.label}</Link>] : []),
  ]
  const isAccount = pathname === ACCOUNT_ROUTE
  const last = object ?? entry?.label ?? (isAccount ? 'Account' : OLD_PAGES[pathname] ?? 'Backoffice')
  const Last = isAccount || (entry && object === null && entry.href !== '/') ? 'h1' : 'span'
  return (
    <nav className={styles.breadcrumb} data-object={object === null ? undefined : ''} aria-label="Breadcrumb">
      {steps.map(step => <span key={step.key} className={styles.step}>{step}<span className={styles.slash} aria-hidden="true">/</span></span>)}
      <Last className={styles.last} aria-current="page">{last}</Last>
    </nav>
  )
}

function Hours({ now }: { now: string }) {
  const utc = formatTimestamp(now, { format: 'datetime', now, zone: 'utc' })
  const both = formatTimestamp(now, { format: 'datetime', now, zone: 'both' })
  if (utc.state !== 'ok' || both.state !== 'ok') return <span className={styles.hours}><MissingValue reason="not_known" label="Time not known" /></span>
  return (
    <time className={styles.hours} dateTime={utc.dateTime}>
      {utc.text} <span className={styles.lisbon}>{both.text.slice(utc.text.length + 1)}</span>
    </time>
  )
}
