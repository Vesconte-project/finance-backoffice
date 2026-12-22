import { requireAdminUser } from '@/lib/admin-auth'
import { errorPayload } from '@/lib/admin-api/http'
import { loadPrefectOverview } from '@/lib/prefect-overview'
import OperationsWorkspace from './ui'

export default async function OperationsPage() {
  const admin = await requireAdminUser()
  let overview = undefined
  let loadError = undefined

  try {
    overview = await loadPrefectOverview()
  } catch (error) {
    loadError = errorPayload(error).message
  }

  return <OperationsWorkspace adminActor={admin.userId} overview={overview} loadError={loadError} />
}
