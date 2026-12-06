import { describe, it, expect } from 'vitest'
import { cutLines, hopsOf } from './outages.js'
import { computeStopRoutes } from './routes.js'
import { buildNetworkModel } from './network.js'

const at = (x, y) => [16.3 + x / 74.4, 48.2 + y / 111.2]
const stopData = Object.fromEntries(['a', 'b', 'c', 'd'].map((id, i) => [id, {
  name: id.toUpperCase(), coords: at(i, 0), opposite_ids: {}, routes: [{ line: 'L', direction: 'out' }],
}]))
const entry = (id, cum_km) => ({ id, cum_km, snap_dist: 0 })
const lineData = { L: { speed_kmh: 20, directions: { out: ['a', 'b', 'c', 'd'].map((id, i) => entry(id, i)) } } }

describe('cutLines', () => {
  it('returns the data untouched when nothing is down', () => {
    const cut = cutLines({ stopData, lineData }, new Set())
    expect(cut.stopData).toBe(stopData)
    expect(cut.lineData).toBe(lineData)
  })

  it('splits a line where a stop is down and renames the routes after the cut', () => {
    const cut = cutLines({ stopData, lineData }, new Set(['b']))
    expect(Object.keys(cut.stopData)).toEqual(['a', 'c', 'd'])
    expect(Object.keys(cut.lineData.L.directions)).toEqual(['out', 'out#1'])
    expect(cut.lineData.L.directions.out.map(e => e.id)).toEqual(['a'])
    expect(cut.lineData.L.directions['out#1'].map(e => e.id)).toEqual(['c', 'd'])
    expect(cut.stopData.a.routes[0].direction).toBe('out')
    expect(cut.stopData.c.routes[0].direction).toBe('out#1')
  })

  it('stops a ride at the cut: the origin beyond it is no longer reached by that line', () => {
    const origin = at(3, 0)                                  // by d
    const before = computeStopRoutes(stopData, lineData, origin)
    expect(before.a.best.alight_id).toBe('d')
    const cut = cutLines({ stopData, lineData }, new Set(['b']))
    const after = computeStopRoutes(cut.stopData, cut.lineData, origin)
    expect(after.a?.allOptions || []).toEqual([])            // a is on the far side of the cut
    expect(after.c.best.alight_id).toBe('d')
  })
})

describe('network model with stops down', () => {
  it('keeps the station as a node but gives it, and the ride across it, no links', () => {
    const full = buildNetworkModel({ lineData, stopData })
    const down = buildNetworkModel({ lineData, stopData, downStops: new Set(['b']) })
    expect(Object.keys(down.stops)).toEqual(Object.keys(full.stops))
    expect(full.links).toHaveLength(3)
    expect(down.links).toHaveLength(1)                       // only c-d is left
  })
})

describe('network metrics with a stop down', () => {
  it('takes the stop out of the reach and the stops it cuts off out of range', async () => {
    const { networkMetrics } = await import('./networkMetrics.js')
    const settings = { sentiment: {}, legend: { pos: true, neg: true, neu: true }, filters: [], disabledLines: new Set(), walkMin: 5, timeBudget: 30, cellM: 500, tx: 0, ty: 0 }
    const inputs = { places: [], districts: [], stopLines: null, settings, origins: [{ id: 'o', coords: at(3, 0) }], multiOrigin: false }
    const run = down => networkMetrics({ rawData: { stopData, lineData }, inputs, view: { disabledLines: new Set(), downStops: new Set(down), hubsOn: false, hubMin: 0 } })
    const whole = run([]).transmission
    const cut = run(['b']).transmission
    expect(Object.keys(whole.stopRadius).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(Object.keys(cut.stopRadius).sort()).toEqual(['c', 'd'])   // b is down, and a is cut off from the origin
  })
})

describe('hubs across a gap', () => {
  // four stops 0.2 km apart on one line: a and c are about 5 minutes' walk apart
  const near = Object.fromEntries(['a', 'b', 'c', 'd'].map((id, i) => [id, { name: id.toUpperCase(), coords: at(i * 0.2, 0), opposite_ids: {}, routes: [{ line: 'L', direction: 'out' }] }]))
  const run = down => import('./hubs.js').then(({ computeHubs }) => computeHubs({ lineData, stopData: near, hubMin: 10, downStops: new Set(down) }))

  it('has no hub while the line runs through, since both stations share it', async () => {
    expect(await run([])).toEqual([])
  })

  it('links the stations either side of a stop that is down, so a rider can walk across', async () => {
    const hubs = await run(['b'])
    expect(hubs).toHaveLength(1)
    expect(hubs[0].stops.map(s => s.name).sort()).toEqual(['A', 'C'])
    const { buildNetworkModel } = await import('./network.js')
    const model = buildNetworkModel({ lineData, stopData: near, hubs, downStops: new Set(['b']) })
    expect(model.links.some(e => e[3] === 0)).toBe(true)     // a walking link across the gap
  })
})

describe('links that are down', () => {
  const near = Object.fromEntries(['a', 'b', 'c', 'd'].map((id, i) => [id, { name: id.toUpperCase(), coords: at(i * 0.2, 0), opposite_ids: {}, routes: [{ line: 'L', direction: 'out' }] }]))
  const { stops } = buildNetworkModel({ lineData, stopData: near })   // stations 1..4 = A..D
  const hops = hopsOf(lineData, stops, new Set(['2-3-1']))             // B-C is down

  it('names the hops of a link from either station', () => {
    expect([...hops]).toEqual(['b>c'])
  })

  it('splits the line at the hop, with every stop still in service', () => {
    const cut = cutLines({ stopData: near, lineData }, new Set(), hops)
    expect(Object.keys(cut.stopData)).toEqual(['a', 'b', 'c', 'd'])
    expect(cut.lineData.L.directions.out.map(e => e.id)).toEqual(['a', 'b'])
    expect(cut.lineData.L.directions['out#1'].map(e => e.id)).toEqual(['c', 'd'])
  })

  it('drops the transit link and keeps the others', () => {
    const model = buildNetworkModel({ lineData, stopData: near, downHops: hops })
    expect(model.links.filter(e => e[3] === 1).map(e => `${e[0]}-${e[1]}`)).toEqual(['1-2', '3-4'])
  })

  it('is replaced by a walking link when hubs are on, which a click can then take out', async () => {
    const { computeHubs } = await import('./hubs.js')
    const hubs = computeHubs({ lineData, stopData: near, hubMin: 10, downHops: hops })
    expect(hubs.length).toBeGreaterThan(0)
    const model = buildNetworkModel({ lineData, stopData: near, hubs, downHops: hops })
    expect(model.links.some(e => e[0] === 2 && e[1] === 3 && e[3] === 0)).toBe(true)
    const gone = buildNetworkModel({ lineData, stopData: near, hubs, downHops: hops, downWalks: new Set(['2-3']) })
    expect(gone.links.some(e => e[0] === 2 && e[1] === 3)).toBe(false)
    const unlinked = computeHubs({ lineData, stopData: near, hubMin: 10, downHops: hops, unlinked: [['b', 'c']] })
    expect(unlinked.some(h => h.stops.map(x => x.name).sort().join() === 'B,C')).toBe(false)
  })
})
