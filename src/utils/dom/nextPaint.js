// Resolves once the browser has had a chance to paint (also in a background tab)
export const nextPaint = () => new Promise(resolve => {
  const timeout = setTimeout(resolve, 100)
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(timeout); resolve() }))
})
