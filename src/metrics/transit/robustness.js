// Robustness tests: take stations out of service in a random order and follow what is counted (the share
// of stations still in service or accessible, or of pins still accessible) as they go. A test is the share
// after 0, then a few, then more stations are out, measured at the same grid of station counts every time.
// Taking stations out can only lower the share, so the count at which it falls under a threshold is read off
// the curve (between two grid points the share is taken to fall in a straight line).
//
// Pure: the caller supplies shareOf and decides what the shares are.

export function shuffled(ids, random = Math.random) {
  const out = [...ids]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// The station counts a test is measured at: 0 up to n, in `parts` equal steps (fewer when n is small)
export function gridOf(n, parts = 20) {
  const out = new Set()
  for (let j = 0; j <= parts; j++) out.add(Math.round(j * n / parts))
  return [...out].sort((a, b) => a - b)
}

// The number of stations that must go for the share to fall under `threshold`, from one test's curve
// (ys[j] is the share with ks[j] stations out): 0 if it starts under, the last count if it never gets under
export function crossing(ks, ys, threshold) {
  for (let j = 0; j < ys.length; j++) {
    if (ys[j] >= threshold) continue
    if (j === 0) return 0
    const above = ys[j - 1], below = ys[j]
    const k = ks[j - 1] + (above - threshold) / (above - below) * (ks[j] - ks[j - 1])
    return Math.min(ks[j], Math.floor(k) + 1)
  }
  return ks.at(-1) ?? 0
}

// Run `count` tests, calling onResult with each one's curves: for every measure shareOf reports, the share
// at every count of ks ({ measure: [share, ...] }). Stops quietly (returning false) once cancelled() is true.
// shareOf(removed) returns { measure: share, ... } (the same measures every time).
export async function runRobustness({ ids, ks, count, shareOf, onResult, cancelled, tick = () => new Promise(r => setTimeout(r, 0)), random = Math.random }) {
  for (let t = 0; t < count; t++) {
    const order = shuffled(ids, random)
    const curves = {}
    for (const k of ks) {
      await tick()
      if (cancelled?.()) return false
      const shares = shareOf(order.slice(0, k))
      for (const [measure, share] of Object.entries(shares)) (curves[measure] ||= []).push(share)
    }
    onResult(curves)
  }
  return true
}
