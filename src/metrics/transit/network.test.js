import { describe, it, expect } from 'vitest'
import { buildNetworkModel, stationPositions } from './network.js'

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
    expect(model.links.length).toBe(3)   // A-B, B-C, C-D, all by transit
    for (const e of model.links) expect(e[3]).toBe(1)
    const keys = model.links.map(p => p.slice(0, 2).join('-'))
    expect(new Set(keys).size).toBe(keys.length)
    for (const [a, b] of model.links) expect(a < b).toBe(true)
  })

  it('weights each link with the ride time, the fastest where lines or directions differ', () => {
    // A-B: 1 km out, 1 km back, at 20 km/h / 1.2 = 16.67 km/h effective is 3.6 min; B-C: 2 km out is 7.2, 2 km back is 7.2
    const byName = Object.fromEntries(Object.entries(model.stops).map(([id, list]) => [list[0].name, Number(id)]))
    const weight = (x, y) => model.links.find(([a, b]) => (a === byName[x] && b === byName[y]) || (a === byName[y] && b === byName[x]))[2]
    expect(weight('A', 'B')).toBe(3.6)
    expect(weight('B', 'C')).toBe(7.2)
    expect(weight('C', 'D')).toBe(3.6)
  })

  it('keeps a hub\'s stations as separate nodes, with one link per pair: the ride, not also a walk', () => {
    const hub = { id: 'h', nodeIds: ['c', 'd'] }
    const withHub = buildNetworkModel({ lineData, stopData, hubs: [hub] })
    expect(Object.keys(withHub.stops).length).toBe(4)
    // C-D is a transit link (line M), so no walking link is added under it
    expect(withHub.links.filter(e => e[3] === 0).length).toBe(0)
    expect(withHub.links.filter(e => e[3] === 1).length).toBe(3)
  })

  it('joins stations of a hub that share no line, weighted with the walking time', () => {
    const lonely = { ...stopData, e: { name: 'E', coords: at(2.3, 1), opposite_ids: {} } }
    const lines = { ...lineData, P: { speed_kmh: 20, directions: { p: [entry('e', 0), entry('d', 0.1)] } } }
    const net = buildNetworkModel({ lineData: lines, stopData: lonely, hubs: [{ id: 'h', nodeIds: ['c', 'e'] }] })
    const byName = Object.fromEntries(Object.entries(net.stops).map(([id, list]) => [list[0].name, Number(id)]))
    const link = net.links.find(e => e[3] === 0 && e.includes(byName.E) && e.includes(byName.C))
    expect(link === undefined).toBe(false)
    expect(link[2] > 0).toBe(true)
  })

  it('keeps every station when a line is switched off, and drops only that line\'s links', () => {
    const off = buildNetworkModel({ lineData, stopData, disabledLines: new Set(['M']) })
    expect(Object.keys(off.stops)).toEqual(Object.keys(model.stops))
    const idOf = stopId => Object.entries(off.stops).find(([, list]) => list.some(s => s.id === stopId))[0]
    // D is served only by M: it floats, with no link at all
    expect(off.links.some(e => e[0] === Number(idOf('d')) || e[1] === Number(idOf('d')))).toBe(false)
    // C stays joined to the rest by L
    expect(off.links.some(e => e.slice(0, 2).includes(Number(idOf('c'))))).toBe(true)
    expect(off.links.length).toBe(model.links.length - 1)
  })

  it('gives each station the middle of its stop nodes as its position', () => {
    const pos = stationPositions(model.stops, stopData)
    const b = Object.entries(model.stops).find(([, list]) => list.length === 2)[0]
    expect(pos[b][0]).toBeCloseTo(stopData.b1.coords[0], 6)
    expect(pos[b][1]).toBeCloseTo((stopData.b1.coords[1] + stopData.b2.coords[1]) / 2, 6)
  })
})
