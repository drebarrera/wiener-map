// Stations, the line chart and the export checked together on the real stop network
import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import stopData from '../../../public/stop_data.json'
import lineData from '../../../public/line_data.json'
import { createEngine } from '../runtime/engine.js'
import { buildPlaces } from '../analysis/places.js'
import { buildStops } from '../analysis/reach.js'
import { buildSummary, summaryOptions } from '../export/summary.js'
import { getStopLines } from '../../utils/geo/stopLines.js'
const pj = n => JSON.parse(readFileSync(new URL(`../../../public/${n}`, import.meta.url)))
const stopLines = getStopLines(stopData, pj('wiener_linien_stops.geojson'), pj('wiener_linien_lines.geojson'))
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pins = Array.from({ length: 5000 }, (_, i) => ({ id: i + 1, coords: [16.25 + random() * 0.25, 48.13 + random() * 0.15],
  colorId: 'red', metadata: random() > 0.3 ? { kind: `k${Math.floor(random() * 40)}`, shop: `s${Math.floor(random() * 8)}` } : undefined }))
const stopResults = Object.fromEntries(Object.entries(stopData).map(([id, s]) => [id, { allOptions: (s.routes || []).map(r => ({ line: r.line, total: 5 + random() * 50 })) }]))
for (const mode of ['TRANSPORTATION', 'TRANSMISSION']) {
  it(mode, async () => {
    const places = buildPlaces(pins, [])
    const engine = createEngine()
    engine.update({ places, stops: buildStops(stopData, stopLines), stopResults, districts: [] })
    const settings = { sentiment: {}, legend: { pos: true, neg: true, neu: true }, filters: [], disabledLines: new Set(), walkMin: 15, timeBudget: 45, cellM: 500, tx: 0, ty: 0 }
    const result = engine.run(settings)
    const out = await buildSummary({ metrics: summaryOptions(mode, true).map(o => o.id), keys: ['kind', 'shop'],
      snapshot: { result, inputs: { places, settings } }, lineData, stopData, stopLines, mapMode: mode, heatmapOn: true, heatmapOpacity: 0.3, dest: { label: 'x', coords: [0, 0] } })
    expect(out.perLine.total.length).toBeGreaterThan(20)
    // Every pin credited to a line is in at least one of its stations, and no station is listed twice
    const inRange = mode === 'TRANSMISSION' ? result.transmission : result.transportation
    for (const [ref, st] of Object.entries(out.perLineStation)) {
      expect(new Set(st.names).size).toBe(st.names.length)
      const credited = (inRange.lines[ref] || []).length
      const m = st.total.filter((_, i) => st.measured[i])
      if (credited > 0) expect(Math.max(...m)).toBeGreaterThan(0)
    }
  }, 120000)
}

// Stricter: pins credited to a line must all fall in some station of that line
it('stations cover every pin credited to a line', async () => {
  const places = buildPlaces(pins, [])
  const engine = createEngine()
  engine.update({ places, stops: buildStops(stopData, stopLines), stopResults, districts: [] })
  const settings = { sentiment: {}, legend: { pos: true, neg: true, neu: true }, filters: [], disabledLines: new Set(), walkMin: 8, timeBudget: 40, cellM: 500, tx: 0, ty: 0 }
  const result = engine.run(settings)
  const { stationsOfLine, stationPins } = await import('./stations.js')
  for (const mode of ['transportation', 'transmission']) {
    for (const ref of Object.keys(lineData)) {
      const credited = new Set(result[mode].lines[ref] || [])
      const covered = new Set()
      for (const st of stationsOfLine(ref, lineData, stopData, stopLines))
        stationPins(st, result[mode].lineRadius[ref] || {}, result.visibleSaved, places).indices.forEach(i => covered.add(i))
      expect([mode, ref, [...credited].filter(i => !covered.has(i)).length]).toEqual([mode, ref, 0])
    }
  }
})

it('the line chart and the export list the same stations with the same counts', async () => {
  const { lineChartData } = await import('../analysis/lineChart.js')
  const places = buildPlaces(pins, [])
  const engine = createEngine()
  engine.update({ places, stops: buildStops(stopData, stopLines), stopResults, districts: [] })
  const settings = { sentiment: {}, legend: { pos: true, neg: true, neu: true }, filters: [], disabledLines: new Set(), walkMin: 8, timeBudget: 40, cellM: 500, tx: 0, ty: 0 }
  const result = engine.run(settings)
  const mode = 'TRANSPORTATION'
  const out = await buildSummary({ metrics: ['perLineStation'], keys: [], snapshot: { result, inputs: { places, settings } },
    lineData, stopData, stopLines, mapMode: mode, heatmapOn: false, heatmapOpacity: 0.3, dest: { label: 'x', coords: [0, 0] } })
  for (const ref of Object.keys(out.perLineStation)) {
    const chart = lineChartData({ ref, lineData, stopData, stopLines, lineRadius: result.transportation.lineRadius,
      places, visibleSaved: result.visibleSaved, metric: null })
    expect(chart.bars.map(b => b.name)).toEqual(out.perLineStation[ref].names)
    expect(chart.bars.map(b => b.total)).toEqual(out.perLineStation[ref].total)
    const credited = new Set(result.transportation.lines[ref] || [])
    expect(chart.bars.reduce((n, b) => n + b.total, 0)).toBeGreaterThanOrEqual(credited.size)
  }
})
