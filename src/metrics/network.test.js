import { describe, it, expect } from 'vitest'
import { buildNetworkModel } from './network.js'

const at = (x, y) => [16.3 + x / 74.4, 48.2 + y / 111.2]
const stopData = {
  a: { name: 'A', coords: at(0, 0), opposite_ids: {} },
  b1: { name: 'B', coords: at(1, 0), opposite_ids: { L: 'b2' } },
  b2: { name: 'B', coords: at(1, 0.02), opposite_ids: { L: 'b1' } },
  c: { name: 'C', coords: at(2, 0), opposite_ids: {} },
  d: { name: 'D', coords: at(2, 1), opposite_ids: {} },
}
const entry = (id, cum_km = 0) => ({ id, cum_km, snap_dist: 0 })
const lineData = {
  L: { speed_kmh: 20, directions: { out: [entry('a', 0), entry('b1', 1), entry('c', 3)], back: [entry('c', 0), entry('b2', 2), entry('a', 3)] } },
  M: { speed_kmh: 20, directions: { up: [entry('c', 0), entry('d', 1)] } },
}

describe('buildNetworkModel', () => {
  const model = buildNetworkModel({ lineData, stopData })

  it('makes one numbered station of the platforms that share a name and lines', () => {
    expect(Object.keys(model.stops)).toEqual(['1', '2', '3', '4'])
    const b = Object.values(model.stops).find(list => list.some(s => s.name === 'B'))
    expect(b.map(s => s.id)).toEqual(['b1', 'b2'])
  })

  it('keeps same-named stops that serve different lines in one station', () => {
    const extra = { ...stopData, c2: { name: 'C', coords: at(2, 0.02), opposite_ids: {} } }
    const lines = { ...lineData, N: { speed_kmh: 20, directions: { x: [entry('c2'), entry('d')] } } }
    const merged = buildNetworkModel({ lineData: lines, stopData: extra })
    const c = Object.values(merged.stops).filter(list => list[0].name === 'C')
    expect(c.length).toBe(1)
    expect(c[0].map(s => s.id)).toEqual(['c', 'c2'])
  })

  it('lists each connected pair once, whichever way the lines run', () => {
    expect(model.edges.length).toBe(3)   // A-B, B-C, C-D, all by transit
    for (const e of model.edges) expect(e[3]).toBe(1)
    const keys = model.edges.map(p => p.slice(0, 2).join('-'))
    expect(new Set(keys).size).toBe(keys.length)
    for (const [a, b] of model.edges) expect(a < b).toBe(true)
  })

  it('weights each edge with the ride time, the fastest where lines or directions differ', () => {
    // A-B: 1 km out, 1 km back, at 20 km/h / 1.2 = 16.67 km/h effective is 3.6 min; B-C: 2 km out is 7.2, 2 km back is 7.2
    const byName = Object.fromEntries(Object.entries(model.stops).map(([id, list]) => [list[0].name, Number(id)]))
    const weight = (x, y) => model.edges.find(([a, b]) => (a === byName[x] && b === byName[y]) || (a === byName[y] && b === byName[x]))[2]
    expect(weight('A', 'B')).toBe(3.6)
    expect(weight('B', 'C')).toBe(7.2)
    expect(weight('C', 'D')).toBe(3.6)
  })

  it('keeps a hub\'s stations as separate nodes and joins them by a walking edge', () => {
    const hub = { id: 'h', nodeIds: ['c', 'd'] }
    const withHub = buildNetworkModel({ lineData, stopData, hubs: [hub] })
    expect(Object.keys(withHub.stops).length).toBe(4)
    const byName = Object.fromEntries(Object.entries(withHub.stops).map(([id, list]) => [list[0].name, Number(id)]))
    const walk = withHub.edges.filter(e => e[3] === 0)
    expect(walk.length).toBe(1)
    expect(walk[0].slice(0, 2)).toEqual([byName.C, byName.D].sort((x, y) => x - y))
    // C-D is also a transit edge (line M), so both kinds exist for that pair
    expect(withHub.edges.filter(e => e[3] === 1).length).toBe(3)
  })

  it('joins stations of a hub that share no line, weighted with the walking time', () => {
    const lonely = { ...stopData, e: { name: 'E', coords: at(2.3, 1), opposite_ids: {} } }
    const lines = { ...lineData, P: { speed_kmh: 20, directions: { p: [entry('e', 0), entry('d', 0.1)] } } }
    const net = buildNetworkModel({ lineData: lines, stopData: lonely, hubs: [{ id: 'h', nodeIds: ['c', 'e'] }] })
    const byName = Object.fromEntries(Object.entries(net.stops).map(([id, list]) => [list[0].name, Number(id)]))
    const edge = net.edges.find(e => e[3] === 0 && e.includes(byName.E) && e.includes(byName.C))
    expect(edge === undefined).toBe(false)
    expect(edge[2] > 0).toBe(true)
  })

  it('leaves out lines that are switched off', () => {
    const off = buildNetworkModel({ lineData, stopData, disabledLines: new Set(['M']) })
    expect(Object.values(off.stops).some(list => list.some(s => s.id === 'd'))).toBe(false)
  })
})
