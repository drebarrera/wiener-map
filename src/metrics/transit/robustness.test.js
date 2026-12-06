import { describe, it, expect } from 'vitest'
import { shuffled, gridOf, crossing, runRobustness } from './robustness.js'

describe('robustness tests', () => {
  const ids = Array.from({ length: 20 }, (_, i) => String(i))
  const share = removed => (ids.length - removed.length) / ids.length * 100   // each station is 5%
  const linear = removed => ({ a: share(removed), b: share(removed) / 2 })

  it('shuffles without losing or repeating a station', () => {
    expect([...shuffled(ids)].sort((a, b) => Number(a) - Number(b))).toEqual(ids)
  })
  it('measures at a grid from 0 to all', () => {
    expect(gridOf(20, 4)).toEqual([0, 5, 10, 15, 20])
    expect(gridOf(3, 20)).toEqual([0, 1, 2, 3])
  })
  it('reads the count that brings the share under the threshold off the curve', () => {
    const ks = gridOf(20, 20), ys = ks.map(k => share(ids.slice(0, k)))
    expect(crossing(ks, ys, 75)).toBe(6)          // 75% is reached after 5 removals, so under it takes 6
    expect(crossing(ks, ys, 101)).toBe(0)         // under already
    expect(crossing(ks, ys, 0)).toBe(20)          // never under
    const coarse = gridOf(20, 4)
    expect(crossing(coarse, coarse.map(k => share(ids.slice(0, k))), 75)).toBe(6)   // between grid points
  })
  it('runs the tests and reports the curves of each test', async () => {
    const got = []
    const ks = gridOf(20, 4)
    await runRobustness({ ids, ks, count: 3, shareOf: linear, onResult: v => got.push(v), tick: () => {} })
    const one = { a: [100, 75, 50, 25, 0], b: [50, 37.5, 25, 12.5, 0] }
    expect(got).toEqual([one, one, one])
  })
  it('stops when cancelled', async () => {
    const got = []
    const done = await runRobustness({ ids, ks: gridOf(20, 4), count: 5, shareOf: linear, onResult: v => got.push(v), cancelled: () => got.length >= 2, tick: () => {} })
    expect(done).toBe(false)
    expect(got.length).toBe(2)
  })
})
