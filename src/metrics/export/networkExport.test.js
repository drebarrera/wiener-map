import { describe, it, expect } from 'vitest'
import { buildNetworkExport } from './networkExport.js'

// Four stations in a line 1-2-3 (rides) with 4 joined to 3 by a walk
const model = {
  stops: { 1: [{ id: 'a', name: 'A' }], 2: [{ id: 'b', name: 'B' }], 3: [{ id: 'c', name: 'C' }], 4: [{ id: 'd', name: 'D' }] },
  links: [[1, 2, 2, 1], [2, 3, 3, 1], [3, 4, 4, 0]],
}
const places = [
  { source: 'saved', colorId: 'red', fields: { type: 'cafe' } },
  { source: 'saved', colorId: 'red', fields: { type: 'bar' } },
  { source: 'saved', colorId: 'blue', fields: { type: 'cafe' } },
]
const base = {
  mode: 'transmission', keys: ['type'], places, visible: [0, 1, 2], model,
  lngLat: { 1: [16.1, 48.1], 2: [16.2, 48.1], 3: [16.3, 48.1], 4: [16.4, 48.1] },
  linesOf: { 1: ['U1'], 2: ['U1'], 3: ['U1'], 4: [] },
  stopPins: { a: [0], b: [0, 1], c: [2] }, stopRadius: { a: 100, b: 200, c: 0 },
  hubsOn: true, hubMin: 5, hubSizeMin: 5, lineRefs: ['U1', 'U2'], disabledLines: new Set(['U2']),
  communities: [{ n: 1, tag: 'A', ids: ['1', '2', '3', '4'] }],
  origins: [{ label: 'Origin', coords: [16.1, 48.1], start: { id: '1', metres: 60 }, routes: [
    { line: 'U1', direction: 'out', stopId: 'a', walkMin: 1, metres: 60 },      // station 1, nothing is faster
    { line: 'U2', direction: 'out', stopId: 'c', walkMin: 9, metres: 600 },     // station 3: riding from 1 takes 1 + 2 + 3 = 6 min
    { line: 'U3', direction: 'in', stopId: 'd', walkMin: 5, metres: 300 },      // station 4: via 3 would be 6 + 4 = 10, so walking wins
  ] }],
  settings: { timeBudget: 30, legend: {}, sentiment: {}, filters: [] }, accessKind: 'reach', exportedAt: 'now',
}

describe('buildNetworkExport', () => {
  const out = buildNetworkExport(base)
  it('lists every onboarding station, leaving out those reached sooner by riding on', () => {
    const o = out.origins[0]
    expect(o.closestStation).toMatchObject({ id: 1, name: 'A', distanceM: 60 })
    expect(o.onboardingStations.map(s => s.id)).toEqual([1, 4])
    expect(o.onboardingStations[0].routes).toEqual([{ line: 'U1', direction: 'out' }])
    expect(o.onboardingExcluded).toEqual([expect.objectContaining({ id: 3, directWalkMin: 9, fasterViaMin: 6 })])
  })
  it('writes the settings', () => {
    expect(out.settings.transitHubs).toEqual({ on: true, sizeMin: 5, defaultSizeMin: 5 })
    expect(out.settings.linesEnabled).toEqual(['U1'])
    expect(out.settings.linesOff).toEqual(['U2'])
  })
  it('keeps the network model as the Export Summary has it', () => {
    expect(out.networkModel).toEqual({ hubSizeMin: 5, walkingLinks: true, nodeCount: 4, idToStops: model.stops, links: model.links })
  })
  it('counts stations, links and degrees', () => {
    expect(out.networkStats).toMatchObject({ stations: 4, transitLinks: 2, walkingLinks: 1, stationsDisconnected: 0, degreeBreakdown: { 1: 2, 2: 2 }, averageDegree: 1.5 })
  })
  it('gives betweenness per station and per link', () => {
    expect(out.stations.nodeBetweenness).toEqual([0, 2, 2, 0])
    expect(out.links.linkBetweenness).toHaveLength(3)
  })
  it('breaks the pins per station down by the chosen key, in the same order as the names', () => {
    expect(out.stations.names).toEqual(['A', 'B', 'C', 'D'])
    expect(out.stations.pinsInRange.total).toEqual([1, 2, 1, 0])
    expect(out.stations.pinsInRange.type).toEqual({ bar: [0, 1, 0, 0], cafe: [1, 1, 1, 0] })
  })
  it('lists the communities with the same breakdown, and the stations accessible', () => {
    expect(out.communities.names).toEqual(['A'])
    expect(out.communities.stationsAccessible).toEqual([2])
    expect(out.communities.pinsInRange.total).toEqual([3])
    expect(out.communities.pinsInRange.type).toEqual({ bar: [1], cafe: [2] })
    expect(out.communities.averageWeightMin).toEqual([3])
  })
  it('records stations and links that are down', () => {
    const o = buildNetworkExport({ ...base, down: new Set(['2']), downLinks: new Set(['3-4-0']) })
    expect(o.settings.stationsDown).toEqual([{ id: 2, name: 'B' }])
    expect(o.settings.linksDown[0]).toMatchObject({ from: 3, to: 4, type: 'walking' })
    expect(o.stations.inService).toEqual([true, false, true, true])
  })
  it('leaves out origins and flow outside Transmission', () => {
    const o = buildNetworkExport({ ...base, mode: 'transportation', origins: [], accessKind: null })
    expect(o.origins).toBeUndefined()
    expect(o.stations.inDegree).toBeUndefined()
    expect(o.settings.walkRadiusMin).toBeUndefined()
  })
})
