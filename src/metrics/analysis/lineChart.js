// The three charts: pins at each station of one line, pins per district, pins per line.
// Each reads the same calculation as the sidebar, so the bars match its counts.

import { stationsOfLine, stationPins } from '../transit/stations.js'
import { barChartData } from './chartData.js'
import { compareLines } from '../transit/lineOrder.js'
import { DISTRICT_NAMES } from '../../config/constants.js'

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

/**
 * The chart a chart lightbox asks for, or null when it has nothing to show yet.
 * `request` is the lightbox ({ kind, ref }); everything else is the current calculation.
 */
export function chartForRequest({ request, snapshot, rawData, stopLines, inRange, result, resultPlaces, breakdownKey, disabledLines }) {
  switch (request.kind) {
    case 'line':
      if (!rawData) return null
      return lineChartData({ ref: request.ref, lineData: rawData.lineData, stopData: rawData.stopData, stopLines,
        lineRadius: inRange.lineRadius, places: resultPlaces, visibleSaved: result.visibleSaved, metric: breakdownKey })
    case 'districts': {
      const { sentiment: marks, legend } = snapshot.inputs.settings
      const hiddenDistricts = new Set(Object.keys(DISTRICT_NAMES).filter(num => {
        const mark = marks[num] ?? 0
        return !(mark === 1 ? legend.pos : mark === -1 ? legend.neg : legend.neu)
      }))
      return districtChartData({ districtPins: result.districts, hiddenDistricts, places: resultPlaces, metric: breakdownKey })
    }
    case 'maxStop':
      return stopTotalsChartData(inRange.stopCounts)
    case 'maxCell':
      return cellTotalsChartData(result.grid.cells)
    case 'lines':
      if (!rawData) return null
      return linesChartData({ lineData: rawData.lineData, linePins: inRange.lines, disabledLines,
        places: resultPlaces, metric: breakdownKey })
    default:
      return null
  }
}
