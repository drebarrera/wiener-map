// Export Summary: the app's metrics as one JSON object, built from the latest
// finished calculation so the numbers match what the sidebar shows.
//
// List-type metrics (per district, per line, per station of a line) are written as
// parallel lists: `names` plus one list per breakdown value, same order.
// OSM results are never included.

import { stationsOfLine, stationPins } from '../transit/stations.js'
import { median } from '../analysis/distribution.js'
import { compareLines } from '../transit/lineOrder.js'
import { buildNetworkModel } from '../transit/network.js'
import { COLOR_KEY } from '../../utils/data/pinFilters.js'
import { DISTRICT_NAMES, MAP_MODES, PIN_COLORS } from '../../config/constants.js'

export const SUMMARY_METRICS = {
  totalPins:      { label: 'Total pins' },
  perDistrict:    { label: 'Pins per district' },
  maxPerCell:     { label: 'Max pins per cell', modes: [MAP_MODES.MAP], heatmap: true },
  pinsInRange:    { label: 'Pins in range', modes: [MAP_MODES.TRANSPORTATION, MAP_MODES.TRANSMISSION] },
  stopsInRange:   { label: 'Stops in range', modes: [MAP_MODES.TRANSMISSION] },
  maxPerStop:     { label: 'Max pins per stop', modes: [MAP_MODES.TRANSPORTATION, MAP_MODES.TRANSMISSION], heatmap: true },
  perLine:        { label: 'Pins per line', modes: [MAP_MODES.TRANSPORTATION, MAP_MODES.TRANSMISSION] },
  perLineStation: { label: 'Pins per station on each line', modes: [MAP_MODES.TRANSPORTATION, MAP_MODES.TRANSMISSION] },
  hubCount:       { label: 'Number of hubs', modes: [MAP_MODES.TRANSMISSION] },
  networkModel:   { label: 'Network model (station IDs, link list)', modes: [MAP_MODES.TRANSMISSION], off: true },
}

// The metrics the app shows in this mode: [{ id, label }]
export function summaryOptions(mapMode, heatmapOn) {
  return Object.entries(SUMMARY_METRICS)
    .filter(([, m]) => (!m.modes || m.modes.includes(mapMode)) && (!m.heatmap || heatmapOn))
    .map(([id, m]) => ({ id, label: m.label }))
}

export const round = n => Math.round(n * 1000) / 1000

export function stats(values) {
  if (values.length === 0) return { mean: null, median: null, max: null, min: null }
  return {
    mean: round(values.reduce((a, b) => a + b, 0) / values.length),
    median: median(values),
    max: Math.max(...values),
    min: Math.min(...values),
  }
}

export const byValue = (a, b) =>
  (a === 'No Value') - (b === 'No Value') || a.localeCompare(b, undefined, { numeric: true })

// The metadata key that breaks counts down by pin color, as the Export Summary offers it
export const COLOR_EXPORT_KEY = 'COLOR'

// The keys an export can break counts down by: every metadata key of the saved pins, and pin color
// (unless a metadata key already has that name). `metadata` is each saved pin's metadata object.
export function metadataKeysFor(savedPins) {
  const keys = [...new Set(savedPins.flatMap(p => p.metadata ? Object.keys(p.metadata) : []))].sort()
  return keys.some(k => k.toLowerCase() === 'color') ? keys : [...keys, COLOR_EXPORT_KEY].sort()
}

// key: as written in the export. COLOR is the pin's color; anything else is a metadata key.
export const valueOf = (place, key) => {
  if (key === COLOR_EXPORT_KEY) return PIN_COLORS.find(c => c.id === place.colorId)?.label ?? 'No Value'
  const field = key.toLowerCase()
  return Object.hasOwn(place.fields, field) ? place.fields[field] : 'No Value'
}

// Per key: { value: count } for one group of pins
export function splitTotals(places, indices, keys, valuesByKey) {
  const out = {}
  for (const key of keys) {
    const counts = Object.fromEntries(valuesByKey[key].map(v => [v, 0]))
    for (const i of indices) counts[valueOf(places[i], key)]++
    out[key] = counts
  }
  return out
}

// Per key: { value: [count per unit] }, in the order of `units` (each a list of indices)
export function splitLists(places, units, keys, valuesByKey) {
  const out = {}
  for (const key of keys) {
    const lists = Object.fromEntries(valuesByKey[key].map(v => [v, units.map(() => 0)]))
    units.forEach((indices, u) => {
      for (const i of indices) lists[valueOf(places[i], key)][u]++
    })
    out[key] = lists
  }
  return out
}

// A list-type metric: names, totals, one list per value of each key, and the stats
// of the totals over the units that were measured (an unmeasured unit is one that
// was left out, so its zero would be misleading).
function listMetric({ places, names, units, measured, keys, valuesByKey, extra = {} }) {
  const total = units.map(u => u.length)
  return {
    names,
    total,
    ...splitLists(places, units, keys, valuesByKey),
    ...extra,
    measured,
    ...stats(total.filter((_, i) => measured[i])),
  }
}

// keys: the metadata keys to break down by (as written in the export)
// origins: with Multiple Origins on, the flagged pins as [{ id, label, coords }]; otherwise null
// hubs, hubSizeMin: the hubs (hubs.js) and the Transit Hub Size they were found with, for hubCount and networkModel
// walkingLinks: whether Transit Hubs is on; the network model has walking links only then
// yieldToUi: awaited between the heavy steps so the page can repaint (a spinner keeps turning)
export async function buildSummary({
  metrics, keys, snapshot, lineData, stopData, stopLines, mapMode, heatmapOn, heatmapOpacity, dest, origins, hubs = [], hubSizeMin, walkingLinks = true, yieldToUi,
}) {
  const pause = async () => { if (yieldToUi) await yieldToUi() }
  const { result, inputs } = snapshot
  const { places, settings } = inputs
  const inRange = mapMode === MAP_MODES.TRANSMISSION ? result.transmission : result.transportation
  const wanted = new Set(summaryOptions(mapMode, heatmapOn).map(o => o.id).filter(id => metrics.includes(id)))

  // Every value that occurs among the visible pins, so the lists of all metrics line up
  const valuesByKey = {}
  for (const key of keys) {
    const seen = new Set()
    for (const i of result.visibleSaved) seen.add(valueOf(places[i], key))
    valuesByKey[key] = [...seen].sort(byValue)
  }
  const common = { places, keys, valuesByKey }
  const out = {}

  const filteredOut = places.filter(p => p.source === 'saved').length - result.visibleSaved.length
  out.settings = {
    mode: mapMode,
    ...(mapMode === MAP_MODES.TRANSPORTATION ? { walkRadiusMin: settings.walkMin } : {}),
    ...(mapMode === MAP_MODES.TRANSMISSION
      ? { ...(origins
            ? { multipleOrigins: true, origins: origins.map(({ label, coords }) => ({ label, coords })) }
            : { origin: { label: dest.label, coords: dest.coords } }),
          timeBudgetMin: settings.timeBudget } : {}),
    metadataKeys: keys,
    metrics: [...wanted],
    linesOff: [...settings.disabledLines].sort(compareLines),
    legend: settings.legend,
    districtSentiment: settings.sentiment,
    filters: settings.filters.filter(f => f.key && !f.hidden).map(f => f.key === COLOR_KEY ? { ...f, key: COLOR_EXPORT_KEY } : f),
    heatmap: {
      on: heatmapOn,
      ...(mapMode === MAP_MODES.MAP
        ? { cellSizeM: settings.cellM, offsetX: settings.tx, offsetY: settings.ty } : {}),
      opacity: heatmapOpacity,
    },
    pinsFilteredOut: filteredOut,
  }

  if (wanted.has('totalPins')) {
    out.totalPins = { total: result.visibleSaved.length, ...splitTotals(places, result.visibleSaved, keys, valuesByKey) }
  }

  await pause()
  if (wanted.has('perDistrict')) {
    const { sentiment: marks, legend } = settings
    const nums = Object.keys(DISTRICT_NAMES)
    out.perDistrict = listMetric({
      ...common,
      names: nums.map(n => `${n} ${DISTRICT_NAMES[n]}`),
      units: nums.map(n => result.districts[n] || []),
      measured: nums.map(n => { const m = marks[n] ?? 0; return m === 1 ? legend.pos : m === -1 ? legend.neg : legend.neu }),
    })
  }

  if (wanted.has('maxPerCell')) {
    const counts = result.grid.cells.map(c => c[2])
    out.maxPerCell = { occupiedCells: counts.length, ...stats(counts) }
  }

  if (wanted.has('pinsInRange')) {
    out.pinsInRange = { total: inRange.pins.length, ...splitTotals(places, inRange.pins, keys, valuesByKey) }
    // Multiple Origins: the total above is the pins in range of any origin; this is each origin on its own
    if (origins && mapMode === MAP_MODES.TRANSMISSION) {
      out.pinsInRange.perOrigin = origins.map(({ id, label, coords }) => {
        const own = inRange.byOrigin?.[id]?.pins || []
        return { origin: label, coords, total: own.length, ...splitTotals(places, own, keys, valuesByKey) }
      })
    }
  }

  if (wanted.has('stopsInRange')) {
    out.stopsInRange = { total: Object.keys(inRange.stopRadius).length }
  }

  if (wanted.has('maxPerStop')) {
    const counts = Object.values(inRange.stopCounts)
    out.maxPerStop = { stopsInRange: counts.length, basis: 'per stop (each platform separately), as in the app', ...stats(counts) }
  }

  const refs = Object.keys(lineData).sort(compareLines)
  const enabled = refs.filter(r => !settings.disabledLines.has(r))

  await pause()
  if (wanted.has('perLine')) {
    out.perLine = listMetric({
      ...common,
      names: refs,
      units: refs.map(r => settings.disabledLines.has(r) ? [] : inRange.lines[r] || []),
      measured: refs.map(r => !settings.disabledLines.has(r)),
    })
  }

  if (wanted.has('perLineStation')) {
    const perLine = {}
    // A pin counted on any line is in range, so only those pins need checking
    const candidates = inRange.pins
    for (const ref of enabled) {
      await pause()
      const stations = stationsOfLine(ref, lineData, stopData, stopLines)
      const radius = inRange.lineRadius[ref] || {}
      const measured = [], units = []
      for (const station of stations) {
        const found = stationPins(station, radius, candidates, places)
        measured.push(found.measured)
        units.push(found.indices)
      }
      const names = stations.map(st => st.name)
      perLine[ref] = listMetric({ ...common, names, units, measured })
    }
    out.perLineStation = perLine
  }

  if (wanted.has('hubCount')) {
    out.hubCount = { total: hubs.length, hubSizeMin }
  }

  // Stations and hubs as numbered nodes: `stops` maps each id to the stop nodes (names as in the
  // per-line station lists) and `links` lists [idA, idB, minutes, method] (1 transit, 0 walk within a hub)
  if (wanted.has('networkModel')) {
    const { stops: idToStops, links } = buildNetworkModel({ lineData, stopData, hubs: walkingLinks ? hubs : [], disabledLines: settings.disabledLines })
    out.networkModel = { hubSizeMin, walkingLinks, nodeCount: Object.keys(idToStops).length, idToStops, links }
  }

  return out
}
