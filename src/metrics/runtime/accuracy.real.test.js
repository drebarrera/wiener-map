// Counts checked against a plain brute-force calculation on the real stop network
// and district shapes. The brute force shares no code with the engine: its own
// distance formula, its own point-in-polygon test, its own radius rules.
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import stopData from '../../../public/stop_data.json'
import { createEngine } from './engine.js'
import { buildPlaces } from '../analysis/places.js'
import { buildStops } from '../analysis/reach.js'
import { combineOrigins } from '../transit/transmission.js'
import { getStopLines } from '../../utils/geo/stopLines.js'

const pj = n => JSON.parse(readFileSync(new URL(`../../../public/${n}`, import.meta.url)))
const stopLines = getStopLines(stopData, pj('wiener_linien_stops.geojson'), pj('wiener_linien_lines.geojson'))
const districts = pj('vienna_districts.geojson').features
  .filter(f => /Polygon/.test(f.geometry.type) && f.properties.ref)   // the file also holds a line and a point
  .map(f => ({ ...f, properties: { ...f.properties, districtNum: String(f.properties.ref) } }))

// ── Brute force ────────────────────────────────────────────────────────────────
const R = 6371008.8
const rad = x => x * Math.PI / 180
function meters(a, b) {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const walkM = min => (min / 60) * (4.5 / 1.2 / 1.2) * 1000   // 4.5 km/h less the two 1.2 safety factors
const inRing = (pt, ring) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const inPolygon = (pt, geom) => {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates
  return polys.some(([outer, ...holes]) => inRing(pt, outer) && !holes.some(h => inRing(pt, h)))
}
const districtOf = pt => districts.find(f => inPolygon(pt, f.geometry))?.properties.districtNum ?? null

let seed = 11
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pins = Array.from({ length: 3000 }, (_, i) => ({
  id: i + 1, coords: [16.18 + random() * 0.4, 48.11 + random() * 0.22], colorId: 'red',
}))
const places = buildPlaces(pins, [])
const stopList = Object.entries(stopData).filter(([, s]) => s.coords).map(([id, s]) => ({ id, coords: s.coords }))
const linesOf = id => stopLines[id] || [...new Set((stopData[id].routes || []).map(r => r.line))]

const legendAll = { pos: true, neg: true, neu: true }
const mkSettings = over => ({ sentiment: {}, legend: legendAll, filters: [], disabledLines: new Set(), walkMin: 8, timeBudget: 40, cellM: 500, tx: 0, ty: 0, ...over })

// Pins that sit within 1 cm of a circle edge could go either way on rounding: left out of the comparison
function expectedIn(radiusByStop, visible) {
  const hit = new Set(), edge = new Set()
  for (const p of visible) {
    for (const [id, r] of radiusByStop) {
      const d = meters(places[p].coords, stopData[id].coords)
      if (Math.abs(d - r) < 0.01) edge.add(p)
      if (d <= r) { hit.add(p); break }
    }
  }
  return { hit, edge }
}
function visibleOf(settings) {
  return places.map((_, i) => i).filter(i => {
    const d = districtOf(places[i].coords)
    const v = d ? settings.sentiment[d] ?? 0 : 0
    return v === 1 ? settings.legend.pos : v === -1 ? settings.legend.neg : settings.legend.neu
  })
}
function compare(label, got, { hit, edge }) {
  const gotSet = new Set(got)
  const wrong = [...new Set([...hit, ...gotSet])].filter(p => !edge.has(p) && hit.has(p) !== gotSet.has(p))
  expect([label, wrong.length]).toEqual([label, 0])
}

function engineFor(stopResults, originResults) {
  const engine = createEngine()
  engine.update({ places, stops: buildStops(stopData, stopLines), stopResults, districts, originResults })
  return engine
}

describe('districts and legend', () => {
  const sentiment = {}
  districts.forEach((f, i) => { sentiment[f.properties.districtNum] = [1, 0, -1][i % 3] })
  for (const legend of [legendAll, { pos: true, neg: false, neu: true }, { pos: false, neg: true, neu: false }]) {
    it(`counts per district and visibility for legend ${JSON.stringify(legend)}`, () => {
      const settings = mkSettings({ sentiment, legend })
      const result = engineFor(null).run(settings)
      const visible = new Set(visibleOf(settings))
      expect(new Set(result.visibleSaved)).toEqual(visible)
      const expected = {}
      for (const p of visible) { const d = districtOf(places[p].coords); if (d) (expected[d] ||= []).push(p) }
      expect(Object.fromEntries(Object.entries(result.districts).map(([k, v]) => [k, v.length])))
        .toEqual(Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, v.length])))
      // every pin sits in exactly one grid cell
      expect(result.grid.cells.reduce((sum, c) => sum + c[2], 0)).toBe(visible.size)
    })
  }
})

describe('Transportation', () => {
  const cases = [
    { walkMin: 3, disabledLines: new Set() },
    { walkMin: 8, disabledLines: new Set(['U1', 'U3', '2', '5']) },
    { walkMin: 20, disabledLines: new Set(['U1', 'U2', 'U3', 'U4', 'U6']) },
  ]
  for (const c of cases) {
    it(`walk ${c.walkMin} min, ${c.disabledLines.size} lines off`, () => {
      const settings = mkSettings(c)
      const result = engineFor(null).run(settings)
      const visible = visibleOf(settings)
      const radius = new Map(stopList
        .filter(s => { const l = linesOf(s.id); return !(l.length > 0 && l.every(ref => c.disabledLines.has(ref))) })
        .map(s => [s.id, walkM(c.walkMin)]))
      compare('pins', result.transportation.pins, expectedIn(radius, visible))
      // stops with their own circle and the pins in each
      expect(new Set(Object.keys(result.transportation.stopRadius))).toEqual(new Set(radius.keys()))
      let worst = 0
      for (const [id, r] of radius) {
        const want = visible.filter(p => meters(places[p].coords, stopData[id].coords) <= r).length
        worst = Math.max(worst, Math.abs(want - result.transportation.stopCounts[id]))
      }
      expect(worst).toBe(0)
    })
  }
})

describe('Transmission', () => {
  // A trip time for every line at every stop; the same fixture serves each origin
  const optionsFor = (shift) => Object.fromEntries(stopList.map(({ id }) => [id, {
    allOptions: linesOf(id).map(line => ({ line, total: Math.max(1, 3 + shift + ((id.length * 7 + line.length * 13 + Number(id.replace(/\D/g, '').slice(-3) || 0)) % 45)) })),
  }]))
  function radiusFrom(stopResults, disabledLines, budget) {
    const out = new Map()
    for (const { id } of stopList) {
      const totals = (stopResults[id]?.allOptions || []).filter(o => !disabledLines.has(o.line)).map(o => o.total)
      if (!totals.length) continue
      const r = walkM(budget - Math.min(...totals))
      if (r >= 50) out.set(id, r)
    }
    return out
  }

  for (const budget of [25, 45]) {
    it(`budget ${budget} min, circles from the leftover walking time`, () => {
      const settings = mkSettings({ timeBudget: budget, disabledLines: new Set(['U4', '49']) })
      const stopResults = optionsFor(0)
      const result = engineFor(stopResults).run(settings)
      const radius = radiusFrom(stopResults, settings.disabledLines, budget)
      compare('pins', result.transmission.pins, expectedIn(radius, visibleOf(settings)))
      expect(new Set(Object.keys(result.transmission.stopRadius))).toEqual(new Set(radius.keys()))
      for (const [id, r] of radius) expect(result.transmission.stopRadius[id]).toBeCloseTo(r, 6)
    })
  }

  it('Multiple Origins: each origin on its own, and all of them together', () => {
    const settings = mkSettings({ timeBudget: 35 })
    const a = optionsFor(0), b = optionsFor(9)
    const combined = combineOrigins([a, b])
    const result = engineFor(combined, [{ id: 'a', stopResults: a }, { id: 'b', stopResults: b }]).run(settings)
    const visible = visibleOf(settings)
    const forA = expectedIn(radiusFrom(a, settings.disabledLines, 35), visible)
    const forB = expectedIn(radiusFrom(b, settings.disabledLines, 35), visible)
    compare('origin a', result.transmission.byOrigin.a.pins, forA)
    compare('origin b', result.transmission.byOrigin.b.pins, forB)
    // together = every pin reached from either origin
    compare('together', result.transmission.pins, { hit: new Set([...forA.hit, ...forB.hit]), edge: new Set([...forA.edge, ...forB.edge]) })
  })
})
