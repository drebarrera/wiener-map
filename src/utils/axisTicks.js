// Whole-number axis ticks from 0 up to at least `max`, about five of them.
export function axisTicks(max) {
  const step = Math.max(1, Math.ceil(max / 5))
  const out = []
  for (let v = 0; v <= max + step - 1; v += step) { out.push(v); if (v >= max) break }
  return out
}
