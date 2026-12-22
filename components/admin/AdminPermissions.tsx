'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { OperationId } from '@/lib/admin-api/operations'

const Permitted = createContext<readonly OperationId[]>([])

// The operations the backend allows this administrator, for hiding or disabling
// controls. It authorizes nothing: the backend decides every call.
export function AdminPermissionsProvider({ operations, children }: { operations: readonly OperationId[]; children: ReactNode }) {
  return <Permitted value={operations}>{children}</Permitted>
}

export function useCan(): (id: OperationId) => boolean {
  const operations = useContext(Permitted)
  return id => operations.includes(id)
}
