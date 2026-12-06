import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import stopData from '../../../public/stop_data.json'
import { createEngine, placesAtStop } from './engine.js'
import { buildPlaces } from '../analysis/places.js'
import { buildStops } from '../analysis/reach.js'
import { breakdownRows, topRows } from '../analysis/breakdown.js'
import { createGrid } from '../analysis/grid.js'
import { distanceM } from '../analysis/geo.js'
import { walkMetres } from '../analysis/units.js'
import { getStopLines } from '../../utils/geo/stopLines.js'

const publicJson = name => JSON.parse(readFileSync(new URL(`../../../public/${name}`, import.meta.url)))
// Lines per stop exactly as the app derives them
const stopLines = getStopLines(stopData,
  publicJson('wiener_linien_stops.geojson'), publicJson('wiener_linien_lines.geojson'))

const square = (num, west, south, size) => ({
  type: 'Feature',
  properties: { districtNum: num },
  geometry: { type: 'Polygon', coordinates: [[[west, south], [west + size, south],
    [west + size, south + size], [west, south + size], [west, south]]] },
})

const baseSettings = {
  sentiment: {}, legend: { pos: true, neg: true, neu: true }, filters: [],
  disabledLines: new Set(), walkMin: 5, timeBudget: 30, cellM: 500, tx: 0, ty: 0,
}

const pin = (id, coords, extra = {}) => ({ id, coords, colorId: 'red', ...extra })
const osmSet = (...pins) => ({ name: 'q', pins })
const osm = (osmId, coords, tags = {}) => ({ id: `op_${osmId}_${Math.random()}`, osmType: 'node', osmId, coords, tags })

// One stop served by three lines, reached after 20, 28 and 35 minutes
const AT = [16.37, 48.2]
const north = metres => [AT[0], AT[1] + metres / 111195]
const oneStop = { S: { coords: AT, routes: [{ line: 'A' }, { line: 'B' }, { line: 'C' }] } }
const oneStopResults = { S: { allOptions: [{ line: 'A', total: 20 }, { line: 'B', total: 28 }, { line: 'C', total: 35 }] } }

function run({ pins = [], sets = [], settings = {}, stopData: data = oneStop, stopResults = oneStopResults, districts = [], originResults }) {
  const engine = createEngine()
  const places = buildPlaces(pins, sets)
  const stops = buildStops(data, null)
  engine.update({ places, stops, stopResults, districts, originResults })
  return { places, stops, result: engine.run({ ...baseSettings, ...settings }) }
}
const ids = (places, indices) => indices.map(i => places[i].id).sort()

describe('per origin', () => {
  it('counts the pins in range of each origin on its own, with the same filters', () => {
    // Origin one reaches S after 20 min (10 left), origin two after 35 min (out of the 30 min budget)
    const originResults = [
      { id: 'one', stopResults: { S: { allOptions: [{ line: 'A', total: 20 }] } } },
      { id: 'two', stopResults: { S: { allOptions: [{ line: 'A', total: 35 }] } } },
    ]
    const { places, result } = run({ pins: [pin(1, north(200)), pin(2, north(5000))], originResults })
    expect(ids(places, result.transmission.byOrigin.one.pins)).toEqual([1])
    expect(result.transmission.byOrigin.two.pins).toEqual([])
  })

  it('has no per-origin counts without Multiple Origins', () => {
    expect(run({ pins: [pin(1, north(200))] }).result.transmission.byOrigin).toEqual({})
  })
})

describe('line credit', () => {
  it('Transmission credits only lines whose own remaining walk covers the pin', () => {
    const { places, result } = run({ pins: [pin(1, north(200))] })
    expect(ids(places, result.transmission.pins)).toEqual([1])
    expect(Object.keys(result.transmission.lines)).toEqual(['A'])
    expect(result.transmission.stopRadius.S).toBeCloseTo(walkMetres(10), 6)
  })

  it('Transportation credits every enabled line at the stop', () => {
    const { result } = run({ pins: [pin(1, north(200))] })
    expect(Object.keys(result.transportation.lines).sort()).toEqual(['A', 'B', 'C'])
  })

  it('a stop leaves both modes when its lines are off', () => {
    const { result } = run({ pins: [pin(1, north(200))], settings: { disabledLines: new Set(['A', 'B', 'C']) } })
    expect(result.transportation.pins).toEqual([])
    expect(result.transportation.stopRadius).toEqual({})
    expect(result.transmission.stopRadius).toEqual({})
  })

  it('no circle for a stop with almost no time left', () => {
    const { result } = run({ settings: { timeBudget: 20 } })
    expect(result.transmission.stopRadius).toEqual({})
  })
})

describe('legend and filters', () => {
  const districts = [square('1', 16.36, 48.19, 0.02)]
  const inside = [16.37, 48.201], outside = [16.4, 48.201]
  const pins = [pin(1, inside, { metadata: { cuisine: 'turkish' } }), pin(2, outside, { metadata: { cuisine: 'turkish;kebab' } })]
  const sets = [osmSet(osm(10, inside, { cuisine: 'thai' }), osm(11, north(100)))]
  const hidePositive = { sentiment: { 1: 1 }, legend: { pos: false, neg: true, neu: true } }

  it('Legend hides saved pins and OSM counts, but never stops', () => {
    const { places, result } = run({ pins, sets, districts, settings: hidePositive })
    expect(ids(places, result.visibleSaved)).toEqual([2])
    expect(result.visibleOsm).toEqual([])
    expect(result.transportation.osm).toEqual([])
    expect(Object.keys(result.transportation.stopRadius)).toEqual(['S'])
    expect(Object.keys(result.transmission.stopRadius)).toEqual(['S'])
  })

  it('pins outside every district count as Neutral', () => {
    const { places, result } = run({ pins, districts, settings: { legend: { pos: true, neg: true, neu: false } } })
    expect(ids(places, result.visibleSaved)).toEqual([])
    const kept = run({ pins, districts, settings: { sentiment: { 1: 1 }, legend: { pos: true, neg: true, neu: false } } })
    expect(ids(kept.places, kept.result.visibleSaved)).toEqual([1])
  })

  it('Filter by applies to saved pins and leaves OSM results alone', () => {
    const { places, result } = run({ pins, sets, districts, settings: { filters: [{ key: 'cuisine', value: 'TURKISH' }] } })
    expect(ids(places, result.visibleSaved)).toEqual([1])
    expect(result.visibleOsm).toHaveLength(2)
  })

  it('counts per district use visible saved pins only', () => {
    const { places, result } = run({ pins, sets, districts })
    expect(Object.keys(result.districts)).toEqual(['1'])
    expect(ids(places, result.districts['1'])).toEqual([1])
  })

  it('an OSM result returned by two queries is counted once', () => {
    const near = north(100)
    const { result } = run({ sets: [osmSet(osm(7, near)), osmSet(osm(7, near))] })
    expect(result.transportation.osm).toHaveLength(1)
  })
})

// Random pins over the real stop network, checked against a direct calculation
describe('against a direct calculation on the real network', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const refs = [...new Set(Object.values(stopData).flatMap(s => (s.routes || []).map(r => r.line)))]
  const stopResults = Object.fromEntries(Object.entries(stopData).map(([id, s]) => [id, {
    allOptions: (s.routes || []).map(r => ({ line: r.line, total: 5 + random() * 50 })),
  }]))
  const pins = Array.from({ length: 400 }, (_, i) => pin(i + 1, [16.25 + random() * 0.25, 48.13 + random() * 0.15], {
    colorId: random() > 0.5 ? 'red' : 'blue',
    metadata: random() > 0.3 ? { kind: `k${Math.floor(random() * 15)}` } : undefined,
  }))
  const engine = createEngine()
  const places = buildPlaces(pins, [])
  const stops = buildStops(stopData, stopLines)
  engine.update({ places, stops, stopResults, districts: [] })

  const cases = [
    { walkMin: 1, timeBudget: 5 }, { walkMin: 5, timeBudget: 30 }, { walkMin: 60, timeBudget: 60 },
    { walkMin: 12, timeBudget: 45, disabledLines: new Set(refs.slice(0, 12)) },
  ]
  for (const overrides of cases) {
    it(JSON.stringify({ ...overrides, disabledLines: overrides.disabledLines?.size }), () => {
      const settings = { ...baseSettings, ...overrides }
      const result = engine.run(settings)
      for (const mode of ['transportation', 'transmission']) {
        const expected = new Set(), lines = {}
        let maxPerStop = 0
        for (const stop of stops) {
          const open = stop.lines.filter(ref => !settings.disabledLines.has(ref))
          const radii = open.map(ref => {
            if (mode === 'transportation') return [ref, walkMetres(settings.walkMin)]
            const times = stopResults[stop.id].allOptions.filter(o => o.line === ref).map(o => o.total)
            return [ref, walkMetres(settings.timeBudget - Math.min(...times))]
          }).filter(([, r]) => mode === 'transportation' || r >= 50)
          if (!radii.length) continue
          const here = new Set()
          places.forEach((place, i) => {
            const d = distanceM(place.coords, stop.coords)
            for (const [ref, r] of radii) {
              if (d > r) continue
              here.add(i); expected.add(i)
              ;(lines[ref] ||= new Set()).add(i)
            }
          })
          maxPerStop = Math.max(maxPerStop, here.size)
          expect(result[mode].stopCounts[stop.id]).toBe(here.size)
          expect(placesAtStop(result, mode, places, stop.id, stop.coords)).toHaveLength(here.size)
        }
        const out = result[mode]
        expect(new Set(out.pins)).toEqual(expected)
        expect(out.pins).toHaveLength(expected.size)
        expect(out.maxPerStop).toBe(maxPerStop)
        expect(Object.keys(out.lines).sort()).toEqual(Object.keys(lines).sort())
        for (const ref in lines) expect(out.lines[ref]).toHaveLength(lines[ref].size)
        // The lines together cover exactly the pins in range
        expect(new Set(Object.values(out.lines).flat())).toEqual(expected)
      }
    })
  }

  it('heatmap cells add up to the visible pins', () => {
    const result = engine.run({ ...baseSettings, cellM: 1000, tx: 0.4, ty: 0.7 })
    expect(result.grid.cells.reduce((n, c) => n + c[2], 0)).toBe(result.visibleSaved.length)
    const grid = createGrid({ cellM: 1000, tx: 0.4, ty: 0.7 })
    const [col, row] = grid.cellOf(places[0].coords)
    const [[west, south], , [east, northEdge]] = grid.ring(col, row)
    expect(places[0].coords[0]).toBeGreaterThanOrEqual(west)
    expect(places[0].coords[0]).toBeLessThan(east)
    expect(places[0].coords[1]).toBeGreaterThanOrEqual(south)
    expect(places[0].coords[1]).toBeLessThan(northEdge)
  })

  it('breakdown rows add up to the count they split, for any metric', () => {
    const result = engine.run(baseSettings)
    for (const metric of [null, 'kind', 'nobody-has-this']) {
      const rows = breakdownRows(places, result.visibleSaved, metric)
      expect(rows.reduce((n, r) => n + r.count, 0)).toBe(result.visibleSaved.length)
    }
    const rows = breakdownRows(places, result.visibleSaved, 'kind')
    expect(rows.at(-1).label).toBe('No Value')
    expect(topRows(rows)).toHaveLength(11)   // ten values plus No Value
    expect(topRows(rows).at(-1).label).toBe('No Value')
  })

  it('reuses the cache without changing results after places change', () => {
    const fresh = createEngine()
    const fewer = buildPlaces(pins.slice(100), [])
    fresh.update({ places: fewer, stops, stopResults, districts: [] })
    engine.update({ places: fewer })
    expect(engine.run(baseSettings)).toEqual(fresh.run(baseSettings))
    engine.update({ places })
  })
})
