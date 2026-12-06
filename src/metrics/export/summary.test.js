import { describe, it, expect } from 'vitest'
import { buildSummary, summaryOptions } from './summary.js'
import { buildPlaces } from '../analysis/places.js'
import { MAP_MODES } from '../../config/constants.js'

const at = metres => [16.37, 48.2 + metres / 111195]
// Two platforms named B on line U9 (one per direction), 20 m apart
const stopData = {
  a: { name: 'A', coords: at(0) },
  b1: { name: 'B', coords: at(1000) },
  b2: { name: 'B', coords: at(1020) },
  c: { name: 'C', coords: at(5000) },
}
const lineData = {
  U9: { directions: { Out: [{ id: 'a' }, { id: 'b1' }, { id: 'c' }], Back: [{ id: 'c' }, { id: 'b2' }, { id: 'a' }] } },
  U8: { directions: { Out: [{ id: 'a' }] } },
}
// pin 0 near A, pin 1 near B1 only, pin 2 near B2 only, pin 3 far
const pins = [
  { id: 1, coords: at(10), colorId: 'red', metadata: { kind: 'x' } },
  { id: 2, coords: at(960), colorId: 'red', metadata: { kind: 'y' } },
  { id: 3, coords: at(1080), colorId: 'blue' },
  { id: 4, coords: at(3000), colorId: 'blue', metadata: { kind: 'x' } },
]
const places = buildPlaces(pins, [])
const inRange = {
  pins: [0, 1, 2], osm: [], stopRadius: { a: 100, b1: 100, b2: 100 },
  stopCounts: { a: 1, b1: 1, b2: 1 }, maxPerStop: 1, lines: { U9: [0, 1, 2] },
  lineRadius: { U9: { a: 100, b1: 100, b2: 100 } },
}
const snapshot = {
  inputs: { places, settings: {
    sentiment: {}, legend: { pos: true, neg: true, neu: true }, filters: [], disabledLines: new Set(['U8']),
    walkMin: 5, timeBudget: 30, cellM: 500, tx: 0, ty: 0,
  } },
  result: { visibleSaved: [0, 1, 2, 3], visibleOsm: [], districts: { 1: [0, 1] }, grid: { cells: [[0, 0, 3], [1, 0, 1]], max: 3 },
    transportation: inRange, transmission: inRange },
}
const base = {
  snapshot, lineData, stopData, mapMode: MAP_MODES.TRANSPORTATION, heatmapOn: true, heatmapOpacity: 0.3,
  dest: { label: 'x', coords: [0, 0] }, keys: ['kind'],
}
const ALL = summaryOptions(MAP_MODES.TRANSPORTATION, true).map(o => o.id)

describe('summaryOptions', () => {
  it('offers only the metrics of the mode, and heatmap ones only with the heatmap on', () => {
    expect(summaryOptions(MAP_MODES.MAP, false).map(o => o.id)).toEqual(['totalPins', 'perDistrict'])
    expect(summaryOptions(MAP_MODES.MAP, true).map(o => o.id)).toContain('maxPerCell')
    expect(summaryOptions(MAP_MODES.TRANSMISSION, false).map(o => o.id)).toContain('stopsInRange')
    expect(summaryOptions(MAP_MODES.TRANSPORTATION, false).map(o => o.id)).not.toContain('maxPerStop')
  })
})

describe('buildSummary', async () => {
  const out = await buildSummary({ ...base, metrics: ALL })

  it('breaks totals down by metadata key, with No Value', () => {
    expect(out.totalPins.total).toBe(4)
    expect(out.totalPins.kind).toEqual({ x: 2, y: 1, 'No Value': 1 })
  })

  it('lists stations once per line: both platforms of B are one station', () => {
    const u9 = out.perLineStation.U9
    expect(u9.names).toEqual(['A', 'B', 'C'])
    // B counts pins within range of either platform: pins 1 and 2 (and 3 is beyond both)
    expect(u9.total).toEqual([1, 2, 0])
    expect(u9.measured).toEqual([true, true, false])
    expect(u9.kind.x).toEqual([1, 0, 0])
    expect(u9.kind.y).toEqual([0, 1, 0])
    expect(u9.kind['No Value']).toEqual([0, 1, 0])
    expect([u9.max, u9.min, u9.mean, u9.median]).toEqual([2, 1, 1.5, 1.5])
  })

  it('leaves lines toggled off unmeasured and out of the statistics', () => {
    expect(out.perLineStation.U8).toBeUndefined()
    expect(out.perLine.names).toEqual(['U8', 'U9'])
    expect(out.perLine.measured).toEqual([false, true])
    expect(out.perLine.max).toBe(3)
  })

  it('writes the settings of the mode and the heatmap', async () => {
    expect(out.settings.walkRadiusMin).toBe(5)
    expect(out.settings.timeBudgetMin).toBeUndefined()
    expect(out.settings.linesOff).toEqual(['U8'])
    expect(out.settings.heatmap.on).toBe(true)
    expect(out.maxPerCell).toBeUndefined()   // a Map-mode metric
    const map = await buildSummary({ ...base, mapMode: MAP_MODES.MAP, metrics: ['maxPerCell', 'perLine'] })
    expect(map.maxPerCell).toMatchObject({ occupiedCells: 2, max: 3, min: 1, mean: 2 })
    expect(map.perLine).toBeUndefined()
    expect(map.settings.heatmap).toMatchObject({ on: true, cellSizeM: 500 })
  })

  it('with no metadata keys, writes totals and lists but no breakdowns', async () => {
    const none = await buildSummary({ ...base, keys: [], metrics: ['totalPins', 'perLine'] })
    expect(none.settings.metadataKeys).toEqual([])
    expect(Object.keys(none.totalPins)).toEqual(['total'])
    expect(Object.keys(none.perLine)).toEqual(['names', 'total', 'measured', 'mean', 'median', 'max', 'min'])
  })

  it('writes only the metrics asked for, and no OSM figures', async () => {
    const one = await buildSummary({ ...base, metrics: ['totalPins'] })
    expect(Object.keys(one)).toEqual(['settings', 'totalPins'])
    expect(JSON.stringify(out)).not.toMatch(/osm/i)
  })

  it('Multiple Origins: lists the origins and breaks pins in range down per origin as well as together', async () => {
    const transmission = { ...inRange, byOrigin: { p1: { pins: [0, 1], osm: [] }, p2: { pins: [1, 2], osm: [] } } }
    const multi = await buildSummary({
      ...base, mapMode: MAP_MODES.TRANSMISSION, metrics: ['pinsInRange'],
      snapshot: { ...snapshot, result: { ...snapshot.result, transmission } },
      origins: [{ id: 'p1', label: 'First', coords: [1, 2] }, { id: 'p2', label: 'Second', coords: [3, 4] }],
    })
    expect(multi.settings.multipleOrigins).toBe(true)
    expect(multi.settings.origin).toBeUndefined()
    expect(multi.settings.origins.map(o => o.label)).toEqual(['First', 'Second'])
    expect(multi.pinsInRange.total).toBe(3)
    expect(multi.pinsInRange.perOrigin.map(o => [o.origin, o.total])).toEqual([['First', 2], ['Second', 2]])
    expect(multi.pinsInRange.perOrigin[0].kind).toEqual({ x: 1, y: 1 })
  })
})
