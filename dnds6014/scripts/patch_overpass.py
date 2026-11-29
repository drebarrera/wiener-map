jsx_path = "/sessions/rcw-014x2trgvfurkaytbrmumvod/mnt/wiener_map/src/App.jsx"
css_path = "/sessions/rcw-014x2trgvfurkaytbrmumvod/mnt/wiener_map/src/App.css"

with open(jsx_path) as f:
    jsx = f.read()
with open(css_path) as f:
    css = f.read()

# ── 1. State ──────────────────────────────────────────────────────────────────
old1 = "  const [lightbox, setLightbox] = useState(null)"
new1 = """  const [lightbox, setLightbox] = useState(null)
  const [overpassPins, setOverpassPins] = useState([])
  const overpassMarkerRefs = useRef({})
  const [overpassTooltipId, setOverpassTooltipId] = useState(null)
  const [overpassColorPickId, setOverpassColorPickId] = useState(null)"""
assert old1 in jsx, "FAIL step 1"
jsx = jsx.replace(old1, new1, 1)

# ── 2. Handlers ───────────────────────────────────────────────────────────────
old2 = "  const activeStops = stopResults"
new2 = r"""  // ── Overpass query ──────────────────────────────────────────────────────────
  const handleOverpassSearch = useCallback(async (query) => {
    if (!map.current) return
    const b = map.current.getBounds()
    const bbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`
    const q = query.replace(/\{\{bbox\}\}/g, bbox)
    setLightbox(lb => ({ ...lb, loading: true, error: null }))
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: 'data=' + encodeURIComponent(q),
      })
      if (!res.ok) throw new Error(`Overpass returned ${res.status}`)
      const data = await res.json()
      const elements = data.elements || []
      Object.values(overpassMarkerRefs.current).forEach(m => m.remove())
      overpassMarkerRefs.current = {}
      setOverpassPins([])
      const newPins = []
      for (const el of elements) {
        const lat = el.lat ?? el.center?.lat
        const lon = el.lon ?? el.center?.lon
        if (!lat || !lon) continue
        const id = `op_${el.type}_${el.id}`
        const name = el.tags?.name || el.tags?.['name:en'] || el.tags?.brand || `${el.type} ${el.id}`
        const pinEl = document.createElement('div')
        pinEl.className = 'overpass-pin'
        pinEl.innerHTML = `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="#94a3b8" stroke="#334155" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
        const marker = new mapboxgl.Marker({ element: pinEl, anchor: 'bottom' })
          .setLngLat([lon, lat])
          .addTo(map.current)
        overpassMarkerRefs.current[id] = marker
        newPins.push({ id, name, coords: [lon, lat], tags: el.tags || {}, osmType: el.type, osmId: el.id })
      }
      setOverpassPins(newPins)
      setLightbox(null)
      if (newPins.length === 0) alert('No results found for that query.')
    } catch (err) {
      setLightbox(lb => ({ ...lb, loading: false, error: err.message }))
    }
  }, [])

  const handleOverpassSave = useCallback((opPin, colorId) => {
    const c = PIN_COLORS.find(x => x.id === colorId) || PIN_COLORS[0]
    const el = makePinEl(c.fill, c.stroke, 'saved-pin')
    const id = Date.now() + Math.random()
    el.addEventListener('click', () => {
      setSavedPins(current => {
        const pin = current.find(p => p.id === id)
        if (pin?.link) window.open(pin.link.startsWith('http') ? pin.link : 'https://' + pin.link, '_blank')
        return current
      })
    })
    overpassMarkerRefs.current[opPin.id]?.remove()
    delete overpassMarkerRefs.current[opPin.id]
    const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat(opPin.coords)
      .addTo(map.current)
    setSavedPins(prev => [...prev, { id, coords: opPin.coords, label: opPin.name, name: opPin.name, colorId, link: '', marker }])
    setOverpassPins(prev => prev.filter(p => p.id !== opPin.id))
    setOverpassColorPickId(null)
    setExpandedPinId(id)
  }, [])

  const handleOverpassDelete = useCallback((id) => {
    overpassMarkerRefs.current[id]?.remove()
    delete overpassMarkerRefs.current[id]
    setOverpassPins(prev => prev.filter(p => p.id !== id))
    setOverpassColorPickId(null)
    setOverpassTooltipId(null)
  }, [])

  const activeStops = stopResults"""
assert old2 in jsx, "FAIL step 2"
jsx = jsx.replace(old2, new2, 1)

# ── 3. Navbar button ──────────────────────────────────────────────────────────
old3 = "          <button className=\"nav-btn\" onClick={() => setLightbox({ mode:'import', text:'' })}>Import</button>"
new3 = """          <button className="nav-btn" onClick={() => setLightbox({ mode:'import', text:'' })}>Import</button>
          <button className="nav-btn overpass-btn" title="Overpass Query" onClick={() => setLightbox({ mode:'overpass', query:'', loading:false, error:null })}>&#128269;</button>"""
assert old3 in jsx, "FAIL step 3"
jsx = jsx.replace(old3, new3, 1)

# ── 4. Side panel query results section ──────────────────────────────────────
old4 = """          <div className="sp-section mobile-full">
            <button className="sp-toggle" onClick={() => setShowDistricts(v => !v)}>"""
new4 = """          {overpassPins.length > 0 && (
            <div className="sp-section mobile-full">
              <div className="sp-label">&#128269; Query Results <span style={{color:'#475569',fontWeight:400,textTransform:'none',letterSpacing:'normal',fontSize:'10px'}}>({overpassPins.length})</span></div>
              <div className="saved-pins-list">
                {overpassPins.map(pin => {
                  const isTooltipOpen = overpassTooltipId === pin.id
                  const isColorOpen = overpassColorPickId === pin.id
                  return (
                    <div key={pin.id} className="saved-pin-entry">
                      <div className="saved-pin-row">
                        <span className="saved-pin-dot" style={{color:'#94a3b8'}}>&#9679;</span>
                        <span className="saved-pin-label"
                          onClick={() => map.current?.flyTo({ center: pin.coords, zoom: 16, duration: 500 })}>
                          {pin.name}
                        </span>
                        <button className="pin-data-btn" title="View OSM data"
                          onClick={() => setOverpassTooltipId(isTooltipOpen ? null : pin.id)}>&#128172;</button>
                        <button className="pin-save-op-btn" title="Save pin"
                          onClick={() => setOverpassColorPickId(isColorOpen ? null : pin.id)}>&#128190;</button>
                        <button className="pin-delete-btn" title="Delete"
                          onClick={() => handleOverpassDelete(pin.id)}>
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9Z"/></svg>
                        </button>
                      </div>
                      {isTooltipOpen && (
                        <div className="overpass-data-box">
                          <div className="overpass-data-title">OSM {pin.osmType} · <a href={`https://www.openstreetmap.org/${pin.osmType}/${pin.osmId}`} target="_blank" rel="noopener noreferrer" style={{color:'#60a5fa',fontSize:'10px'}}>view &#8599;</a></div>
                          {Object.entries(pin.tags).length === 0
                            ? <div style={{color:'#475569',fontSize:'10px'}}>No tags</div>
                            : Object.entries(pin.tags).map(([k,v]) => (
                                <div key={k} className="overpass-tag-row">
                                  <span className="overpass-tag-key">{k}</span>
                                  <span className="overpass-tag-val">{v}</span>
                                </div>
                              ))
                          }
                        </div>
                      )}
                      {isColorOpen && (
                        <div className="pin-editor" style={{paddingTop:'6px'}}>
                          <div style={{fontSize:'10px',color:'#64748b',marginBottom:'2px'}}>Pick a color to save:</div>
                          <div className="pin-color-row">
                            {PIN_COLORS.map(col => (
                              <button key={col.id}
                                className="color-swatch"
                                style={{ background: col.fill, borderColor: col.fill }}
                                title={col.label}
                                onClick={() => handleOverpassSave(pin, col.id)} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="sp-section mobile-full">
            <button className="sp-toggle" onClick={() => setShowDistricts(v => !v)}>"""
assert old4 in jsx, "FAIL step 4"
jsx = jsx.replace(old4, new4, 1)

# ── 5. Overpass lightbox (before final closing </div>) ────────────────────────
suffix = "    </div>\n  )\n}"
last_idx = jsx.rfind(suffix)
assert last_idx != -1, "FAIL step 5"
overpass_lightbox = """
      {lightbox?.mode === 'overpass' && (
        <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget && !lightbox.loading) setLightbox(null) }}>
          <div className="lightbox">
            <div className="lightbox-header">
              <span>&#128269; Overpass Query</span>
              <button className="lightbox-close" onClick={() => !lightbox.loading && setLightbox(null)}>&#10005;</button>
            </div>
            <p className="lightbox-desc">Enter a request in Overpass QL to find points of interest across the current map view - restaurants, shops, cultural venues, religious institutions, and more. Use <code style={{background:'rgba(255,255,255,0.07)',padding:'1px 4px',borderRadius:'3px',fontSize:'10px'}}>{'{{bbox}}'}</code> as a placeholder for the visible map bounds.</p>
            <textarea className="lightbox-textarea" style={{minHeight:'120px', height:'180px'}}
              value={lightbox.query}
              placeholder={`[out:json][timeout:25];\n(\n  node["cuisine"="vietnamese"]({{bbox}});\n  way["cuisine"="vietnamese"]({{bbox}});\n);\nout center;`}
              onChange={e => setLightbox(lb => ({ ...lb, query: e.target.value }))}
              spellCheck={false}
              disabled={lightbox.loading} />
            {lightbox.error && <p style={{color:'#f87171',fontSize:'11px',margin:0}}>Error: {lightbox.error}</p>}
            <div className="lightbox-actions">
              <button className="lightbox-btn" onClick={() => setLightbox(null)} disabled={lightbox.loading}>Cancel</button>
              <button className="lightbox-btn primary" disabled={!lightbox.query?.trim() || lightbox.loading}
                onClick={() => handleOverpassSearch(lightbox.query)}>
                {lightbox.loading ? 'Searching…' : 'Search 🔍'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}"""
jsx = jsx[:last_idx] + overpass_lightbox

with open(jsx_path, 'w') as f:
    f.write(jsx)
print("JSX done, lines:", jsx.count('\n'))

# ── CSS ───────────────────────────────────────────────────────────────────────
css += """
/* -- Overpass pin marker -- */
.overpass-pin { width: 22px; height: 29px; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.5)); cursor: default; }
.overpass-pin svg { width: 100%; height: 100%; }

/* -- Overpass nav button -- */
.overpass-btn { padding: 3px 8px !important; font-size: 14px !important; }

/* -- Overpass icon buttons -- */
.pin-data-btn {
  flex-shrink: 0; background: none; border: none;
  color: #475569; font-size: 13px; cursor: pointer;
  padding: 2px 3px; border-radius: 3px; line-height: 1;
  transition: color 0.1s, background 0.1s;
}
.pin-data-btn:hover { color: #60a5fa; background: rgba(96,165,250,0.1); }

.pin-save-op-btn {
  flex-shrink: 0; background: none; border: none;
  color: #475569; font-size: 13px; cursor: pointer;
  padding: 2px 3px; border-radius: 3px; line-height: 1;
  transition: color 0.1s, background 0.1s;
}
.pin-save-op-btn:hover { color: #4ade80; background: rgba(74,222,128,0.1); }

/* -- Overpass OSM data box -- */
.overpass-data-box {
  margin: 2px 0 2px 18px;
  background: rgba(0,0,0,0.25);
  border: 1px solid rgba(255,255,255,0.07);
  border-radius: 5px;
  padding: 6px 8px;
  display: flex; flex-direction: column; gap: 2px;
  max-height: 160px; overflow-y: auto;
}
.overpass-data-title {
  font-size: 10px; font-weight: 600; color: #64748b;
  text-transform: uppercase; letter-spacing: 0.04em;
  margin-bottom: 3px;
}
.overpass-tag-row { display: flex; gap: 6px; align-items: baseline; }
.overpass-tag-key {
  font-size: 10px; color: #60a5fa; font-family: 'Menlo','Monaco','Consolas',monospace;
  flex-shrink: 0; min-width: 60px; max-width: 90px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.overpass-tag-val {
  font-size: 10px; color: #94a3b8; font-family: 'Menlo','Monaco','Consolas',monospace;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;
}
"""
with open(css_path, 'w') as f:
    f.write(css)
print("CSS done, lines:", css.count('\n'))
