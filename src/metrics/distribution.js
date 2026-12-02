// The spread of the per-bar counts: how many stops, districts or lines have 0 pins,
// 1 pin, 2 pins ... and the median count.

export const BINS = 10                        // default
export const BIN_OPTIONS = [5, 10, 15, 20]

export function median(values) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// values: one count per measured bar.
// Returns { n, median, width, bins: [{ from, to, count }] }; a bin covers the whole
// counts from..to. There are always exactly `bins` equal-width bins starting at 0, so
// when the counts reach only a little way, the bins after them are empty.
export function distribution(values, bins = BINS) {
  const max = Math.max(0, ...values)
  const width = Math.ceil((max + 1) / bins)
  const out = Array.from({ length: bins }, (_, k) =>
    ({ from: k * width, to: k * width + width - 1, count: 0 }))
  for (const v of values) out[Math.floor(v / width)].count++
  return { n: values.length, median: median(values), width, bins: out }
}
