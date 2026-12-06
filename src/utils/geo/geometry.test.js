import { describe, it, expect } from 'vitest'
import { simplifyLine, districtPolyString, circleAt } from './geometry.js'

describe('simplifyLine', () => {
  it('keeps the ends and drops points on the line', () => {
    expect(simplifyLine([[0, 0], [1, 0.0001], [2, 0]], 0.01)).toEqual([[0, 0], [2, 0]])
  })
  it('keeps a point that bends away from the line', () => {
    expect(simplifyLine([[0, 0], [1, 1], [2, 0]], 0.01)).toEqual([[0, 0], [1, 1], [2, 0]])
  })
  it('returns short lines unchanged', () => {
    expect(simplifyLine([[0, 0], [1, 1]], 0.5)).toEqual([[0, 0], [1, 1]])
  })
})

describe('districtPolyString', () => {
  const square = [[16, 48], [16, 49], [17, 49], [17, 48], [16, 48]]
  it('writes "lat lng" pairs', () => {
    const feature = { geometry: { type: 'Polygon', coordinates: [square] } }
    expect(districtPolyString(feature, 0)).toBe('48 16 49 16 49 17 48 17 48 16')
  })
  it('uses the largest ring of a multipolygon', () => {
    const small = [[0, 0], [0, 1], [1, 1], [0, 0]]
    const feature = { geometry: { type: 'MultiPolygon', coordinates: [[small], [square]] } }
    expect(districtPolyString(feature, 0).startsWith('48 16')).toBe(true)
  })
  it('returns null without a feature', () => {
    expect(districtPolyString(undefined)).toBeNull()
  })
})

describe('circleAt', () => {
  it('carries its properties and closes the ring', () => {
    const c = circleAt([16.37, 48.2], 250, { id: 'x' })
    expect(c.properties).toEqual({ id: 'x' })
    const ring = c.geometry.coordinates[0]
    expect(ring[0]).toEqual(ring.at(-1))
  })
})
