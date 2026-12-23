// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import ActionStatus from '@/components/ui/ActionStatus'
import { ACTION_PHASES, isFinalPhase, type ActionPhase } from '@/lib/ui/action'

afterEach(cleanup)

const NOW = '2026-12-22T09:02:00Z'
const show = (phase: ActionPhase, props = {}) => render(
  <ActionStatus subject="Dry run of MC.PA" phase={phase} readAt="2026-12-22T09:01:00Z" now={NOW} {...props} />).container

test('only a completed run says Completed, and only a failed one is red', () => {
  for (const phase of ACTION_PHASES) {
    const container = show(phase)
    expect(container.textContent?.includes('Completed'), phase).toBe(phase === 'completed')
    expect(container.querySelector('[data-tone="bad"]') !== null, phase).toBe(phase === 'failed')
    expect(container.textContent, phase).toContain('Last read')
    cleanup()
  }
})

test('without a reading, the time of the last one is not known', () => {
  show('unknown', { readAt: null })
  expect(screen.getByText('Last read').nextElementSibling?.textContent).toBe('Not known')
  cleanup()
  show('unknown', { startedAt: null })
  expect(screen.getByText('Started').nextElementSibling?.textContent).toBe('Not recorded')
})

test('a rejection is not said to have changed nothing', () => {
  expect(show('rejected').textContent).toContain('Rejected')
  expect(screen.queryByText('Not changed')).toBeNull()
  expect(isFinalPhase('rejected')).toBe(true)
})

test('accepted is not finished, and neither is unknown', () => {
  expect(ACTION_PHASES.filter(phase => !isFinalPhase(phase))).toEqual(['accepted', 'running', 'unknown'])
  expect(show('accepted', { endedAt: null }).textContent).toMatch(/It is not finished.*/)
  expect(screen.queryByText('Ended')).toBeNull()
})

test('a refusal shows its code in Mono, or that it was not recorded', () => {
  show('refused', { code: 'MAINTENANCE_BUSY' })
  expect(screen.getByText('MAINTENANCE_BUSY').className).toMatch(/mono/)
  cleanup()
  show('refused')
  expect(screen.getByText('Code').nextElementSibling?.textContent).toBe('Not recorded')
})

test('a phase from outside the list is unknown and keeps the raw word, not the message', () => {
  const container = show('COMPLETED' as ActionPhase, { message: 'All rows written.' })
  expect(container.querySelector('[data-status="unknown"]')).not.toBeNull()
  expect(container.textContent).not.toContain('All rows written.')
  expect(screen.getByText('Reported as').nextElementSibling?.textContent).toBe('COMPLETED')
})
