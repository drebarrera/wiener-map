// The three charts: pins at each stop of one line, pins per district, pins per line.
// Each reads the same calculation as the sidebar, so the bars match its counts.

import { distanceM } from './geo.js'
import { barChartData } from './chartData.js'
import { compareLines } from './lineOrder.js'
import { DISTRICT_NAMES } from '../constants.jsx'

// The same pins as the line's counts: visible saved pins within the walk that
// counts at the stop for this line (the line's own remaining time in Transmission).
export function lineChartData({ ref, lineData, stopData, lineRadius, places, visibleSaved, metric }) {
  const directions = lineData[ref]?.directions || {}
  const direction = Object.keys(directions)[0]
  const seen = new Set()
  const bars = (directions[direction] || [])
    .filter(({ id }) => {
      if (!stopData[id]?.coords || seen.has(id)) return false
      seen.add(id)
      return true
    })
    .map(({ id }) => {
      const radius = lineRadius?.[ref]?.[id] || 0
      const indices = radius > 0
        ? visibleSaved.filter(i => distanceM(places[i].coords, stopData[id].coords) <= radius)
        : []
      return { id, name: stopData[id].name || id, indices, measured: radius > 0 }
    })
  return barChartData({
    unit: 'Stop', filename: `line-${ref}${direction ? `-towards-${direction}` : ''}-pins.png`, bars, places, metric,
  })
}

// hiddenDistricts: districts the Legend hides. They are empty because they were left
// out, not because they have no pins, so the distribution skips them.
export function districtChartData({ districtPins, hiddenDistricts = new Set(), places, metric }) {
  const bars = Object.entries(DISTRICT_NAMES).map(([num, name]) => ({
    id: num, name: `${num} ${name}`, indices: districtPins[num] || [], measured: !hiddenDistricts.has(num),
  }))
  return barChartData({ unit: 'District', filename: 'districts-pins.png', bars, places, metric })
}

export function linesChartData({ lineData, linePins, disabledLines, places, metric }) {
  const bars = Object.keys(lineData).sort(compareLines)
    .map(ref => ({ id: ref, name: ref, indices: disabledLines.has(ref) ? [] : linePins[ref] || [], measured: !disabledLines.has(ref) }))
  return barChartData({ unit: 'Line', filename: 'lines-pins.png', bars, places, metric })
}

// "Max pins per stop" and "max pins per cell": the count behind each stop in range
// (pins within that stop's walk) or each occupied heatmap cell. Totals only.
function totalsChartData({ unit, filename, totals }) {
  return {
    unit, filename, values: [], colors: new Map(),
    bars: totals.map((total, i) => ({ id: i, name: `${unit} ${i + 1}`, total, counts: {}, measured: true })),
  }
}

export const stopTotalsChartData = stopCounts =>
  totalsChartData({ unit: 'Stop', filename: 'stops-pins.png', totals: Object.values(stopCounts) })

export const cellTotalsChartData = cells =>
  totalsChartData({ unit: 'Cell', filename: 'cells-pins.png', totals: cells.map(cell => cell[2]) })
