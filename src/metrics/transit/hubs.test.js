import { describe, it, expect } from 'vitest'
import { computeHubs } from './hubs.js'
import { walkMetres } from '../analysis/units.js'

// Stops sit on a flat grid: x in km east, y in km north of a Vienna origin
const at = (x, y) => [16.3 + x / 74.4, 48.2 + y / 111.2]
const network = (stops, lines) => ({
  stopData: Object.fromEntries(Object.entries(stops).map(([id, [name, x, y, opposite]]) =>
    [id, { name, coords: at(x, y), opposite_ids: opposite || {} }])),
  lineData: Object.fromEntries(Object.entries(lines).map(([ref, dirs]) =>
    [ref, { route_type: 'tram', directions: Object.fromEntries(Object.entries(dirs).map(([to, ids]) =>
      [to, ids.map((id, i) => ({ id, cum_km: i, snap_dist: 0 }))])) }])),
})
const names = hubs => hubs.map(h => h.name).sort()

describe('computeHubs', () => {
  // A and B run s1-s4 together, then A goes on to s5 and B to s6
  const shared = network(
    { s1: ['S1', 0, 0], s2: ['S2', 1, 0], s3: ['S3', 2, 0], s4: ['S4', 3, 0], s5: ['S5', 4, 1], s6: ['S6', 4, -1] },
    {
      A: { out: ['s1', 's2', 's3', 's4', 's5'], back: ['s5', 's4', 's3', 's2', 's1'] },
      B: { out: ['s1', 's2', 's3', 's4', 's6'], back: ['s6', 's4', 's3', 's2', 's1'] },
    },
  )

  it('makes no hub where lines run the same stretch, only where they diverge', () => {
    expect(names(computeHubs({ ...shared, hubMin: 1 }))).toEqual(['S4'])
  })

  it('does not treat the two directions of one line as a change of course', () => {
    const solo = network({ a: ['A', 0, 0], b: ['B', 1, 0], c: ['C', 2, 0] },
      { L: { out: ['a', 'b', 'c'], back: ['c', 'b', 'a'] } })
    expect(computeHubs({ ...solo, hubMin: 5 })).toEqual([])
  })

  it('finds a crossing of two lines that both stop at the station', () => {
    const cross = network(
      { w: ['W', -1, 0], x: ['X', 0, 0], e: ['E', 1, 0], n: ['N', 0, 1], s: ['S', 0, -1] },
      { A: { east: ['w', 'x', 'e'] }, B: { north: ['s', 'x', 'n'] } },
    )
    const hubs = computeHubs({ ...cross, hubMin: 1 })
    expect(names(hubs)).toEqual(['X'])
    expect(hubs[0].lines).toEqual(['A', 'B'])
  })

  it('treats platform nodes of one station as a single station', () => {
    // The back direction uses its own platform at S2, named differently and 400 m away, linked by opposite_ids
    const net = network(
      { s1: ['S1', 0, 0], s2a: ['S2', 1, 0, { A: 's2b' }], s2b: ['S2 other side', 1, 0.4], s3: ['S3', 2, 0], s4: ['S4', 3, 0] },
      { A: { out: ['s1', 's2a', 's3', 's4'], back: ['s4', 's3', 's2b', 's1'] }, B: { out: ['s1', 's2a', 's3', 's4'] } },
    )
    expect(computeHubs({ ...net, hubMin: 1 })).toEqual([])
  })

  it('ignores disabled lines, so hubs that depend on them disappear', () => {
    expect(computeHubs({ ...shared, hubMin: 1, disabledLines: new Set(['B']) })).toEqual([])
  })

  it('merges nearby stations that share no line into one hub, within the hub radius only', () => {
    const near = network(
      { a1: ['A1', 0, 0], a2: ['A2', -1, 0], b1: ['B1', 0.15, 0], b2: ['B2', 1, 0] },
      { A: { out: ['a2', 'a1'] }, B: { out: ['b1', 'b2'] } },
    )
    // 5 min is about 260 m: A1 and B1 are 150 m apart, so one hub with one circle between them
    const hubs = computeHubs({ ...near, hubMin: 5 })
    expect(hubs.length).toEqual(1)
    expect(hubs[0].lines).toEqual(['A', 'B'])
    expect(hubs[0].stops.length).toEqual(2)
    expect(Math.abs(hubs[0].coords[0] - at(0.075, 0)[0]) < 1e-6).toEqual(true)
    // 1 min is about 52 m: too far to link
    expect(computeHubs({ ...near, hubMin: 1 })).toEqual([])
  })

  it('keeps every merged station inside its hub circle, splitting long chains', () => {
    // Six stations 150 m apart, each on its own line (every line also calls at a far-away tail stop)
    const idx = [0, 1, 2, 3, 4, 5]
    const stops = {}
    const lines = {}
    for (const i of idx) {
      stops[`s${i}`] = [`S${i}`, i * 0.15, 0]
      stops[`t${i}`] = [`T${i}`, i * 0.15, 5]
      lines[`L${i}`] = { out: [`s${i}`, `t${i}`] }
    }
    const net = network(stops, lines)
    const hubs = computeHubs({ ...net, hubMin: 5 })
    expect(hubs.length > 1).toEqual(true)
    for (const h of hubs) {
      for (const stop of h.stops) {
        const s = Object.values(net.stopData).find(n => n.name === stop.name)
        const dx = (s.coords[0] - h.coords[0]) * 74200, dy = (s.coords[1] - h.coords[1]) * 111320
        expect(Math.hypot(dx, dy) <= h.radiusM + 1).toEqual(true)
      }
    }
  })

  it('gives each hub the radius of the hub size, and none at 0 minutes', () => {
    const hubs = computeHubs({ ...shared, hubMin: 7 })
    expect(hubs[0].radiusM).toBeCloseTo(walkMetres(7), 6)
    expect(computeHubs({ ...shared, hubMin: 0 })).toEqual([])
  })
})
