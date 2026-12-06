import { describe, it, expect } from 'vitest'
import { mergeLineDirections } from './lineGeometry.js'

const at = (x, y) => [16.3 + x / 74.2, 48.2 + y / 111.32]   // x east, y north in km
const line = (ref, coords) => ({ type: 'Feature', properties: { ref }, geometry: { type: 'MultiLineString', coordinates: [coords] } })

describe('mergeLineDirections', () => {
  const out = [at(0, 0), at(1, 0), at(2, 0)]
  const back = [at(2, 0), at(1, 0), at(0, 0)]

  it('keeps one feature per line and leaves identical directions untouched', () => {
    const merged = mergeLineDirections([line('A', out), line('A', back), line('B', out)])
    expect(merged.map(f => f.properties.ref)).toEqual(['A', 'B'])
    expect(merged[0].geometry.coordinates.length).toEqual(1)
  })

  it('adds a stretch only one direction runs (a turning loop)', () => {
    const loop = [at(2, 0), at(2.3, 0.4), at(2.1, 0.8), at(1, 0), at(0, 0)]
    const merged = mergeLineDirections([line('A', out), line('A', loop)])
    const parts = merged[0].geometry.coordinates
    expect(parts.length).toEqual(2)
    // the extra run starts on the shared track and covers the loop points
    expect(parts[1].length >= 3).toEqual(true)
    expect(parts[1].some(p => Math.abs(p[1] - at(0, 0.4)[1]) < 1e-9)).toEqual(true)
  })

  it('ignores features without a line ref', () => {
    expect(mergeLineDirections([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: out } }])).toEqual([])
  })
})
