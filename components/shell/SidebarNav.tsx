import Link, { useLinkStatus } from 'next/link'
import Icon from '@/components/ui/Icon'
import StatusMark from '@/components/ui/StatusMark'
import VisuallyHidden from '@/components/ui/VisuallyHidden'
import {
  groupProblems, readCount, type Location, type NavigationCount, type NavigationCounts, type NavigationEntry, type NavigationGroup,
} from './navigation'
import styles from './SidebarNav.module.css'

type NavigationProps = {
  groups: readonly NavigationGroup[]
  counts: NavigationCounts
  location: Location
  /** Where the search is taking the person, until that page arrives. */
  going?: Location | null
}

const problemWord = (entry: Pick<NavigationEntry, 'problem'>, count: number) =>
  entry.problem === 'failed' ? 'failed' : count === 1 ? 'problem' : 'problems'

/** Waiting work, then what was not verified, then confirmed problems. Zero shows nothing. */
function Counts({ entry, count: given }: { entry: NavigationEntry; count: NavigationCount | undefined }) {
  const count = readCount(given)
  if (count === null) return <VisuallyHidden>, count not read</VisuallyHidden>
  if (!count?.waiting && !count?.unverified && !count?.problems) return null
  return (
    <span className={styles.counts}>
      {count.waiting ? <span className={styles.count}><VisuallyHidden>, </VisuallyHidden>{count.waiting}{count.waitingIsMinimum ? '+' : null}<VisuallyHidden> waiting</VisuallyHidden></span> : null}
      {count.unverified ? (
        <span className={styles.count}><StatusMark mark="unknown" size={12} /><VisuallyHidden>, </VisuallyHidden>{count.unverified}<VisuallyHidden> not verified</VisuallyHidden></span>
      ) : null}
      {count.problems ? (
        <span className={styles.count}><StatusMark mark="failed" size={12} /><VisuallyHidden>, </VisuallyHidden>{count.problems}{count.problemsIsMinimum ? '+' : null}<VisuallyHidden> {problemWord(entry, count.problems)}{entry.period ? ` ${entry.period}` : null}</VisuallyHidden></span>
      ) : null}
    </span>
  )
}

/** The number on an icon: only confirmed problems fit there. */
function Badge({ group, counts }: { group: NavigationGroup; counts: NavigationCounts }) {
  const { problems, isMinimum, complete } = groupProblems(group, counts)
  // Three characters at most, or it covers the icon. The hidden text keeps the whole number.
  const shown = problems > 99 ? '99+' : `${problems}${isMinimum ? '+' : ''}`
  return (
    <>
      {problems > 0 ? <span className={styles.badge} data-wide={shown.length > 2 || undefined}><span aria-hidden="true">{shown}</span><VisuallyHidden>, {problems}{isMinimum ? '+' : null} {problemWord({}, problems)}</VisuallyHidden></span> : null}
      {complete ? null : <VisuallyHidden>, count not read</VisuallyHidden>}
    </>
  )
}

/** Inside a link that was followed, until its page arrives: the styles mark that link. `going`: the search leads there. */
export function Pending({ going = false }: { going?: boolean }) {
  return useLinkStatus().pending || going ? <span hidden data-pending="" /> : null
}

/** Both forms are in the page and CSS shows one, because the server does not know the width. */
export default function SidebarNav({ groups, counts, location, going }: NavigationProps) {
  return (
    <nav className={styles.nav} aria-label="Main">
      <div className={styles.full} data-form="full">
        {groups.map(group => (
          <section key={group.label} className={styles.group}>
            {group.direct ? (
              <Link href={group.entries[0].href} className={styles.direct} aria-current={current(group.entries[0], location)}>
                <Icon name={group.icon} />{group.label}<Counts entry={group.entries[0]} count={counts[group.entries[0].href]} /><Pending going={going?.entry?.href === group.entries[0].href} />
              </Link>
            ) : (
              <>
                <h2 className={styles.title}><Icon name={group.icon} />{group.label}</h2>
                <ul className={styles.list}>
                  {group.entries.map(entry => (
                    <li key={entry.href}>
                      <Link href={entry.href} className={styles.link} aria-current={current(entry, location)}>
                        <span>{entry.label}</span><Counts entry={entry} count={counts[entry.href]} /><Pending going={going?.entry?.href === entry.href} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ))}
      </div>
      <ul className={styles.rail} data-form="rail">
        {groups.map(group => (
          <li key={group.label}>
            <Link href={group.entries[0].href} className={styles.icon} title={group.label} aria-current={currentGroup(group, location)}>
              <Icon name={group.icon} /><VisuallyHidden>{group.label}</VisuallyHidden><Badge group={group} counts={counts} /><Pending going={going?.group?.label === group.label} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** The bottom bar of a phone. */
export function TabBar({ groups, counts, location, going, drawerOpen, drawerId, onMore }:
  NavigationProps & { drawerOpen: boolean; drawerId: string; onMore: () => void }) {
  return (
    <nav className={styles.tabs} aria-label="Sections">
      {groups.filter(group => group.tab).map(group => (
        <Link key={group.label} href={group.entries[0].href} className={styles.tab} aria-current={currentGroup(group, location)}>
          <Icon name={group.icon} size={19} />{group.label}<Badge group={group} counts={counts} /><Pending going={going?.group?.label === group.label} />
        </Link>
      ))}
      {/* The groups without a tab are behind it. */}
      <button type="button" className={styles.tab} aria-current={location.group && !location.group.tab ? 'true' : undefined} aria-expanded={drawerOpen} aria-controls={drawerId} onClick={onMore}>
        <Icon name="menu" size={19} />More{going?.group && !going.group.tab ? <span hidden data-pending="" /> : null}
      </button>
    </nav>
  )
}

// On the page of an object the link leads to the list, which is not the page on screen.
function current(entry: NavigationEntry, { entry: active, object }: Location) {
  return active?.href !== entry.href ? undefined : object === null ? 'page' as const : 'true' as const
}

function currentGroup(group: NavigationGroup, { group: active, entry, object }: Location) {
  if (active?.label !== group.label) return undefined
  return entry?.href === group.entries[0].href && object === null ? 'page' as const : 'true' as const
}
