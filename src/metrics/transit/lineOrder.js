// U-Bahn first, then numbered trams in numeric order, then lettered trams
export function compareLines(a, b) {
  const rank = ref => ref.startsWith('U') ? 0 : isNaN(+ref) ? 2 : 1
  return rank(a) - rank(b) || a.localeCompare(b, undefined, { numeric: true })
}
