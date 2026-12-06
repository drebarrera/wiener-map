/** Format a metric distance (in metres) to the nearest readable unit.
 *  < 1000 m  → "NNNm"  (integer)
 *  >= 1000 m → "N.NNkm" (up to 2 decimal places, trailing zeros stripped)
 */
export function formatMetricDist(metres) {
  if (metres < 1000) return `${Math.round(metres)}m`
  const km = metres / 1000
  // Strip unnecessary trailing zeros: 1.50 → "1.5", 1.00 → "1"
  return `${parseFloat(km.toFixed(2))}km`
}
