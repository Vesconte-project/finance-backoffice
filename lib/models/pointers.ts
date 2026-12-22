import { isCode, list, MalformedAnswer, row, type Reader } from '../answers/shape'

// GET /v1/admin/analyst/registry/active-pointers. The contract gives its rows no form, so only
// these fields go on: who activated a model and why is free text and can name people.

export type ModelPointer = { strategy: string | null; universe: string | null; model: string | null; since: string | null }

const word = (value: unknown) => isCode(value) ? value : null

const readPointer: Reader<ModelPointer> = value => {
  const pointer = row(value), since = pointer.activated_at
  if (pointer.environment !== 'production') throw new MalformedAnswer('This pointer is not of production.')
  return { strategy: word(pointer.strategy_family), universe: word(pointer.universe), model: word(pointer.active_candidate_id),
    // Text at its origin. Anything else is there and cannot be read.
    since: since === undefined || since === null || since === '' ? null : typeof since === 'string' ? since : 'not readable' }
}

export const parsePointers = (payload: unknown): ModelPointer[] => list(readPointer)(row(payload).active_pointers)
