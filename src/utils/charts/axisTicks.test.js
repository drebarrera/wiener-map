import { describe, it, expect } from 'vitest'
import { axisTicks } from './axisTicks.js'

describe('axisTicks', () => {
  it('uses whole numbers from 0 up to the max', () => {
    expect(axisTicks(5)).toEqual([0, 1, 2, 3, 4, 5])
    expect(axisTicks(1)).toEqual([0, 1])
  })
  it('steps up when the max is large and always reaches it', () => {
    const t = axisTicks(23)
    expect(t[0]).toBe(0)
    expect(t.at(-1)).toBeGreaterThanOrEqual(23)
    expect(t.length).toBeLessThanOrEqual(7)
    expect(t.every(Number.isInteger)).toBe(true)
  })
})
