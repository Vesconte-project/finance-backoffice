'use client'

import { useCallback, useEffect, useState } from 'react'
import { toQuery } from './input'
// Types only: the table itself stays on the server.
import type { BrowserReadId, OperationInput, WriteOperationId } from './operations'

export type FailureState = 'unauthorized' | 'forbidden' | 'not-found' | 'rate-limited' | 'invalid' | 'unavailable' | 'malformed'

export class AdminRequestError extends Error {
  // Seconds to wait, when the backend said so.
  readonly retryAfter: number | null
  constructor(readonly state: FailureState, message: string, readonly statusCode: number, retryAfter: number | null = null) {
    super(message)
    this.name = 'AdminRequestError'
    this.retryAfter = retryAfter
  }
}

type Input = { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown }

function failureState(status: number, code: unknown): FailureState {
  if (code === 'MALFORMED_RESPONSE') return 'malformed'
  // The session is alive: to sign in again would change nothing.
  if (code === 'SESSION_NOT_ACCEPTED') return 'unavailable'
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (status === 429) return 'rate-limited'
  return status >= 400 && status < 500 ? 'invalid' : 'unavailable'
}

async function request(path: string, method: 'GET' | 'POST', body: unknown, signal?: AbortSignal): Promise<Response> {
  let response: Response
  try {
    response = await fetch(path, { method, signal, cache: 'no-store', redirect: 'error',
      headers: { Accept: 'application/json', ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}) })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new AdminRequestError('unavailable', 'The backoffice did not answer. Check the connection and try again.', 0)
  }
  if (response.ok) return response
  const payload = await response.json().catch(() => null) as { message?: unknown; error?: unknown } | null
  const retryAfter = Number(response.headers.get('retry-after') ?? NaN)
  throw new AdminRequestError(failureState(response.status, payload?.error),
    typeof payload?.message === 'string' && payload.message ? payload.message : 'Administrative request failed.',
    response.status, Number.isFinite(retryAfter) ? retryAfter : null)
}

function send(method: 'GET' | 'POST', id: string, { params = {}, query = {}, body }: Input, signal?: AbortSignal): Promise<Response> {
  const search = String(toQuery(Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ''))))
  // An operation has at most one path parameter, so their order is not a question.
  const path = [id, ...Object.values(params).map(encodeURIComponent)].join('/')
  return request(`/api/admin/${path}${search ? `?${search}` : ''}`, method, body, signal)
}

async function readJson(response: Response, signal?: AbortSignal): Promise<unknown> {
  try { return await response.json() as unknown } catch (error) {
    if (signal?.aborted) throw error
    throw new AdminRequestError('malformed', 'The backoffice answered with something that is not JSON.', response.status)
  }
}

// Every failure is an AdminRequestError. A cancelled request rejects with the reason
// of its signal instead.
export async function readOperation<Id extends BrowserReadId>(id: Id, input: OperationInput<Id>, signal?: AbortSignal): Promise<unknown> {
  return readJson(await send('GET', id, input as Input, signal), signal)
}

export async function writeOperation<Id extends Exclude<WriteOperationId, 'resource-access'>>(id: Id, input: OperationInput<Id>): Promise<unknown> {
  return readJson(await send('POST', id, input as Input))
}

// The resource itself, as the backend sends it, with its audit headers.
export function openResource(body: OperationInput<'resource-access'>['body']): Promise<Response> {
  return send('POST', 'resource-access', { body })
}

// The navigation dots, one answer built by the server from several operations.
export async function readSidebarState(): Promise<unknown> {
  return readJson(await request('/api/sidebar-state', 'GET', undefined))
}

export type OperationState<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: FailureState; error: AdminRequestError }

// One reading as a state. When `parse` throws, the state is malformed.
export async function loadOperation<Id extends BrowserReadId, T>(id: Id, input: OperationInput<Id>, parse: (payload: unknown) => T, signal?: AbortSignal): Promise<OperationState<T>> {
  try {
    const payload = await readOperation(id, input, signal)
    try { return { state: 'ok', data: parse(payload) } } catch { throw new AdminRequestError('malformed', 'The answer does not have the expected format.', 200) }
  } catch (error) {
    const failure = error instanceof AdminRequestError ? error : new AdminRequestError('unavailable', 'Administrative request failed.', 0)
    return { state: failure.state, error: failure }
  }
}

// Reads when the component mounts and when the input changes, and cancels what it
// no longer needs. It never polls: call reload. Whether `ok` means empty is for the
// page to say. `parse` must be a stable function.
export function useOperation<Id extends BrowserReadId, T>(id: Id, input: OperationInput<Id>, parse: (payload: unknown) => T): OperationState<T> & { reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<{ key: string; result: OperationState<T> } | null>(null)
  const serialized = JSON.stringify(input)
  const key = `${attempt} ${id} ${serialized}`
  useEffect(() => {
    const controller = new AbortController()
    void loadOperation(id, JSON.parse(serialized) as OperationInput<Id>, parse, controller.signal)
      .then(result => { if (!controller.signal.aborted) setSettled({ key, result }) })
    return () => controller.abort()
  }, [id, serialized, key, parse])
  const reload = useCallback(() => setAttempt(value => value + 1), [])
  return { ...(settled?.key === key ? settled.result : { state: 'loading' as const }), reload }
}
