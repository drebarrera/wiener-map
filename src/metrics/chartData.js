// Data for the bar charts (one line's stops, all districts, all lines): a count
// per bar, split by the Breakdown Metric, with one color per value everywhere.

import { breakdownRows } from './breakdown.js'

const PALETTE = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#06b6d4', '#a855f7',
  '#84cc16', '#ec4899', '#3b82f6', '#f97316', '#14b8a6', '#8b5cf6']

const byValue = (a, b) =>
  (a === 'No Value') - (b === 'No Value') || a.localeCompare(b, undefined, { numeric: true })

// One alphabetical value list for the whole dataset (every saved pin, whatever the
// filters), so a value keeps the same color in every chart. "No Value" sorts last.
export function valueColors(places, metric) {
  const all = new Set()
  for (const { source, fields } of places) {
    if (source !== 'saved') continue
    all.add(Object.hasOwn(fields, metric) ? fields[metric] : 'No Value')
  }
  // Past the palette, spread hues by the golden angle
  const colorAt = i => i < PALETTE.length ? PALETTE[i] : `hsl(${Math.round((i * 137.508) % 360)} 62% 48%)`
  return new Map([...all].sort(byValue).map((value, i) => [value, colorAt(i)]))
}

// bars: [{ id, name, indices, measured }], indices into `places`. A bar that was not
// measured (a stop out of range, a district hidden by the Legend, a line toggled off)
// is drawn empty but left out of the distribution.
// unit: 'District' | 'Line' | 'Stop'
// Returns { unit, filename, bars: [{ id, name, total, counts, measured }], values, colors }
export function barChartData({ unit, filename, bars, places, metric }) {
  const labels = new Map()   // value label -> pin color
  const out = bars.map(({ id, name, indices, measured = true }) => {
    const counts = {}
    for (const row of breakdownRows(places, indices, metric)) {
      counts[row.label] = row.count
      labels.set(row.label, row.color)
    }
    return { id, name, total: indices.length, counts, measured }
  })
  return {
    unit,
    filename,
    bars: out,
    values: [...labels.keys()].sort(byValue),
    // Pin colors for the color metric, otherwise the dataset-wide value colors
    colors: metric === null ? labels : valueColors(places, metric),
  }
}
