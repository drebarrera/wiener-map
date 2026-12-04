import { PIN_COLORS } from '../constants.jsx'

// Split a list of places by the Breakdown Metric.
// metric: null for pin color, otherwise a lowercased metadata key.
// Returns [{ id, label, count, color, noValue }]. The counts add up to indices.length.
//   Color rows follow the palette order.
//   Metadata rows are sorted by count, with "No Value" last.
// colors: optional Map of value label -> color (see chartData.js valueColors), so the rows
// carry the same colors as the charts and the map pins. Unlisted values stay grey.
export function breakdownRows(places, indices, metric, colors = null) {
  const counts = new Map()
  for (const i of indices) {
    const { colorId, fields } = places[i]
    const value = metric === null ? colorId : Object.hasOwn(fields, metric) ? fields[metric] : null
    counts.set(value, (counts.get(value) || 0) + 1)
  }
  if (metric === null) {
    return PIN_COLORS.filter(c => counts.has(c.id))
      .map(c => ({ id: c.id, label: c.label, count: counts.get(c.id), color: c.fill, noValue: false }))
  }
  return [...counts]
    .map(([value, count]) => ({
      id: value === null ? 'none' : `v:${value}`,
      label: value === null ? 'No Value' : value,
      count,
      color: colors?.get(value === null ? 'No Value' : value) ?? '#94a3b8',
      noValue: value === null,
    }))
    .sort((a, b) => a.noValue - b.noValue || b.count - a.count || a.label.localeCompare(b.label))
}

export const TOP_ROWS = 10

// The collapsed view: the top values, plus "No Value" which is always shown
export function topRows(rows) {
  return rows.filter((row, i) => i < TOP_ROWS || row.noValue)
}
