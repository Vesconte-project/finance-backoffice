import { notFound } from 'next/navigation'
import { requireAdminUser } from '@/lib/admin-auth'

/** Any address without a page, so that it opens inside the shell. */
export default async function MissingPage() {
  await requireAdminUser()
  notFound()
}
