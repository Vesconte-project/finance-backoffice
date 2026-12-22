import { PREFECT_FALLBACK_UI_URL, sectionSummary, type PrefectOverview } from '@/lib/prefect-overview'
import {
  deploymentLastRunLabel,
  deploymentLastStateLabel,
  deploymentNextRunLabel,
  formatPrefectDateTime,
  scheduledRunStateLabel,
} from '@/lib/prefect-labels'

type OperationsWorkspaceProps = {
  adminActor: string
  overview?: PrefectOverview
  loadError?: string
}

export default function OperationsWorkspace({ adminActor, overview, loadError }: OperationsWorkspaceProps) {
  const uiUrl = overview?.uiUrl || PREFECT_FALLBACK_UI_URL
  const sections = overview ? {
    workPools: sectionSummary(overview, 'workPools'),
    deployments: sectionSummary(overview, 'deployments'),
    scheduledRuns: sectionSummary(overview, 'scheduledRuns'),
    recentRuns: sectionSummary(overview, 'recentRuns'),
    recentFailures: sectionSummary(overview, 'recentFailures'),
  } : null

  return (
    <div className="page-stack">
      <div className="card operations-header">
        <div>
          <p className="eyebrow">Operations</p>
          <h1>Prefect overview</h1>
          <p className="small">Admin: {adminActor}</p>
        </div>
        <a className="hero-link operations-primary-link" href={uiUrl} rel="noreferrer" target="_blank">
          Open Prefect UI
        </a>
      </div>

      {loadError ? (
        <div className="error">
          <strong>Prefect overview unavailable</strong>
          <div>{loadError}</div>
          <div className="small">Use the manual Prefect UI link while the backend overview endpoint is unavailable.</div>
        </div>
      ) : null}

      {overview?.errors.length ? (
        <div className="warning operations-warning">
          <strong>Backend warnings</strong>
          <ul className="plain-list">
            {overview.errors.map((error, index) => (
              <li key={`${error}-${index}`}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {overview && sections ? (
        <>
          <div className="operations-summary-grid">
            <Metric label="Work pools" value={sections.workPools.value} />
            <Metric label="Deployments" value={sections.deployments.value} />
            <Metric label="Scheduled" value={sections.scheduledRuns.value} />
            <Metric label="Recent failures" value={sections.recentFailures.value} tone={sections.recentFailures.tone} />
          </div>

          <section className="card">
            <SectionHeader title="Work Pools" count={sections.workPools.value} />
            {overview.workPools.length ? (
              <div className="operations-pool-grid">
                {overview.workPools.map((pool, index) => (
                  <div className="control-kpi-card" key={`${pool.name}-${index}`}>
                    <label>{pool.name || 'unnamed work pool'}</label>
                    <div className="operations-status-line">
                      <span className={statusBadgeClass(pool.status)}>{pool.status || 'unknown'}</span>
                      <span className={pool.isPaused ? 'badge running' : 'badge completed'}>
                        {pool.isPaused === null ? 'pause unknown' : pool.isPaused ? 'paused' : 'active'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : <EmptyState label={sections.workPools.emptyLabel} />}
          </section>

          <section className="card">
            <SectionHeader title="Deployments" count={sections.deployments.value} />
            {overview.deployments.length ? (
              <div className="table-wrap">
                <table className="registry-table operations-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Work pool</th>
                      <th>Next run</th>
                      <th>Last state</th>
                      <th>Last run</th>
                      <th>Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.deployments.map((deployment, index) => (
                      <tr key={`${deployment.name}-${index}`}>
                        <td>
                          <strong>{deployment.displayName || 'unnamed deployment'}</strong>
                          {deployment.displayName && deployment.displayName !== deployment.name ? <div className="small">{deployment.name}</div> : null}
                        </td>
                        <td>{deployment.workPoolName || 'unknown'}</td>
                        <td>{deploymentNextRunLabel(deployment.nextRunAt, deployment.hasSchedule)}</td>
                        <td><span className={statusBadgeClass(deployment.lastRunState)}>{deploymentLastStateLabel(deployment.lastRunState)}</span></td>
                        <td>{deploymentLastRunLabel(deployment.lastRunAt)}</td>
                        <td><ExternalLink href={deployment.url} label="Open" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState label={sections.deployments.emptyLabel} />}
          </section>

          <section className="card">
            <SectionHeader title="Upcoming Scheduled Runs" count={sections.scheduledRuns.value} />
            {overview.scheduledRuns.length ? (
              <div className="table-wrap">
                <table className="registry-table operations-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Deployment</th>
                      <th>Expected start</th>
                      <th>State</th>
                      <th>Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.scheduledRuns.map((run, index) => (
                      <tr key={`${run.name}-${index}`}>
                        <td>{run.name || 'unnamed run'}</td>
                        <td>{run.deploymentName || 'unknown'}</td>
                        <td>{formatPrefectDateTime(run.expectedStartTime, 'Not scheduled')}</td>
                        <td><span className={statusBadgeClass(scheduledRunStateLabel(run.stateName, run.expectedStartTime))}>{scheduledRunStateLabel(run.stateName, run.expectedStartTime)}</span></td>
                        <td><ExternalLink href={run.url} label="Open" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState label={sections.scheduledRuns.emptyLabel} />}
          </section>

          <section className="card">
            <SectionHeader title="Recent Failures" count={sections.recentFailures.value} />
            {overview.recentFailures.length ? (
              <div className="table-wrap">
                <table className="registry-table operations-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Deployment</th>
                      <th>State</th>
                      <th>Started</th>
                      <th>Ended</th>
                      <th>Message</th>
                      <th>Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentFailures.map((failure, index) => (
                      <tr key={`${failure.url}-${index}`}>
                        <td>{failure.name || 'unnamed run'}</td>
                        <td>{failure.deploymentName || 'unknown'}</td>
                        <td><span className={statusBadgeClass(failure.stateName)}>{failure.stateName || 'unknown'}</span></td>
                        <td>{formatPrefectDateTime(failure.startTime, 'unknown')}</td>
                        <td>{formatPrefectDateTime(failure.endTime, 'unknown')}</td>
                        <td>{failure.message || 'Failure without message'}</td>
                        <td><ExternalLink href={failure.url} label="Open" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState label={sections.recentFailures.emptyLabel} />}
          </section>

          <section className="card">
            <SectionHeader title="Recent Runs" count={sections.recentRuns.value} />
            {overview.recentRuns.length ? (
              <div className="table-wrap">
                <table className="registry-table operations-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Deployment</th>
                      <th>State</th>
                      <th>Started</th>
                      <th>Ended</th>
                      <th>Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.recentRuns.map((run, index) => (
                      <tr key={`${run.name}-${index}`}>
                        <td>{run.name || 'unnamed run'}</td>
                        <td>{run.deploymentName || 'unknown'}</td>
                        <td><span className={statusBadgeClass(run.stateName)}>{run.stateName || 'unknown'}</span></td>
                        <td>{formatPrefectDateTime(run.startTime, 'not started')}</td>
                        <td>{formatPrefectDateTime(run.endTime, 'not finished')}</td>
                        <td><ExternalLink href={run.url} label="Open" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState label={sections.recentRuns.emptyLabel} />}
          </section>
        </>
      ) : null}
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: string; tone?: 'green' | 'red' }) {
  return (
    <div className="card compact-card">
      <label>{label}</label>
      <div className={tone === 'red' ? 'metric-value text-red' : tone === 'green' ? 'metric-value text-green' : 'metric-value'}>{value}</div>
    </div>
  )
}

function SectionHeader({ title, count }: { title: string; count: string }) {
  return (
    <div className="split-row">
      <h2>{title}</h2>
      <span className="badge muted">{count}</span>
    </div>
  )
}

function EmptyState({ label }: { label: string }) {
  return <p className="small empty-state">{label}</p>
}

function ExternalLink({ href, label }: { href: string; label: string }) {
  if (!href) return <span className="small">No link</span>
  return <a className="text-link" href={href} rel="noreferrer" target="_blank">{label}</a>
}

function statusBadgeClass(status: string): string {
  const normalized = status.trim().toLowerCase()
  if (['completed', 'complete', 'success', 'ready', 'active', 'healthy'].includes(normalized)) return 'badge completed'
  if (['scheduled', 'pending', 'queued', 'late'].includes(normalized)) return 'badge queued'
  if (['running', 'paused', 'cancelling'].includes(normalized)) return 'badge running'
  if (['failed', 'crashed', 'error', 'unhealthy'].includes(normalized)) return 'badge failed'
  if (['cancelled', 'canceled'].includes(normalized)) return 'badge cancelled'
  return 'badge muted'
}
