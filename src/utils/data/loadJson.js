// Fetch a static JSON file once and share the result. The map and the transit
// data both need the stop and line GeoJSON, and the line file is large.
const requests = new Map()

export function loadJson(url) {
  if (!requests.has(url)) {
    const request = fetch(url).then(r => r.json())
    request.catch(() => requests.delete(url))   // let a later call try again
    requests.set(url, request)
  }
  return requests.get(url)
}
