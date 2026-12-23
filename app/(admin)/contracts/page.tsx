import Link from 'next/link'
import { requireAdminUser } from '@/lib/admin-auth'
import { fetchBackendContract } from '@/lib/backend-contract'
import { toBackendProxyErrorPayload } from '@/lib/backend-client'

const MISSING_CONTRACTS = [
  'official signal active model/candidate lineage',
  'official signal forward evaluation',
  'paper/shadow signal candidates',
  'candidate-vs-official comparison',
  'decay/replacement proposals',
  'admin all-user AI research runs',
  'user research activity summary',
  'queue depth',
  'worker heartbeat',
  'campaign preview/create/detail',
  'model candidate approval (approve/decline)',
  'data-ops issue drilldown/repair preview',
]

export default async function ContractsPage() {
  const admin = await requireAdminUser()
  const contractResult = await loadBackendContract()
  const backofficeOperations = contractResult.contract?.operations.filter((operation) => operation.consumers.includes('backoffice')) ?? []

  return (
    <div className="page-stack">
      <div className="hero-panel">
        <div>
          <p className="eyebrow">Backend Contract Inventory</p>
          <h1>See the live backend operations available to Backoffice and what still needs backend support.</h1>
          <p className="hero-copy">
            The operation inventory is loaded from finance-backend. Product requirements that have no backend contract remain separately identified as gaps.
          </p>
        </div>
        <div className="hero-actions">
          <div className="small">Admin: {admin.userId}</div>
          <Link className="hero-link" href="/diagnostics">Open Diagnostics</Link>
        </div>
      </div>

      <div className="card">
        <h2>Why This Exists</h2>
        <p className="small">
          Operators and developers need one place to see the live backend contract, its authentication boundary, lifecycle owner, and intended consumers. This page does not create backend capabilities.
        </p>
      </div>

      <div className="card">
        <h2>Live Backend Operations</h2>
        {contractResult.contract ? (
          <>
            <p className="small">Contract {contractResult.contract.contract_version} | API {contractResult.contract.api_version} | {backofficeOperations.length} operations intended for Backoffice out of {contractResult.contract.operation_count} total.</p>
            <div className="table-wrap">
              <table className="registry-table">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Route</th>
                    <th>Audience</th>
                    <th>Auth</th>
                    <th>Owner</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {backofficeOperations.map((operation) => (
                    <tr key={`${operation.method}-${operation.path}`}>
                      <td>{operation.method}</td>
                      <td title={operation.auth_notes}>{operation.path}</td>
                      <td>{operation.audience}</td>
                      <td>{operation.auth}</td>
                      <td>{operation.owner}</td>
                      <td><span className={operation.status === 'stable' ? 'badge completed' : 'badge running'}>{operation.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="small">Backend contract manifest is unavailable: {contractResult.error}</p>
        )}
      </div>

      <div className="card">
        <h2>Missing Contracts</h2>
        <p className="small">These are product requirements that still need finance-backend support before Backoffice can operate them as real control surfaces.</p>
        <ul className="plain-list">
          {MISSING_CONTRACTS.map((contract) => (
            <li key={contract}>{contract}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

async function loadBackendContract(): Promise<{ contract: Awaited<ReturnType<typeof fetchBackendContract>> | null; error: string | null }> {
  try {
    return { contract: await fetchBackendContract(), error: null }
  } catch (error) {
    return { contract: null, error: toBackendProxyErrorPayload(error).message }
  }
}
