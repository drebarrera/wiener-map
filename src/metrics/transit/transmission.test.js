import { describe, it, expect } from 'vitest'
import { extendThroughHubs, combineOrigins } from './transmission.js'
import { computeStopRoutes } from './routes.js'
import { computeHubs } from './hubs.js'
import { rideMinutes, walkMinutes } from '../analysis/units.js'
import { distanceM } from '../analysis/geo.js'

// Stops sit on a flat grid: x in km east, y in km north of a Vienna origin
const at = (x, y) => [16.3 + x / 74.4, 48.2 + y / 111.2]
const ORIGIN = at(0, 0)
const SPEED = 20

function network(stops, lines) {
  const stopData = Object.fromEntries(Object.entries(stops).map(([id, [name, x, y]]) =>
    [id, { name, coords: at(x, y), opposite_ids: {}, routes: [] }]))
  const lineData = {}
  for (const [ref, dirs] of Object.entries(lines)) {
    lineData[ref] = { route_type: 'tram', speed_kmh: SPEED, directions: {} }
    for (const [to, ids] of Object.entries(dirs)) {
      let cum = 0
      lineData[ref].directions[to] = ids.map((id, i) => {
        if (i) cum += distanceM(stopData[ids[i - 1]].coords, stopData[id].coords) / 1000
        stopData[id].routes.push({ line: ref, direction: to })
        return { id, cum_km: cum, snap_dist: 0 }
      })
    }
  }
  return { stopData, lineData }
}

// A runs west to the origin. B crosses A at the Hub (two platforms 55 m apart) and never goes near the origin.
//   a1 (origin) -- a2 -- h1 (Hub, A)           b0 ---- hb (Hub, B) ---- b2      B runs south to north at x = 2
const net = () => network(
  { a1: ['A1', 0, 0], a2: ['A2', 1, 0], h1: ['Hub', 2, 0], b0: ['B0', 2, -2], hb: ['Hub', 2, 0.05], b2: ['B2', 2, 2] },
  { A: { west: ['h1', 'a2', 'a1'] }, B: { north: ['b0', 'hb', 'b2'] } },
)
const run = (n, { hubMin = 2, disabledLines = new Set(), maxMin = 60 } = {}) => {
  const base = computeStopRoutes(n.stopData, n.lineData, ORIGIN)
  const hubs = computeHubs({ ...n, hubMin, disabledLines })
  return { base, hubs, out: extendThroughHubs({ stopResults: base, ...n, hubs, disabledLines, origin: ORIGIN, maxMin }) }
}

describe('extendThroughHubs', () => {
  it('returns the input when there are no hubs', () => {
    const n = net()
    const base = computeStopRoutes(n.stopData, n.lineData, ORIGIN)
    expect(extendThroughHubs({ stopResults: base, ...n, hubs: [], origin: ORIGIN }) === base).toEqual(true)
  })

  it('reaches a stop on another line through a hub, counting ride, platform walk and the second ride', () => {
    const n = net()
    const { base, out } = run(n)
    expect(base.b0).toEqual(undefined)              // B alone never gets near the origin
    const option = out.b0.best
    expect(option.legs.map(l => l.line)).toEqual(['B', 'A'])
    expect(option.transfers).toEqual(1)
    const expected = rideMinutes(2.05, SPEED)
      + walkMinutes(distanceM(n.stopData.hb.coords, n.stopData.h1.coords))
      + base.h1.best.total
    expect(Math.abs(option.total - expected) < 0.25).toEqual(true)
  })

  it('keeps single-line results unchanged', () => {
    const { base, out } = run(net())
    expect(out.a2.best.total).toEqual(base.a2.best.total)
    expect(out.a2.best.transfers).toEqual(0)
  })

  it('does not ride a line past the hub the wrong way', () => {
    const { out } = run(net())
    expect(out.b2).toEqual(undefined)               // B leaves the hub heading north, away from A's stops
  })

  it('offers no change where there is no hub', () => {
    const n = net()
    const base = computeStopRoutes(n.stopData, n.lineData, ORIGIN)
    const out = extendThroughHubs({ stopResults: base, ...n, hubs: [{ nodeIds: [], lines: [] }], origin: ORIGIN })
    expect(out.b0).toEqual(undefined)
  })

  it('never rides a toggled-off line', () => {
    const { out } = run(net(), { disabledLines: new Set(['A']) })
    expect(out.b0).toEqual(undefined)
  })

  it('stops at the time budget', () => {
    const { out } = run(net(), { maxMin: 5 })
    expect(out.b0).toEqual(undefined)
  })

  it('does not change to a line that carries on exactly like the one you are on', () => {
    // B2 runs the same stretch as A from the hub (hb2, a2b, a1b), so changing from B2 to A gains nothing
    const n = network(
      { a1: ['A1', 0, 0], a2: ['A2', 1, 0], h1: ['Hub', 2, 0], c0: ['C0', 4, 0], hb: ['Hub', 2, 0.05], a2b: ['A2', 1, 0.05], a1b: ['A1', 0, 0.05] },
      { A: { west: ['h1', 'a2', 'a1'] }, B2: { west: ['c0', 'hb', 'a2b', 'a1b'] }, D: { north: ['hb', 'c0'] } },
    )
    const { out } = run(n)
    for (const option of out.c0.allOptions) expect(option.transfers).toEqual(0)
  })

  it('never uses a line twice in one journey', () => {
    // Two lines cross twice: a journey may not leave line B and come back to it
    const n = network(
      { a1: ['A1', 0, 0], a2: ['A2', 1, 0], h1: ['Hub', 2, 0], b0: ['B0', 2, -2], hb: ['Hub', 2, 0.05], b2: ['B2', 2, 2],
        a3: ['A3', 3, 0], h2: ['Hub 2', 3, 0.1], b3: ['B3', 3, 0.15] },
      { A: { west: ['a3', 'h1', 'a2', 'a1'] }, B: { north: ['b0', 'hb', 'b2'], south: ['b3', 'h2'] } },
    )
    const { out } = run(n)
    for (const result of Object.values(out)) for (const option of result.allOptions) {
      const lines = (option.legs || []).map(l => l.line)
      expect(new Set(lines).size).toEqual(lines.length)
    }
  })

  it('only sprawls outwards: no journey doubles back toward the origin', () => {
    // B0 lies on the near side: riding B south to the hub, away from A's stops, then back is a loop
    const n = network(
      { a1: ['A1', 0, 0], a2: ['A2', 1, 0], h1: ['Hub', 2, 0], hb: ['Hub', 2, 0.05], bfar: ['Far', 2, -3], bnear: ['Near', 0.5, 0.05] },
      { A: { west: ['h1', 'a2', 'a1'] }, B: { south: ['bnear', 'hb', 'bfar'] } },
    )
    const { out } = run(n)
    expect(out.bnear.best.transfers).toEqual(0)   // closer to the origin than the hub: it only walks, never loops via the hub
    const origin = ORIGIN
    for (const result of Object.values(out)) for (const option of result.allOptions) {
      let farthest = 0
      for (const leg of [...(option.legs || [])].reverse()) {
        const d = distanceM(n.stopData[leg.board].coords, origin)
        expect(d >= farthest).toEqual(true)
        farthest = d
      }
    }
  })

  it('takes the nearest of several origins per line', () => {
    const n = net()
    const near = computeStopRoutes(n.stopData, n.lineData, ORIGIN)
    const far = computeStopRoutes(n.stopData, n.lineData, at(0, 0.4))
    const both = combineOrigins([near, far])
    expect(both.a2.best.total).toEqual(Math.min(near.a2.best.total, far.a2.best.total))
    expect(Object.keys(both).sort()).toEqual([...new Set([...Object.keys(near), ...Object.keys(far)])].sort())
  })

  it('treats a stop as outwards from the nearest of several origins', () => {
    const n = net()
    const base = combineOrigins([computeStopRoutes(n.stopData, n.lineData, ORIGIN)])
    const hubs = computeHubs({ ...n, hubMin: 2 })
    const one = extendThroughHubs({ stopResults: base, ...n, hubs, origin: ORIGIN })
    const many = extendThroughHubs({ stopResults: base, ...n, hubs, origin: [ORIGIN, at(8, 8)] })
    expect(many.b0.best.legs.map(l => l.line)).toEqual(one.b0.best.legs.map(l => l.line))
  })
})
