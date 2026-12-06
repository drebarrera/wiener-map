// The leading value at each stop: the value of the Breakdown Metric with the most pins in
// range of it (for Max-Map). Ties go to the first value in the breakdown's order.
//
// result: an engine result; mode: 'transportation' | 'transmission'; places: the places the
// result was counted from; metric: null for pin colour, else a lower-cased key;
// colors: Map of value -> colour (see chartData.js valueColors), or null.
// Returns { stopId: { label, color, total } } for the stops with at least one pin in range.
import { placesAtStop } from '../runtime/engine.js'
import { breakdownRows } from './breakdown.js'

// Mapbox cannot read the space-separated hsl(h s% l%) that the charts use for values past the
// palette (it drops the whole paint expression, silently), so colours are handed over as hex.
export function mapColor(color) {
  if (typeof color !== 'string') return '#94a3b8'
  const m = color.match(/^hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)$/i)
  if (!m) return color
  const h = Number(m[1]) % 360, sat = Number(m[2]) / 100, l = Number(m[3]) / 100
  const a = sat * Math.min(l, 1 - l)
  const f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}

export function leadingValues(result, mode, places, stopData, metric, colors = null) {
  const out = {}
  for (const stopId of Object.keys(result?.[mode]?.stopRadius || {})) {
    const indices = placesAtStop(result, mode, places, stopId, stopData?.[stopId]?.coords)
    if (!indices.length) continue
    const best = breakdownRows(places, indices, metric, colors).reduce((a, r) => !a || r.count > a.count ? r : a, null)
    if (best) out[stopId] = { label: best.label, color: mapColor(best.color), total: indices.length }
  }
  return out
}
