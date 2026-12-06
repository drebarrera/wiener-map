import { describe, it, expect } from 'vitest'
import { distribution, median } from './distribution.js'

describe('distribution', () => {
  it('medians', () => {
    expect(median([])).toBe(0)
    expect(median([5])).toBe(5)
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 10])).toBe(2.5)
  })

  it('gives each count its own bin while counts are few, and leaves the rest empty', () => {
    const d = distribution([0, 0, 1, 3, 3, 3], 5)
    expect(d.width).toBe(1)
    expect(d.bins.map(b => b.count)).toEqual([2, 1, 0, 3, 0])
    expect(d.n).toBe(6)
    expect(d.median).toBe(2)
  })

  it('always uses exactly 10 equal-width bins by default', () => {
    for (const max of [0, 3, 9, 10, 25, 301]) {
      const values = Array.from({ length: 200 }, (_, i) => (i * 7) % (max + 1))
      const d = distribution(values)
      expect(d.bins).toHaveLength(10)
      expect(d.bins.every(b => b.to - b.from + 1 === d.width)).toBe(true)
      expect(d.bins[0].from).toBe(0)
      expect(d.bins.reduce((n, b) => n + b.count, 0)).toBe(200)
      expect(d.bins.at(-1).to).toBeGreaterThanOrEqual(Math.max(...values))
    }
  })

  it('uses the number of bins asked for', () => {
    const values = Array.from({ length: 60 }, (_, i) => i)
    for (const bins of [5, 10, 15, 20]) {
      const d = distribution(values, bins)
      expect(d.bins).toHaveLength(bins)
      expect(d.bins.reduce((n, b) => n + b.count, 0)).toBe(60)
    }
    expect(distribution([0, 1, 2], 20).bins).toHaveLength(20)
  })

  it('handles nothing measured', () => {
    const d = distribution([])
    expect(d).toMatchObject({ n: 0, median: 0 })
    expect(d.bins).toHaveLength(10)
    expect(d.bins.every(b => b.count === 0)).toBe(true)
  })
})
