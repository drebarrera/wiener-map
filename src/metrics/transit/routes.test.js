import { describe, it, expect } from 'vitest'
import { computeStopRoutes, findOppositeStopId } from './routes.js'
import { walkMetres, rideMinutes } from '../analysis/units.js'

// One line "L" running east along 48.2: stops A, B, C about 1.5 km apart
const lng = km => 16.3 + km / 74.4   // about 74.4 km per degree of longitude here
const stop = (name, km, extra = {}) => ({ name, coords: [lng(km), 48.2], ...extra })
const stopData = {
  a: stop('A', 0, { routes: [{ line: 'L', direction: 'east' }] }),
  b: stop('B', 1.5, { routes: [{ line: 'L', direction: 'east' }] }),
  c: stop('C', 3, { routes: [{ line: 'L', direction: 'east' }] }),
}
const lineData = {
  L: {
    speed_kmh: 24,
    directions: {
      east: [
        { id: 'a', snap_dist: 0, cum_km: 0 },
        { id: 'b', snap_dist: 0, cum_km: 1.5 },
        { id: 'c', snap_dist: 0, cum_km: 3 },
      ],
    },
  },
}

describe('computeStopRoutes', () => {
  it('rides to the stop nearest the origin and walks the rest', () => {
    const origin = [lng(3.1), 48.2]   // just past C
    const out = computeStopRoutes(stopData, lineData, origin)
    const fromA = out.a.best
    expect(fromA.line).toBe('L')
    expect(fromA.transit_min).toBeCloseTo(rideMinutes(3, 24), 1)
    expect(fromA.walk_min).toBeGreaterThan(0)
    expect(fromA.total).toBeCloseTo(fromA.transit_min + fromA.walk_min, 1)
    expect(out.c.best.transit_min).toBe(0)     // already at the exit stop
    expect(out.a.best.total).toBeGreaterThan(out.b.best.total)
  })
  it('calls a stop past the exit a wrong-direction stop', () => {
    const origin = [lng(-0.05), 48.2]   // next to A, so A is the exit
    const out = computeStopRoutes(stopData, lineData, origin)
    expect(out.c.best).toBeNull()
    expect(out.c.wrongDirRoutes).toEqual([{ line: 'L' }])
  })
  it('drops stops whose exit is too far to walk', () => {
    const origin = [lng(3 + 10), 48.2]   // 10 km beyond C
    expect(computeStopRoutes(stopData, lineData, origin)).toEqual({})
  })
  it('walks at the shared walking speed', () => {
    const origin = [lng(3 + walkMetres(10) / 1000), 48.2]   // ten minutes past C
    expect(computeStopRoutes(stopData, lineData, origin).c.best.walk_min).toBeCloseTo(10, 0)
  })
})

describe('findOppositeStopId', () => {
  const stopResults = { x: { opposite_ids: { L: 'y' }, allOptions: [] }, p: { allOptions: [{ line: 'L' }] }, q: { allOptions: [] } }
  const data = {
    x: { name: 'S', routes: [] },
    p: { name: 'S', routes: [{ line: 'L' }] },
    q: { name: 'S', routes: [{ line: 'L' }] },
  }
  it('prefers the opposite platform named in the stop data', () => {
    expect(findOppositeStopId({ osmId: 'x', line: 'L', name: 'S', stopResults, stopData: data })).toBe('y')
  })
  it('otherwise finds a same-name stop that serves the line usefully', () => {
    const results = { ...stopResults, x: { allOptions: [] } }
    expect(findOppositeStopId({ osmId: 'x', line: 'L', name: 'S', stopResults: results, stopData: data })).toBe('p')
  })
  it('returns null when there is none', () => {
    expect(findOppositeStopId({ osmId: 'x', line: 'Z', name: 'S', stopResults: { x: { allOptions: [] } }, stopData: data })).toBeNull()
  })
})
