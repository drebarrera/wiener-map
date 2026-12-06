import { describe, it, expect } from 'vitest'
import { flowDegrees } from './flow.js'

describe('flowDegrees', () => {
  it('points the links of a path away from the origin', () => {
    const { inDegree, outDegree, dist } = flowDegrees([1, 2, 3], [[1, 2, 5], [2, 3, 4]], [{ id: 1, minutes: 2 }])
    expect(dist).toEqual({ 1: 2, 2: 7, 3: 11 })
    expect(inDegree).toEqual({ 1: 0, 2: 1, 3: 1 })
    expect(outDegree).toEqual({ 1: 1, 2: 1, 3: 0 })
  })

  it('leaves out a link between two stations reached at the same time', () => {
    // 1 reaches 2 and 3 in 5 minutes each; the link 2-3 carries nothing on
    const { inDegree, outDegree } = flowDegrees([1, 2, 3], [[1, 2, 5], [1, 3, 5], [2, 3, 1]], [{ id: 1, minutes: 0 }])
    expect(inDegree[2]).toBe(1)
    expect(outDegree[2]).toBe(0)
    expect(inDegree[3]).toBe(1)
  })

  it('gives stations the transmission never reaches no direction', () => {
    const { inDegree, outDegree, dist } = flowDegrees([1, 2, 3, 4], [[1, 2, 1], [3, 4, 1]], [{ id: 1, minutes: 0 }])
    expect(dist[3]).toBe(Infinity)
    expect([inDegree[3], outDegree[3], inDegree[4], outDegree[4]]).toEqual([0, 0, 0, 0])
  })
})
