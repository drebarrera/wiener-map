// The three charts: pins at each station of one line, pins per district, pins per line.
// Each reads the same calculation as the sidebar, so the bars match its counts.

import { stationsOfLine, stationPins } from './stations.js'
import { barChartData } from './chartData.js'
import { compareLines } from './lineOrder.js'
import { DISTRICT_NAMES } from '../constants.jsx'

// One bar per station of the line (the platforms with the same name on the line are one
// station, so nothing is counted twice). A station's count is the visible saved pins within
// the line's walk of any of its platforms: the walk that counts at the stop for this line
// (the line's own remaining time in Transmission).
export function lineChartData({ ref, lineData, stopData, stopLines, lineRadius, places, visibleSaved, metric }) {
  const radius = lineRadius?.[ref] || {}
  const bars = stationsOfLine(ref, lineData, stopData, stopLines).map(station => {
    const { indices, measured } = stationPins(station, radius, visibleSaved, places)
    return { id: station.name, name: station.name, indices, measured }
  })
  return barChartData({ unit: 'Station', filename: `line-${ref}-pins.png`, bars, places, metric })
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
