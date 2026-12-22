import { BackofficeHealthPanel } from '@/app/components/backoffice-health-panel'
import { requireAdminUser } from '@/lib/admin-auth'
import { loadBackofficeHealth } from '@/lib/backoffice-health'

export default async function DiagnosticsPage() {
  const admin = await requireAdminUser()
  const health = await loadBackofficeHealth(admin.userId)

  return (
    <div className="page-stack">
      <BackofficeHealthPanel snapshot={health} />

      <div className="card">
        <h2>Diagnostics</h2>
        <p className="small">Connectivity checks between this console, the backend and the registry.</p>
      </div>

      <div className="feature-grid">
        <div className="card compact-card">
          <h3>Queue / Worker Status</h3>
          <p className="small">Route-level reachability is shown above. Flow runs, work pools and failures are on the Operations page.</p>
        </div>
      </div>
    </div>
  )
}
