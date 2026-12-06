import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createScheduler } from './scheduler.js'

// A runner whose runs finish only when the test says so
function setup() {
  const calls = [], events = [], runners = []
  const scheduler = createScheduler({
    createRunner() {
      const runner = {
        run: (patch, settings) => new Promise((resolve, reject) => calls.push({ patch, settings, resolve, reject })),
        dispose: vi.fn(),
      }
      runners.push(runner)
      return runner
    },
    onResult: ({ result }) => events.push(result),
    onSlow: () => events.push('slow'),
    onSettled: () => events.push('settled'),
    onError: () => events.push('error'),
  })
  return { scheduler, calls, events, runners }
}
const places = []
const inputs = (settings, other = places) => ({ places: other, districts: places, stops: places, stopResults: null, settings })
const flush = () => vi.advanceTimersByTimeAsync(0)

describe('scheduler', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('says nothing about quick updates', async () => {
    const { scheduler, calls, events } = setup()
    scheduler.submit(inputs(1))
    calls[0].resolve('r1')
    await vi.advanceTimersByTimeAsync(1000)
    expect(events).toEqual(['r1'])
  })

  it('announces a slow update and its end', async () => {
    const { scheduler, calls, events } = setup()
    scheduler.submit(inputs(1))
    await vi.advanceTimersByTimeAsync(301)
    calls[0].resolve('r1'); await flush()
    expect(events).toEqual(['slow', 'r1', 'settled'])
  })

  it('collapses changes made during a run and sends only changed data', async () => {
    const { scheduler, calls, events } = setup()
    scheduler.submit(inputs(1))
    scheduler.submit(inputs(2))
    scheduler.submit(inputs(3))
    expect(calls).toHaveLength(1)
    calls[0].resolve('r1'); await flush()
    expect(calls).toHaveLength(2)
    expect(calls[1].settings).toBe(3)
    expect(calls[1].patch).toEqual({})
    calls[1].resolve('r3'); await flush()
    expect(events).toEqual(['r1', 'r3'])
  })

  it('after a failure, reports it and resends everything to a new runner', async () => {
    const { scheduler, calls, events, runners } = setup()
    scheduler.submit(inputs(1))
    calls[0].reject(new Error('boom')); await flush()
    expect(events).toEqual(['error'])
    expect(runners[0].dispose).toHaveBeenCalled()
    scheduler.submit(inputs(2))
    expect(runners).toHaveLength(2)
    expect(Object.keys(calls[1].patch)).toContain('places')
  })

  it('ignores a run that finishes after disposal', async () => {
    const { scheduler, calls, events } = setup()
    scheduler.submit(inputs(1))
    scheduler.dispose()
    calls[0].resolve('late')
    await vi.advanceTimersByTimeAsync(1000)
    expect(events).toEqual([])
  })
})
