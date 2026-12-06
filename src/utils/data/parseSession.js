// Parse an exported session. Throws before anything changes if it is unusable.
export function parseSession(jsonText) {
  const data = JSON.parse(jsonText)
  const validCoords = pin => Array.isArray(pin?.coords) && pin.coords.length >= 2 &&
    Number.isFinite(pin.coords[0]) && Number.isFinite(pin.coords[1]) && Math.abs(pin.coords[1]) <= 90
  if (Array.isArray(data.savedPins) && !data.savedPins.every(validCoords)) throw new Error('A pin has no valid coords')
  return data
}
