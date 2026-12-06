// A "place" is the one shape every metric reads, for saved pins and OSM query
// results alike: { id, source: 'saved' | 'osm', coords, colorId, fields }

import { PIN_COLORS } from '../../config/constants.js'

const COLOR_IDS = new Set(PIN_COLORS.map(c => c.id))

// Metadata -> { lowercased key: trimmed string }. Empty values are dropped, so
// "missing" and "empty" are the same thing ("No Value") everywhere.
export function toFields(metadata) {
  const fields = {}
  for (const [rawKey, raw] of Object.entries(metadata || {})) {
    const key = rawKey.toLowerCase()
    if (key === '__proto__' || raw == null || Object.hasOwn(fields, key)) continue
    const value = (typeof raw === 'object' ? JSON.stringify(raw) : String(raw)).trim()
    if (value) fields[key] = value
  }
  return fields
}

export function savedPlace(pin) {
  return {
    id: pin.id,
    source: 'saved',
    coords: pin.coords,
    colorId: COLOR_IDS.has(pin.colorId) ? pin.colorId : PIN_COLORS[0].id,
    fields: toFields(pin.metadata),
  }
}

// Give values that differ only in capitals one spelling (the most common one),
// so every report labels and groups them the same way.
function unifySpelling(places) {
  const seen = new Map()   // "key\nlowercase value" -> Map(spelling -> count)
  const idOf = (key, value) => `${key}\n${value.toLowerCase()}`
  for (const { fields } of places) {
    for (const [key, value] of Object.entries(fields)) {
      const id = idOf(key, value)
      let spellings = seen.get(id)
      if (!spellings) seen.set(id, spellings = new Map())
      spellings.set(value, (spellings.get(value) || 0) + 1)
    }
  }
  const preferred = new Map()
  for (const [id, spellings] of seen) {
    preferred.set(id, [...spellings].reduce((best, next) => next[1] > best[1] ? next : best)[0])
  }
  for (const { fields } of places) {
    for (const [key, value] of Object.entries(fields)) fields[key] = preferred.get(idOf(key, value))
  }
  return places
}

// Saved pins first, then OSM results. A result returned by several queries is one place.
export function buildPlaces(savedPins, querySets) {
  const places = savedPins.map(savedPlace)
  const seen = new Set()
  for (const { pins } of querySets) {
    for (const pin of pins) {
      const key = `${pin.osmType}/${pin.osmId}`
      if (seen.has(key)) continue
      seen.add(key)
      places.push({ id: pin.id, source: 'osm', coords: pin.coords, colorId: null, fields: toFields(pin.tags) })
    }
  }
  return unifySpelling(places)
}

export function listKeys(places) {
  const keys = new Set()
  for (const { fields } of places) for (const key in fields) keys.add(key)
  return [...keys].sort((a, b) => a.localeCompare(b))
}

export function listValues(places, key) {
  const values = new Set()
  for (const { fields } of places) if (Object.hasOwn(fields, key)) values.add(fields[key])
  return [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
}
