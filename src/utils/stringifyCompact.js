// JSON.stringify with two-space indentation, except that a list of plain values
// (numbers, strings, booleans, null) stays on one line: [1, 2, 3].
// Lists of objects or lists, and objects, are laid out one item per line as usual.
export function stringifyCompact(value, indent = '') {
  if (Array.isArray(value)) {
    if (value.every(v => v === null || typeof v !== 'object')) {
      return `[${value.map(v => JSON.stringify(v) ?? 'null').join(', ')}]`
    }
    const inner = indent + '  '
    return `[\n${value.map(v => inner + stringifyCompact(v, inner)).join(',\n')}\n${indent}]`
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined)
    if (entries.length === 0) return '{}'
    const inner = indent + '  '
    return `{\n${entries.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${stringifyCompact(v, inner)}`).join(',\n')}\n${indent}}`
  }
  return JSON.stringify(value) ?? 'null'
}
