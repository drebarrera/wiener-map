// The "Filter by" rules.
//
// A row matches on the whole value, ignoring capitals ("turkish" does not match
// "turkish;kebab"). An empty row value means "the key has any value"; NO_VALUE
// means "the key is missing or empty".
//
// A row can be hidden (hidden: true): it stays in the list but takes no part.
//
// Combinators: &  must match        &!  must not match
//              |  at least one of the | rows must match
//              |! none of the |! rows may match

export const NO_VALUE = '__no_value__'

// A row on this key matches the pin's color (by its name, such as "Red") instead of a metadata value
export const COLOR_KEY = '__color__'

// fields: { lowercased key: non-empty string }, as built by metrics/analysis/places.js
// colorLabel: the name of the pin's color, for rows on COLOR_KEY
export function passesFilters(fields, filters, colorLabel = null) {
  // A row switched to hidden (f.hidden) is skipped, exactly as if it had been removed
  const active = filters.filter(f => f.key && !f.hidden)
  if (active.length === 0) return true
  const matches = ({ key, value }) => {
    const k = key.toLowerCase()
    const actual = key === COLOR_KEY ? colorLabel : Object.hasOwn(fields, k) ? fields[k] : null
    if (value === NO_VALUE) return actual === null
    if (actual === null) return false
    return value === '' || actual.toLowerCase() === value.trim().toLowerCase()
  }
  const rows = combinator => active.filter(f => (f.combinator || '&') === combinator)
  if (!rows('&').every(matches)) return false
  if (rows('&!').some(matches)) return false
  const anyOf = rows('|')
  if (anyOf.length > 0 && !anyOf.some(matches)) return false
  return !rows('|!').some(matches)
}
