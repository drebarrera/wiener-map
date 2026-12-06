// Save text as a file through the browser, which puts it in the Downloads folder
// (unless the browser is set to ask where). Returns nothing.
export function saveTextFile(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

// "wien-session-2026-12-06.json"
export const datedName = (base, ext = 'json') => `${base}-${new Date().toISOString().slice(0, 10)}.${ext}`
