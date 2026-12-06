// The metrics engine. Every count in the app comes from one run of this, so the
// figures always agree with each other and with the pins on the map.
//
//   places ──> visible places ──┬─> total, per district, per heatmap cell
//              (visibility.js)  │
//   stops ──> reach ────────────┴─> in range, per stop, per line
//             (reach.js)
//
// Results are lists of indices into `places`. Splitting them by the Breakdown
// Metric happens afterwards (breakdown.js), so changing it recalculates nothing.
//
// This file is pure (no React, DOM or Mapbox) and normally runs in a Web Worker.

import { createDistrictLookup, distanceM } from '../analysis/geo.js'
import { isVisible } from '../analysis/visibility.js'
import { transportationReach, transmissionReach } from '../analysis/reach.js'
import { createGrid } from '../analysis/grid.js'
import { MAX_RANGE_MIN, walkMetres } from '../analysis/units.js'

const NEARBY_LIMIT_M = walkMetres(MAX_RANGE_MIN)

// lineRadius: { line: { stopId: metres } }, the walk that counts at each stop of a line
const emptyMode = () => ({ pins: [], osm: [], stopRadius: {}, stopCounts: {}, maxPerStop: 0, lines: {}, lineRadius: {} })

export const EMPTY_RESULT = Object.freeze({
  visibleSaved: [], visibleOsm: [], districts: {}, grid: { cells: [], max: 0 },
  transportation: emptyMode(), transmission: { ...emptyMode(), byOrigin: {} },
})

// For each place: its district and every stop within the farthest walk the
// sliders allow. This is the expensive step, so it is cached by position.
function locate(coords, stops, districtOf) {
  const indices = [], distances = []
  const latPad = NEARBY_LIMIT_M / 110000
  const lngPad = NEARBY_LIMIT_M / 72000
  for (let i = 0; i < stops.length; i++) {
    const at = stops[i].coords
    if (Math.abs(at[1] - coords[1]) > latPad || Math.abs(at[0] - coords[0]) > lngPad) continue
    const d = distanceM(coords, at)
    if (d > NEARBY_LIMIT_M) continue
    indices.push(i)
    distances.push(d)
  }
  return { district: districtOf(coords), stops: Uint16Array.from(indices), distances: Float64Array.from(distances) }
}

// Match visible places against one mode's reach
function inRange(reach, stops, near, visibleSaved, visibleOsm) {
  const out = emptyMode()
  const counts = new Int32Array(stops.length)
  const lastOnLine = {}   // line -> last place added, so a place is listed once per line
  for (const p of visibleSaved) {
    const { stops: ids, distances } = near[p]
    let hit = false
    for (let k = 0; k < ids.length; k++) {
      const s = ids[k], d = distances[k]
      if (d > reach.radius[s] || reach.radius[s] === 0) continue
      hit = true
      counts[s]++
      for (const { ref, radiusM } of reach.lines[s]) {
        if (d > radiusM || lastOnLine[ref] === p) continue
        lastOnLine[ref] = p
        ;(out.lines[ref] ||= []).push(p)
      }
    }
    if (hit) out.pins.push(p)
  }
  out.osm = visibleOsm.filter(p => {
    const { stops: ids, distances } = near[p]
    for (let k = 0; k < ids.length; k++) {
      const radius = reach.radius[ids[k]]
      if (radius > 0 && distances[k] <= radius) return true
    }
    return false
  })
  stops.forEach(({ id }, s) => {
    if (reach.radius[s] === 0) return
    out.stopRadius[id] = reach.radius[s]
    for (const { ref, radiusM } of reach.lines[s]) (out.lineRadius[ref] ||= {})[id] = radiusM
    out.stopCounts[id] = counts[s]
    if (counts[s] > out.maxPerStop) out.maxPerStop = counts[s]
  })
  return out
}

export function createEngine() {
  let places = [], stops = [], stopResults = null
  let originResults = null   // Multiple Origins: [{ id, stopResults }], one entry per origin
  let districtOf = createDistrictLookup([])
  let cache = new Map()   // "lng,lat" -> locate() result

  return {
    // patch: any of { places, districts, stops, stopResults } that changed
    update(patch) {
      if (patch.districts) { districtOf = createDistrictLookup(patch.districts); cache = new Map() }
      if (patch.stops) { stops = patch.stops; cache = new Map() }
      if (patch.stopResults !== undefined) stopResults = patch.stopResults
      if (patch.originResults !== undefined) originResults = patch.originResults
      if (patch.places) places = patch.places
    },

    // settings: { sentiment, legend, filters, disabledLines, walkMin, timeBudget, cellM, tx, ty }
    run(settings) {
      const kept = new Map()
      const near = places.map(({ coords }) => {
        const key = `${coords[0]},${coords[1]}`
        const entry = kept.get(key) || cache.get(key) || locate(coords, stops, districtOf)
        kept.set(key, entry)
        return entry
      })
      cache = kept   // drops positions that no longer exist

      const grid = createGrid(settings)
      const cells = new Map()
      const visibleSaved = [], visibleOsm = [], districts = {}
      places.forEach((place, i) => {
        const { district } = near[i]
        if (!isVisible(place, district, settings)) return
        if (place.source !== 'saved') { visibleOsm.push(i); return }
        visibleSaved.push(i)
        if (district) (districts[district] ||= []).push(i)
        const [col, row] = grid.cellOf(place.coords)
        const key = `${col},${row}`
        const cell = cells.get(key)
        if (cell) cell[2]++
        else cells.set(key, [col, row, 1])
      })
      const cellList = [...cells.values()]

      const { disabledLines, walkMin, timeBudget } = settings
      return {
        visibleSaved,
        visibleOsm,
        districts,
        grid: { cells: cellList, max: cellList.reduce((max, c) => Math.max(max, c[2]), 0) },
        transportation: inRange(transportationReach(stops, disabledLines, walkMin),
          stops, near, visibleSaved, visibleOsm),
        transmission: {
          ...inRange(transmissionReach(stops, stopResults, disabledLines, timeBudget),
            stops, near, visibleSaved, visibleOsm),
          // The same count for each origin on its own (same filters): { originId: { pins, osm } }
          byOrigin: Object.fromEntries((originResults || []).map(({ id, stopResults: own }) => {
            const { pins, osm } = inRange(transmissionReach(stops, own, disabledLines, timeBudget),
              stops, near, visibleSaved, visibleOsm)
            return [id, { pins, osm }]
          })),
        },
      }
    },
  }
}

// The saved pins behind one stop's count, for its popup
export function placesAtStop(result, mode, places, stopId, stopCoords) {
  const radius = result[mode].stopRadius[stopId]
  if (!radius || !stopCoords) return []
  return result.visibleSaved.filter(i => distanceM(places[i].coords, stopCoords) <= radius)
}
