// Returns true if pin passes the combined filter ruleset.
// Filters are grouped by key. Within each key:
//   == rows union (pin must match at least one, if any == rows exist)
//   != rows intersect as exclusions (pin must not match any)
// Across different keys the groups are ANDed together.
export function pinPassesFilters(pin, filters) {
  // combinators: & = AND include, | = OR include, &! = AND exclude, |! = OR exclude
  const active = filters.filter(f => f.key)
  if (active.length === 0) return true
  const val = key => {
    const raw = pin.metadata ? pin.metadata[key] : undefined
    return raw != null ? String(raw).toLowerCase() : null
  }
  const matches = (key, v) => { const s = val(key); return s != null && (v === '' || s.includes(v.toLowerCase())) }
  // Process & and &! first (they can veto outright)
  for (const f of active) {
    if (f.combinator === '&' && !matches(f.key, f.value)) return false
    if (f.combinator === '&!' && matches(f.key, f.value)) return false
  }
  // Then | and |!: if any | rows exist, at least one must match
  const orInc = active.filter(f => f.combinator === '|')
  if (orInc.length > 0 && !orInc.some(f => matches(f.key, f.value))) return false
  // |! : if any match, exclude
  const orExc = active.filter(f => f.combinator === '|!')
  if (orExc.some(f => matches(f.key, f.value))) return false
  return true
}
