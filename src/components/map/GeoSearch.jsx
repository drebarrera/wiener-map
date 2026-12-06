// ── GeoSearch ─────────────────────────────────────────────────────────────────
// Mapbox Geocoding autocomplete input.
// onRegisterClear: parent passes a ref slot; we call it with our clear() fn so
// the parent can programmatically clear the input (e.g. after saving a pin).

import { useState, useEffect, useRef, useCallback } from 'react'
import { MAPBOX_TOKEN } from '../../config/mapbox.js'


export default function GeoSearch({ placeholder, icon, iconColor, onSelect, onClear, onRegisterClear, initialLabel, label }) {
  const [query, setQuery] = useState(label !== undefined ? label : (initialLabel || ''))
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const debounceRef = useRef(null)
  const inputRef = useRef(null)
  const wrapRef = useRef(null)

  // A new `label` from the parent replaces the text (adjusted while rendering, not in an effect)
  const [shownLabel, setShownLabel] = useState(label)
  if (label !== shownLabel) {
    setShownLabel(label)
    if (label !== undefined) setQuery(label)
  }

  const clear = useCallback(() => {
    setQuery(''); setResults([]); setOpen(false); onClear?.()
  }, [onClear])

  useEffect(() => { onRegisterClear?.(clear) }, [clear, onRegisterClear])

  const handleChange = (e) => {
    const val = e.target.value
    setQuery(val); setOpen(false); setResults([])
    clearTimeout(debounceRef.current)
    if (!val) { onClear?.(); return }
    if (val.length < 3) return
    debounceRef.current = setTimeout(async () => {
      setLoading(true)
      try {
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(val)}.json?proximity=16.387847,48.173449&country=AT&access_token=${MAPBOX_TOKEN}&limit=5`
        setResults((await fetch(url).then(r => r.json())).features || [])
        setOpen(true)
      } catch (e) { console.error('Geocoding:', e) }
      finally { setLoading(false) }
    }, 700)
  }

  const handleSelect = (f) => {
    onSelect({ coords: f.center, label: f.place_name })
    setQuery(f.place_name); setResults([]); setOpen(false)
    inputRef.current?.blur()
  }

  return (
    <div className="geo-wrap" ref={wrapRef}>
      <div className="geo-box">
        <span className="geo-pin" style={{ color: iconColor || '#94a3b8' }}>{icon || '📍'}</span>
        <input ref={inputRef} className="geo-input" type="text"
          placeholder={placeholder || 'Search...'} value={query}
          onChange={handleChange}
          onFocus={() => { if (results.length) setOpen(true) }}
          onBlur={() => setTimeout(() => setOpen(false), 160)} />
        {loading && <span className="geo-spin">&#8635;</span>}
      </div>
      {open && results.length > 0 && (
        <ul className="geo-results">
          {results.map(f => (
            <li key={f.id} onMouseDown={() => handleSelect(f)}>
              <span className="res-name">{f.address ? `${f.text} ${f.address}` : f.text}</span>
              <span className="res-sub">{f.place_name.split(',').slice(1).join(',').trim()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
