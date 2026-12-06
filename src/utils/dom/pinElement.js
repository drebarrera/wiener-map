// Map pins: a teardrop in the given colors.
export function pinSvg(color, strokeColor) {
  return `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="${color}" stroke="${strokeColor}" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
}

// The DOM element for a map pin
export function makePinEl(color, strokeColor, className) {
  const el = document.createElement('div')
  el.className = className
  el.innerHTML = pinSvg(color, strokeColor)
  return el
}
