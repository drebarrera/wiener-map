import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import mapboxgl from 'mapbox-gl'
import * as turf from '@turf/turf'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

// ── Constants ─────────────────────────────────────────────────────────────────
const DEFAULT_DEST = { coords: [16.387847, 48.173449], label: 'CEU, Quellenstraße 51, 1100 Wien' }
const WALK_SPEED_KMH = 4.5 / 1.2 / 1.2

/** Format a metric distance (in metres) to the nearest readable unit.
 *  < 1000 m  → "NNNm"  (integer)
 *  >= 1000 m → "N.NNkm" (up to 2 decimal places, trailing zeros stripped)
 */
function formatMetricDist(metres) {
  if (metres < 1000) return `${Math.round(metres)}m`
  const km = metres / 1000
  // Strip unnecessary trailing zeros: 1.50 → "1.5", 1.00 → "1"
  return `${parseFloat(km.toFixed(2))}km`
}

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN
const OVERPASS_CH_KEY = import.meta.env.VITE_OVERPASS_CH_TOKEN
const MAX_ALIGHT_WALK_MIN = 25
const HOME_SNAP_M = 20

const WIEN_LOGO = (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600" height="22px" width="33px" style={{flexShrink:0,marginRight:"6px"}} fill="none">
    <clipPath id="wien-a"><path d="M549 201H351s1 69 5 106c4 36 18 79 35 106 13 23 36 45 59 46 23 0 46-24 59-46 17-28 31-71 35-106 4-37 5-105 5-106"/></clipPath>
    <path fill="#fff" d="M0 0h900v600H0z"/>
    <path fill="#da121a" d="M0 0h900v300H0z"/>
    <g transform="translate(-69.247 -80.77)scale(1.15385)" clipPath="url(#wien-a)">
      <path style={{fill:"#da121a"}} d="M350 200h200v260H350z"/>
      <path style={{stroke:"#fff",strokeWidth:42}} d="M450 200v260M348 299h200"/>
      <path style={{stroke:"#000",strokeWidth:2}} d="M428 201v76h-78m0 44h78v139m44 0V321h78m0-44h-78v-77m-37 0v84h-85m0 30h85v160m30 0V314h85m0-30h-85v-85"/>
    </g>
    <path style={{stroke:"#000",strokeWidth:2}} d="M549 171H351s1.2 68.6 5 106c4.2 36 18.2 79 35 106 13.4 22.7 36 45 59 46 23 0 45.6-24.2 59-46 16.7-27.9 30.7-71 35-106 4.2-37.2 5.3-105 5-106z" transform="translate(-69.247 -46.154)scale(1.15385)"/>
  </svg>
)

const PIN_COLORS = [
  { id:'yellow', fill:'#eab308', stroke:'#fcd34d', label:'Yellow' },
  { id:'red',    fill:'#ef4444', stroke:'#fca5a5', label:'Red'    },
  { id:'green',  fill:'#22c55e', stroke:'#86efac', label:'Green'  },
  { id:'blue',   fill:'#3b82f6', stroke:'#93c5fd', label:'Blue'   },
  { id:'purple', fill:'#a855f7', stroke:'#d8b4fe', label:'Purple' },
  { id:'pink',   fill:'#ec4899', stroke:'#f9a8d4', label:'Pink'   },
]

const DISTRICT_NAMES = {
  '1':'Innere Stadt','2':'Leopoldstadt','3':'Landstraße','4':'Wieden',
  '5':'Margareten','6':'Mariahilf','7':'Neubau','8':'Josefstadt',
  '9':'Alsergrund','10':'Favoriten','11':'Simmering','12':'Meidling',
  '13':'Hietzing','14':'Penzing','15':'Rudolfsheim','16':'Ottakring',
  '17':'Hernals','18':'Währing','19':'Döbling','20':'Brigittenau',
  '21':'Floridsdorf','22':'Donaustadt','23':'Liesing',
}

const DEFAULT_SENTIMENT = {
  '1':0,'2':0,'3':0,'4':0,'5':0,'6':0,'7':0,'8':0,'9':0,
  '10':0,'11':0,'12':0,'13':0,'14':0,'15':0,'16':0,
  '17':0,'18':0,'19':0,'20':0,'21':0,'22':0,'23':0,
}

const LINE_COLORS = {
  U1:'#E3000F', U2:'#A862A4', U3:'#EF7C00', U4:'#319F49', U6:'#9D6830', tram:'#C8102E',
}

const QUERY_COLORS = ['#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8','#94a3b8']

const TOOLTIPS = {
  destination: 'Your origin point for transit analysis. Walking-radius circles appear around every reachable stop within your time budget. Drag the indigo pin on the map to reposition.',
  timeBudget: 'Maximum total travel time (transit ride + walk from the stop to your destination). Stops reachable within this budget show a walking-radius circle.',
  legend: 'District shading reflects your preferences from the Districts panel. Green = preferred, red = avoid, grey = neutral.',
  savedPins: 'Locations saved for comparison. Click a pin name to fly to it. Expand the chevron to rename, add a link, or change color.',
  mode: 'MAP shows the base map with pins and districts. TRANSPORTATION overlays Wiener Linien U-Bahn and tram lines. TRANSMISSION adds transit-reach analysis — walking-radius circles from a chosen origin within a time budget.',
}

function getLineColor(ref, routeType) {
  if (LINE_COLORS[ref]) return LINE_COLORS[ref]
  if (routeType === 'tram') return LINE_COLORS.tram
  return '#888'
}

function haversine(c1, c2) {
  const R = 6371, r = d => d * Math.PI / 180
  const dlat = r(c2[1]-c1[1]), dlon = r(c2[0]-c1[0])
  const a = Math.sin(dlat/2)**2 + Math.cos(r(c1[1]))*Math.cos(r(c2[1]))*Math.sin(dlon/2)**2
  return R * 2 * Math.asin(Math.sqrt(a))
}

function computeAllStopData(stopData, lineData, destCoords) {
  const output = {}
  for (const [osmId, stopInfo] of Object.entries(stopData)) {
    if (!stopInfo.routes?.length) continue
    const validOptions = []
    const wrongDirOptions = []
    for (const { line, direction } of stopInfo.routes) {
      const lineInfo = lineData[line]
      if (!lineInfo) continue
      const ordered = lineInfo.directions[direction]
      if (!ordered) continue
      let bestDist = Infinity, alightEntry = null
      for (const entry of ordered) {
        if (entry.snap_dist >= HOME_SNAP_M) continue
        const sd = stopData[entry.id]
        if (!sd) continue
        const d = haversine(sd.coords, destCoords)
        if (d < bestDist) { bestDist = d; alightEntry = entry }
      }
      if (!alightEntry) continue
      const alightStop = stopData[alightEntry.id]
      if (!alightStop) continue
      const walkMin = haversine(alightStop.coords, destCoords) / WALK_SPEED_KMH * 60
      if (walkMin > MAX_ALIGHT_WALK_MIN) continue
      const boardEntry = ordered.find(e => e.id === osmId)
      if (!boardEntry) continue
      if (boardEntry.cum_km > alightEntry.cum_km + 0.01) {
        wrongDirOptions.push({ line, direction,
          alight_id: alightEntry.id, alight_name: alightStop.name,
          walk_min: Math.round(walkMin * 10) / 10,
        })
        continue
      }
      const transitMin = boardEntry.id === alightEntry.id
        ? 0
        : (alightEntry.cum_km - boardEntry.cum_km) / (lineInfo.speed_kmh / 1.2) * 60
      if (transitMin < 0) continue
      const total = transitMin + walkMin
      validOptions.push({
        line, direction,
        transit_min: Math.round(transitMin * 10) / 10,
        walk_min:    Math.round(walkMin * 10) / 10,
        alight_id:   alightEntry.id,
        alight_name: alightStop.name,
        total:       Math.round(total * 10) / 10,
        coords:      stopInfo.coords,
      })
    }
    if (!validOptions.length && !wrongDirOptions.length) continue
    validOptions.sort((a, b) => a.total - b.total)
    output[osmId] = {
      name:          stopInfo.name,
      coords:        stopInfo.coords,
      stop_type:     stopInfo.stop_type,
      best:          validOptions[0] || null,
      allOptions:    validOptions,
      wrongDirRoutes: wrongDirOptions,
      opposite_ids:  stopInfo.opposite_ids || {},
    }
  }
  return output
}

// ── InfoTip ───────────────────────────────────────────────────────────────────
function InfoTip({ text }) {
  const [clickOpen, setClickOpen] = useState(false)
  const [hoverOpen, setHoverOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const btnRef = useRef(null)
  const wrapRef = useRef(null)
  const isMobile = () => window.matchMedia('(max-width: 768px)').matches
  useEffect(() => {
    if (!clickOpen) return
    const handler = (e) => { if (!wrapRef.current?.contains(e.target)) setClickOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [clickOpen])
  const open = isMobile() ? clickOpen : (hoverOpen || clickOpen)
  const updatePos = () => {
    if (!btnRef.current) return
    const r = btnRef.current.getBoundingClientRect()
    setPos({ top: r.top + r.height / 2, left: r.right + 6 })
  }
  return (
    <span className="info-tip-wrap" ref={wrapRef}
      onMouseEnter={() => { if (!isMobile()) { updatePos(); setHoverOpen(true) } }}
      onMouseLeave={() => setHoverOpen(false)}>
      <button className="info-tip-btn" ref={btnRef}
        onClick={() => { updatePos(); setClickOpen(v => !v) }}>?</button>
      {open && (
        <div className="info-tip-box" style={isMobile() ? {} : {
          position: 'fixed', top: pos.top, left: pos.left,
          transform: 'translateY(-50%)', margin: 0
        }}>{text}</div>
      )}
    </span>
  )
}

// ── GeoSearch ─────────────────────────────────────────────────────────────────
function GeoSearch({ placeholder, icon, iconColor, onSelect, onClear, onRegisterClear, initialLabel, label }) {
  const [query, setQuery] = useState(initialLabel || '')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const debounceRef = useRef(null)
  const inputRef = useRef(null)
  const wrapRef = useRef(null)

  useEffect(() => { if (label !== undefined) setQuery(label) }, [label])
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
        <span className="geo-pin" style={{ color: iconColor || '#64748b' }}>{icon || '📍'}</span>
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

// ── Chevron icon components (expand = arrows-out, collapse = arrows-in) ─────
const ChevronExpand = ({ size = '13px', style }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height={size} width={size} fill="currentColor" style={style}>
    <path d="M12,21.45L7.01,16.46l1.9-1.89L12,17.66l3.09-3.09l1.9,1.89L12,21.45ZM8.91,9.49L7.01,7.6L12,2.61L16.99,7.6l-1.9,1.89L12,6.4L8.91,9.49Z"/>
  </svg>
)
const ChevronCollapse = ({ size = '13px', style }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height={size} width={size} fill="currentColor" style={style}>
    <path d="M8.9,20.45L7.05,18.6L12,13.65l4.95,4.95L15.1,20.45L12,17.35l-3.1,3.1ZM12,10.35L7.05,5.4L8.9,3.55L12,6.65l3.1-3.1L16.95,5.4L12,10.35Z"/>
  </svg>
)

// ── District checkboxes ───────────────────────────────────────────────────────
function DistrictPanel({ sentiment, onChange, onSelectAll, onClearAll, savedPins, districtFeatures, pinFilters, pinPassesFilters }) {
  const [expandedDistrict, setExpandedDistrict] = useState(null)
  const keys = Object.keys(DISTRICT_NAMES)
  const allPlus  = onSelectAll && keys.every(k => (sentiment[k] ?? 0) === 1)
  const allMinus = onClearAll  && keys.every(k => (sentiment[k] ?? 0) === -1)

  const handleSelectAll = () => {
    if (allPlus) {
      onSelectAll && onChange && keys.forEach(k => onChange(k, 0))
    } else {
      onSelectAll()
    }
  }
  const handleClearAll = () => {
    if (allMinus) {
      onClearAll && onChange && keys.forEach(k => onChange(k, 0))
    } else {
      onClearAll()
    }
  }

  // compute pins-per-district once per render (pins and features are small)
  const pinsByDistrict = useMemo(() => {
    const result = {}
    const visiblePins = (pinFilters?.length && pinPassesFilters)
      ? savedPins.filter(p => pinPassesFilters(p, pinFilters))
      : savedPins
    if (!visiblePins?.length || !districtFeatures?.length) return result
    visiblePins.forEach(pin => {
      try {
        const pt = turf.point(pin.coords)
        const feat = districtFeatures.find(f => turf.booleanPointInPolygon(pt, f))
        const num = feat?.properties?.districtNum
        if (!num) return
        if (!result[num]) result[num] = { total: 0, byColor: {} }
        result[num].total++
        const colorId = pin.colorId || 'yellow'
        result[num].byColor[colorId] = (result[num].byColor[colorId] || 0) + 1
      } catch {}
    })
    return result
  }, [savedPins, districtFeatures, pinFilters, pinPassesFilters])

  return (
    <>

      <div className="dp-grid">
      {Object.entries(DISTRICT_NAMES).map(([num, name]) => {
        const val = sentiment[num] ?? 0
        const distPins = pinsByDistrict[num]
        const isOpen = expandedDistrict === num
        return (
          <div key={num} className="dp-district-block">
            <div className="dp-row">
              <span className="dp-num">{num}</span>
              <span className="dp-name">{name}</span>
              {distPins && (
                <button
                  className={'dp-pin-count-btn' + (isOpen ? ' open' : '')}
                  onClick={() => setExpandedDistrict(isOpen ? null : num)}
                  title={isOpen ? 'Collapse' : `${distPins.total} pin${distPins.total !== 1 ? 's' : ''} in this district`}>
                  <span className="dp-pin-count-num">{distPins.total}</span>
                  <span className="dp-pin-count-chevron">{isOpen ? '▾' : '▸'}</span>
                </button>
              )}
              <div className="dp-checks">
                <input type="checkbox" checked={val === 1} onChange={() => onChange(num, val === 1 ? 0 : 1)} />
                <span className="dp-plus">+</span>
                <input type="checkbox" checked={val === -1} onChange={() => onChange(num, val === -1 ? 0 : -1)} />
                <span className="dp-minus">-</span>
              </div>
            </div>
            {distPins && isOpen && (
              <div className="dp-pin-breakdown">
                <div className="dp-pin-breakdown-total">
                  PINS <span style={{color:'#334155',fontWeight:700}}>{distPins.total}</span>
                </div>
                {PIN_COLORS.filter(c => distPins.byColor[c.id]).map(c => (
                  <div key={c.id} className="dp-pin-breakdown-row">
                    <span className="dp-pin-breakdown-dot" style={{color: c.fill}}>&#9679;</span>
                    <span className="dp-pin-breakdown-label">{c.label}</span>
                    <span className="dp-pin-breakdown-count">{distPins.byColor[c.id]}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
    </>
  )
}

// ── WelcomeLightbox ───────────────────────────────────────────────────────────
function WelcomeLightbox({ onClose, onStart, helpOnly, initialDest, initialBudget }) {
  const [dest, setDest] = useState(initialDest || DEFAULT_DEST)
  const [budget, setBudget] = useState(initialBudget || 30)
  const [importMode, setImportMode] = useState(false)
  const [importText, setImportText] = useState('')
  const pct = ((budget - 5) / 55 * 100).toFixed(1)

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox welcome-lightbox">
        <div className="lightbox-header">
          <div className="welcome-title-row nav-title-main" style={{display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center"}}>
            {WIEN_LOGO}
            <span>Wien Social Data Map</span>
          </div>
          <button className="lightbox-close" onClick={onClose}>&#10005;</button>
        </div>

        <p className="lightbox-desc welcome-intro">
          This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Switch into Transmission mode to analyze transit reach from any origin: every reachable stop within your time budget shows a walking-radius circle, and the panel counts how many of your saved pins fall within range.
        </p>
        <strong style={{color:'#1e293b', fontSize: "14px"}}>Use cases:</strong>
        <ul className="welcome-usecases">
          <li><strong style={{color:'#334155'}}>Apartment hunting</strong> - find every neighborhood reachable from your workplace within your commute budget; color-code listings by preference</li>
          <li><strong style={{color:'#334155'}}>15-minute city analysis</strong> - set a residential address as origin and map which destinations fall within a self-sufficient radius by transit and foot</li>
          <li><strong style={{color:'#334155'}}>Event dispersal</strong> - approximate the transit corridors attendees use leaving a venue, based on reachable stops at a given time budget</li>
          <li><strong style={{color:'#334155'}}>Community planning</strong> - overlay OSM points of interest (shops, places of worship, clinics, parks) across selected districts to identify service gaps or clustering</li>
        </ul>

        {!helpOnly && !importMode && (
          <>
            <div className="lightbox-actions welcome-actions">
              <button className="lightbox-btn" onClick={() => setImportMode(true)}>
                Import previous session
              </button>
              <button className="lightbox-btn primary" onClick={() => onStart({ dest, budget })}>
                Get started &#8594;
              </button>
            </div>
          </>
        )}

        {!helpOnly && importMode && (
          <>
            <div style={{display:'flex', justifyContent:'space-between', gap:'8px'}}>
              <button className="lightbox-btn" onClick={() => setImportMode(false)}>&#8592; Back</button>
              <button className="lightbox-btn" onClick={async () => {
                const r = await fetch('/demo.json'); const txt = await r.text()
                setImportText(txt)
              }}>Load demo data</button>
            </div>
            <p className="lightbox-desc">Paste a previously exported JSON to restore your pins and district preferences.</p>
            <textarea className="lightbox-textarea"
              style={{minHeight: '52px'}}
              value={importText}
              placeholder='{"savedPins": [...], "sentiment": {...}}'
              onChange={e => setImportText(e.target.value)}
              spellCheck={false} />
            <div className="lightbox-actions">
              <button className="lightbox-btn primary" onClick={() => onStart({ dest, budget, importJson: importText })}>
                Import &amp; start
              </button>
            </div>
          </>
        )}

        {helpOnly && (
          <>
            <div className="help-sections">
              <div className="help-section">
                <p>This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Switch into Transmission mode to analyze transit reach from any origin: every reachable stop within your time budget shows a walking-radius circle, and the panel counts how many of your saved pins fall within range.</p>
                <p style={{marginTop:'6px'}}><strong>Use cases:</strong> Apartment hunting &middot; 15-minute city analysis &middot; Event dispersal &middot; Community planning</p>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#127758; Map Mode</div>
                <p>The base layer for exploring Vienna. Switch the mode selector to MAP to hide transit overlays and focus on locations and districts.</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Add pins</strong> - search an address in the top bar and click Save. Pins appear in the left panel where you can rename them, add a link, and color-code by preference. Click a pin name to fly to it; expand the chevron to edit or delete.</li>
                  <li><strong>OSM Overpass</strong> - open the OSM panel from the header, write an <a href="https://overpass-turbo.eu" target="_blank" rel="noopener noreferrer" style={{color:'#6366f1'}}>Overpass QL</a> query, and results are plotted as markers. Use <code style={{fontSize:'10px',background:'rgba(0,0,0,0.06)',padding:'1px 4px',borderRadius:'3px'}}>{'{{bbox}}'}</code> for the visible map bounds, or filter by district using the callout. Multiple named queries run in sequence and appear as separate sets in the panel.</li>
                  <li><strong>Import / Export</strong> - Export saves your pins and district preferences as JSON. Import restores a previous session; add <code style={{fontSize:'10px',background:'rgba(0,0,0,0.06)',padding:'1px 4px',borderRadius:'3px'}}>"integration": "update"</code> to merge rather than replace.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#128506; Districts</div>
                <p>Mark districts as preferred (+) or to avoid (-) from the Districts panel. The map shades them green or red. District preferences export with your session and can be used to scope Overpass queries.</p>
              </div>
            </div>
            <div className="lightbox-actions">
              <button className="lightbox-btn primary" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const mapContainer = useRef(null)
  const map = useRef(null)
  const destMarkerRef = useRef(null)
  const poiMarkerRef = useRef(null)
  const popupRef = useRef(null)
  const poiGeoSearchRef = useRef(null)

  const [dest, setDest] = useState(DEFAULT_DEST)
  const [timeBudget, setTimeBudget] = useState(30)
  const [mapReady, setMapReady] = useState(false)
  const [rawData, setRawData] = useState(null)
  const [stopResults, setStopResults] = useState(null)
  const [clickedStop, setClickedStop] = useState(null)
  const [sentiment, setSentiment] = useState(DEFAULT_SENTIMENT)
  const [showDistricts, setShowDistricts] = useState(true)
  const [districtFeatures, setDistrictFeatures] = useState([])
  const [savedPins, setSavedPins] = useState([])
  const savedPinsRef = useRef([])
  useEffect(() => { savedPinsRef.current = savedPins }, [savedPins])

  const [pendingPoi, setPendingPoi] = useState(null)
  const [expandedPinId, setExpandedPinId] = useState(null)
  const [lightbox, setLightbox] = useState(null)
  const [overpassQuerySets, setOverpassQuerySets] = useState([]) // [{name, query, pins:[]}]
  const [activeQueryIdx, setActiveQueryIdx] = useState(0)
  const overpassMarkerRefs = useRef({})  // keyed by `${queryIdx}_${pinId}`
  // districtFeaturesRef: used in synchronous event callbacks where stale state would cause missed PIP checks.
  // districtFeatures state: triggers re-renders in DistrictPanel and useMemo deps. Both are set together on load.
  const districtFeaturesRef = useRef([])
  const [overpassSearching, setOverpassSearching] = useState(false)
  const [overpassSearchProgress, setOverpassSearchProgress] = useState(null) // {current, total}
  const [overpassNotif, setOverpassNotif] = useState(null) // {type:'success'|'error', msg:string}
  const [overpassTooltipId, setOverpassTooltipId] = useState(null)
  const [savedOsmTooltipId, setSavedOsmTooltipId] = useState(null)
  const [overpassColorPickId, setOverpassColorPickId] = useState(null)
  const [saveAllColor, setSaveAllColor] = useState(PIN_COLORS[0].id)
  const [transportOpen, setTransportOpen] = useState(true)  // Transportation Settings collapsible
  const [tramExpanded, setTramExpanded] = useState(false)
  const [transStopBreakdownOpen, setTransStopBreakdownOpen] = useState(false)  // Tram lines callout in legend
  const [legendFilter, setLegendFilter] = useState({ pos: true, neg: true, neu: true })
  const [disabledLines, setDisabledLines] = useState(new Set())  // line refs that are toggled OFF
  const [transWalkMin, setTransWalkMin] = useState(5)   // Transportation mode walk-radius minutes
  const [stationCirclesActive, setStationCirclesActive] = useState(false)  // show only while dragging slider
  const stationCirclesActiveRef = useRef(false)
  const suppressPopupCloseRef = useRef(false)
  const [showSaveAllPicker, setShowSaveAllPicker] = useState(false)
  const overpassLastRef = useRef({ query: '', error: null, sentiment: null })  // persists query/error/sentiment across lightbox cycles
  const [lightboxSentiment, setLightboxSentiment] = useState(DEFAULT_SENTIMENT)
  const [overpassLegendOpen, setOverpassLegendOpen] = useState(false)
  const [pinFilters, setPinFilters] = useState([]) // [{combinator, key, value}]
  const [pinFilterOpen, setPinFilterOpen] = useState(false)
  const [pinsVisible, setPinsVisible] = useState(true)
  const [heatmapOn, setHeatmapOn] = useState(false)
  const [heatmapCellM, setHeatmapCellM] = useState(500)
  const [heatmapOpen, setHeatmapOpen] = useState(true)
  const [showHeatmapBreakdown, setShowHeatmapBreakdown] = useState(false)
  const [showPinsNearBreakdown, setShowPinsNearBreakdown] = useState(false)
  const [exportMetaKeys, setExportMetaKeys] = useState([])
  const [exportMetaCalloutOpen, setExportMetaCalloutOpen] = useState(false)
  const [heatmapTX, setHeatmapTX] = useState(0) // 0-1 fraction of cell width
  const [heatmapTY, setHeatmapTY] = useState(0) // 0-1 fraction of cell height
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.30)
  const [mapMode, setMapMode] = useState('MAP') // MAP | TRANSPORTATION | TRANSMISSION
  const [transmissionOpen, setTransmissionOpen] = useState(true)
  const [savedPinsOpen, setSavedPinsOpen] = useState(true)
  const [scrollToPinId, setScrollToPinId] = useState(null)
  const [highlightPinId, setHighlightPinId] = useState(null)
  const pinListRef = useRef(null)

  // When a map marker is clicked, open the pin list, scroll to the entry, and highlight it.
  // requestAnimationFrame defers the DOM query until after setSavedPinsOpen(true) has caused
  // a re-render and the pin list is visible -- querying immediately would find no element.
  useEffect(() => {
    if (!scrollToPinId) return
    setSavedPinsOpen(true)
    requestAnimationFrame(() => {
      const el = pinListRef.current?.querySelector(`[data-pin-id="${scrollToPinId}"]`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setHighlightPinId(scrollToPinId)
      setScrollToPinId(null)
    })
  }, [scrollToPinId])

  // Show only markers belonging to the active query set
  useEffect(() => {
    Object.entries(overpassMarkerRefs.current).forEach(([, entry]) => {
      if (entry.qi === activeQueryIdx) {
        if (map.current) entry.marker.addTo(map.current)
      } else {
        entry.marker.remove()
      }
    })
  }, [activeQueryIdx])

  // Backfill markers for pins imported before map was ready (marker === null)
  useEffect(() => {
    if (!mapReady) return
    const markerless = savedPinsRef.current.filter(p => !p.marker)
    if (markerless.length === 0) return
    setSavedPins(prev => prev.map(pin => {
      if (pin.marker) return pin
      const c = PIN_COLORS.find(x => x.id === pin.colorId) || PIN_COLORS[0]
      const el = makePinEl(c.fill, c.stroke, 'saved-pin')
      const id = pin.id
      el.addEventListener('click', () => {
        setScrollToPinId(id)
      })
      const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(pin.coords).addTo(map.current)
      return { ...pin, marker }
    }))
  }, [mapReady])

  // Returns true if pin passes the combined filter ruleset.
  // Filters are grouped by key. Within each key:
  //   == rows union (pin must match at least one, if any == rows exist)
  //   != rows intersect as exclusions (pin must not match any)
  // Across different keys the groups are ANDed together.
  const pinPassesFilters = (pin, filters) => {
    // combinators: & = AND include, | = OR include, &! = AND exclude, |! = OR exclude
    const active = filters.filter(f => f.key)
    if (active.length === 0) return true
    const val = key => {
      const raw = pin.metadata ? pin.metadata[key] : undefined
      return raw != null ? String(raw).toLowerCase() : null
    }
    const matches = (key, v) => { const s = val(key); return s != null && (v === '' || s.includes(v.toLowerCase())) }
    // Process & and &! first (they can veto outright)
    for (const f of active) {
      if (f.combinator === '&' && !matches(f.key, f.value)) return false
      if (f.combinator === '&!' && matches(f.key, f.value)) return false
    }
    // Then | and |!: if any | rows exist, at least one must match
    const orInc = active.filter(f => f.combinator === '|')
    if (orInc.length > 0 && !orInc.some(f => matches(f.key, f.value))) return false
    // |! : if any match, exclude
    const orExc = active.filter(f => f.combinator === '|!')
    if (orExc.some(f => matches(f.key, f.value))) return false
    return true
  }

  // Show/hide saved pin markers based on active pinFilters and pinsVisible toggle
  useEffect(() => {
    savedPins.forEach(pin => {
      const visible = pinsVisible && pinPassesFilters(pin, pinFilters)
      if (!pin.marker) return
      if (visible) {
        if (map.current) pin.marker.addTo(map.current)
      } else {
        pin.marker.remove()
      }
    })
  }, [pinFilters, savedPins, pinsVisible])

  // Heatmap grid: build & update when relevant state changes
  useEffect(() => {
    if (!mapReady || !map.current?.getSource('heatmap-grid')) return
    // Grid heatmap only for MAP mode; TRANSPORTATION uses per-stop coloring
    if (!heatmapOn || savedPins.length === 0 || mapMode === 'TRANSPORTATION' || mapMode === 'TRANSMISSION') {
      map.current.getSource('heatmap-grid').setData({ type:'FeatureCollection', features:[] })
      map.current.setLayoutProperty('heatmap-grid-fill', 'visibility', 'none')
      return
    }
    map.current.setLayoutProperty('heatmap-grid-fill', 'visibility', 'visible')
    // Vienna bounding box (generous)
    const LNG_MIN = 16.17, LNG_MAX = 16.60, LAT_MIN = 48.10, LAT_MAX = 48.34
    const cellKm = heatmapCellM / 1000
    // Approximate degrees per cellKm at Vienna's latitude
    const dLat = cellKm / 111.32
    const dLng = cellKm / (111.32 * Math.cos(48.22 * Math.PI / 180))
    // Grid uses ALL filtered pins regardless of pinsVisible toggle
    const gridPins = savedPins.filter(p => pinPassesFilters(p, pinFilters))
    // Apply translation offset (fraction of cell)
    const offLng = heatmapTX * dLng
    const offLat = heatmapTY * dLat
    // Helper: floor-mod that returns non-negative remainder
    const fmod = (a, b) => ((a % b) + b) % b
    // First pass: assign each pin to an offset bin.
    // Shift the coordinate space by -offset before flooring so the grid cells
    // move with the offset; fmod keeps the index non-negative when offset > 0
    // causes a negative intermediate value.
    const cellCounts = new Map()
    for (const pin of gridPins) {
      const [pLng, pLat] = pin.coords
      const col = Math.floor(fmod(pLng - LNG_MIN - offLng, (LNG_MAX - LNG_MIN)) / dLng)
      const row = Math.floor(fmod(pLat - LAT_MIN - offLat, (LAT_MAX - LAT_MIN)) / dLat)
      const key = `${col},${row}`
      cellCounts.set(key, (cellCounts.get(key) || 0) + 1)
    }
    if (cellCounts.size === 0) {
      map.current.getSource('heatmap-grid').setData({ type:'FeatureCollection', features:[] })
      return
    }
    // Find max for normalised color ramp
    let maxCount = 0
    cellCounts.forEach(v => { if (v > maxCount) maxCount = v })
    // Build features — polygon origin = offset grid origin + col/row
    const features = []
    cellCounts.forEach((count, key) => {
      const [col, row] = key.split(',').map(Number)
      const minLng = LNG_MIN + offLng + col * dLng
      const maxLng2 = minLng + dLng
      const minLat = LAT_MIN + offLat + row * dLat
      const maxLat2 = minLat + dLat
      // Per-color breakdown using same offset bins
      const byColor = {}
      for (const pin of gridPins) {
        const [pLng, pLat] = pin.coords
        const c2 = Math.floor(fmod(pLng - LNG_MIN - offLng, (LNG_MAX - LNG_MIN)) / dLng)
        const r2 = Math.floor(fmod(pLat - LAT_MIN - offLat, (LAT_MAX - LAT_MIN)) / dLat)
        if (c2 === col && r2 === row) {
          byColor[pin.colorId] = (byColor[pin.colorId] || 0) + 1
        }
      }
      features.push({
        type:'Feature',
        geometry:{ type:'Polygon', coordinates:[[
          [minLng, minLat],[maxLng2, minLat],[maxLng2, maxLat2],[minLng, maxLat2],[minLng, minLat]
        ]]},
        properties:{ count, maxCount, byColor: JSON.stringify(byColor) }
      })
    })
    map.current.getSource('heatmap-grid').setData({ type:'FeatureCollection', features })
    map.current.setPaintProperty('heatmap-grid-fill', 'fill-opacity', heatmapOpacity)
  }, [heatmapOn, mapMode, savedPins, pinFilters, heatmapCellM, heatmapTX, heatmapTY, heatmapOpacity, mapReady, pinPassesFilters])

  useEffect(() => { setLightbox({ mode: 'welcome' }) }, [])

  // When the overpass lightbox opens with a saved sentiment (after error), restore it
  useEffect(() => {
    if (lightbox?.mode === 'overpass' && lightbox?.sentiment) {
      setLightboxSentiment(lightbox.sentiment)
    }
  }, [lightbox?.mode])

  useEffect(() => {
    Promise.all([
      fetch('/stop_data.json').then(r => r.json()),
      fetch('/line_data.json').then(r => r.json()),
    ]).then(([stopData, lineData]) => setRawData({ stopData, lineData }))
  }, [])

  useEffect(() => {
    if (!rawData) return
    setStopResults(computeAllStopData(rawData.stopData, rawData.lineData, dest.coords))
  }, [rawData, dest])

  useEffect(() => {
    if (!mapReady) return
    destMarkerRef.current?.setLngLat(dest.coords)
    map.current?.flyTo({ center: dest.coords, zoom: 12, duration: 800 })
  }, [dest, mapReady])

  useEffect(() => {
    if (!mapReady || !map.current?.getSource('districts')) return
    const expr = ['case']
    for (const [num, val] of Object.entries(sentiment)) {
      if (val === 1)  expr.push(['==', ['get','districtNum'], num], '#4ade80')
      else if (val === -1) expr.push(['==', ['get','districtNum'], num], '#f87171')
      else expr.push(['==', ['get','districtNum'], num], '#94a3b8')
    }
    expr.push('#94a3b8')
    map.current.setPaintProperty('districts-fill', 'fill-color', expr)
    map.current.setPaintProperty('districts-border', 'line-color', expr)
  }, [sentiment, mapReady])

  useEffect(() => {
    if (map.current) return
    if (!MAPBOX_TOKEN || MAPBOX_TOKEN === 'pk.your_token_here') { console.error('No Mapbox token'); return }
    mapboxgl.accessToken = MAPBOX_TOKEN
    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: 'mapbox://styles/mapbox/light-v11',
      center: DEFAULT_DEST.coords, zoom: 12,
      preserveDrawingBuffer: true,
    })
    map.current.on('error', e => console.error('Mapbox:', e.error))
    map.current.on('load', async () => {
      const [stops, lines, districts] = await Promise.all([
        fetch('/wiener_linien_stops.geojson').then(r => r.json()),
        fetch('/wiener_linien_lines.geojson').then(r => r.json()),
        fetch('/vienna_districts.geojson').then(r => r.json()).catch(() => null),
      ])
      map.current.addSource('walking-circles', { type:'geojson', data:{ type:'FeatureCollection', features:[] } })
      map.current.addLayer({ id:'walking-circles-fill', type:'fill', source:'walking-circles',
        paint:{ 'fill-color':'#6366f1', 'fill-opacity':0.06 } })
      map.current.addLayer({ id:'walking-circles-border', type:'line', source:'walking-circles',
        paint:{ 'line-color':'#6366f1', 'line-width':1, 'line-opacity':0.3 } })
      // Per-station walking circles for Transportation mode
      map.current.addSource('station-circles', { type:'geojson', data:{ type:'FeatureCollection', features:[] } })
      map.current.addLayer({ id:'station-circles-fill', type:'fill', source:'station-circles',
        layout:{ visibility:'none' },
        paint:{ 'fill-color':'#6366f1', 'fill-opacity':0.06 } })
      map.current.addLayer({ id:'station-circles-border', type:'line', source:'station-circles',
        layout:{ visibility:'none' },
        paint:{ 'line-color':'#6366f1', 'line-width':1, 'line-opacity':0.3 } })
      // Single-stop click circle for Transportation mode
      map.current.addSource('clicked-stop-circle', { type:'geojson', data:{ type:'FeatureCollection', features:[] } })
      map.current.addLayer({ id:'clicked-stop-circle-fill', type:'fill', source:'clicked-stop-circle',
        paint:{ 'fill-color':'#6366f1', 'fill-opacity':0.12 } })
      map.current.addLayer({ id:'clicked-stop-circle-border', type:'line', source:'clicked-stop-circle',
        paint:{ 'line-color':'#6366f1', 'line-width':3, 'line-opacity':0.85 } })
      // Heatmap grid layer (pin density)
      map.current.addSource('heatmap-grid', { type:'geojson', data:{ type:'FeatureCollection', features:[] } })
      map.current.addLayer({ id:'heatmap-grid-fill', type:'fill', source:'heatmap-grid',
        paint:{
          'fill-color': ['interpolate',['linear'],
            ['/', ['get','count'], ['max', ['get','maxCount'], 1]],
            0,'#ffffff', 0.25,'#fef08a', 0.5,'#f97316', 0.75,'#ef4444', 1,'#b91c1c'],
          'fill-opacity': 0.20,
        }
      })
      // Bold walking-circle for the selected Transmission-mode stop
      map.current.addSource('selected-walking-circle', { type:'geojson', data:{ type:'FeatureCollection', features:[] } })
      map.current.addLayer({ id:'selected-walking-circle-fill', type:'fill', source:'selected-walking-circle',
        paint:{ 'fill-color':'#6366f1', 'fill-opacity':0.18 } })
      map.current.addLayer({ id:'selected-walking-circle-border', type:'line', source:'selected-walking-circle',
        paint:{ 'line-color':'#6366f1', 'line-width':3, 'line-opacity':0.9 } })
      if (districts) {
        const sp = districts.features[0]?.properties || {}
        const numKey = ['ref','BEZNR','BEZ','district'].find(k => sp[k] !== undefined && /^\d+$/.test(String(sp[k])))
        const nameKey = ['name','NAMEG','NAMETEXT','NAME','BEZNAME'].find(k => sp[k] !== undefined)
        districts.features = districts.features.map(f => ({
          ...f, properties: { ...f.properties,
            districtNum: String(f.properties[numKey]||'').replace(/\D/g,''),
            districtName: f.properties[nameKey] || '',
          }
        }))
        districtFeaturesRef.current = districts.features.filter(f => f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon')
        setDistrictFeatures(districtFeaturesRef.current)
        map.current.addSource('districts', { type:'geojson', data:districts })
        map.current.addLayer({ id:'districts-fill', type:'fill', source:'districts',
          paint:{ 'fill-color':'#94a3b8', 'fill-opacity':0.15 } })
        map.current.addLayer({ id:'districts-border', type:'line', source:'districts',
          paint:{ 'line-color':'#94a3b8', 'line-width':1.5, 'line-opacity':0.6 } })
        map.current.addLayer({ id:'districts-label', type:'symbol', source:'districts',
          layout:{ 'text-field':['get','districtName'], 'text-size':11,
            'text-font':['DIN Pro Medium','Arial Unicode MS Regular'] },
          paint:{ 'text-color':'rgba(30,41,59,0.75)',   'text-halo-color':'rgba(255,255,255,0.9)', 'text-halo-width':2 } })
      }
      const seenRefs = new Set()
      const dedupedLines = { type:'FeatureCollection', features: lines.features
        .filter(f => { const r = f.properties.ref; if (!r || seenRefs.has(r)) return false; seenRefs.add(r); return true })
        .map(f => ({ ...f, properties: { ...f.properties, lineColor: getLineColor(f.properties.ref, f.properties.route) } }))
      }
      map.current.addSource('transit-lines', { type:'geojson', data:dedupedLines })
      map.current.addLayer({ id:'transit-lines-layer', type:'line', source:'transit-lines',
        paint:{ 'line-color':['get','lineColor'],
          'line-width':['case',['==',['get','route'],'subway'],3,1.5], 'line-opacity':0.85 } })
      map.current.addSource('transit-stops', { type:'geojson', data:stops })
      map.current.addLayer({ id:'transit-stops-layer', type:'circle', source:'transit-stops',
        paint:{ 'circle-radius':['interpolate',['linear'],['zoom'],10,2,14,5],
          'circle-color':'#fff', 'circle-stroke-color':'#555', 'circle-stroke-width':1, 'circle-opacity':0.85 } })
      const destEl = document.createElement('div')
      destEl.className = 'dest-pin'
      destEl.innerHTML = '<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="#6366f1" stroke="#c7d2fe" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>'
      destEl.style.display = 'none'  // hidden until TRANSPORTATION/TRANSMISSION mode
      destMarkerRef.current = new mapboxgl.Marker({ element:destEl, anchor:'bottom', draggable:true })
        .setLngLat(DEFAULT_DEST.coords).addTo(map.current)
      destMarkerRef.current.on('dragend', () => {
        const { lng, lat } = destMarkerRef.current.getLngLat()
        setDest({ coords:[lng,lat], label:`${lat.toFixed(5)}, ${lng.toFixed(5)}` })
      })
      map.current.on('mouseenter', 'transit-stops-layer', () => { map.current.getCanvas().style.cursor = 'pointer' })
      map.current.on('mouseleave', 'transit-stops-layer', () => { map.current.getCanvas().style.cursor = '' })
      map.current.on('click', 'transit-stops-layer', e => {
        setClickedStop({ osmId: e.features[0].properties['@id'], stopName: e.features[0].properties.name || '', lngLat: e.lngLat })
      })
      setMapReady(true)
    })
    return () => { map.current?.remove(); map.current = null }
  }, [])

  // Helper: get district sentiment value (1=pos,-1=neg,0=neu) for a stop coords
  const getStopSentiment = useCallback((coords) => {
    const pt = turf.point(coords)
    const feat = districtFeaturesRef.current.find(f => {
      try { return turf.booleanPointInPolygon(pt, f) } catch { return false }
    })
    if (!feat) return 0
    return sentiment[feat.properties.districtNum] ?? 0
  }, [sentiment])

  // Helper: does a stop's district pass the current legend filter?
  const stopPassesLegendFilter = useCallback((coords) => {
    const val = getStopSentiment(coords)
    if (val === 1  && !legendFilter.pos) return false
    if (val === -1 && !legendFilter.neg) return false
    if (val === 0  && !legendFilter.neu) return false
    return true
  }, [getStopSentiment, legendFilter])

  // Helper: does a stop serve at least one enabled line?
  const stopPassesLineFilter = useCallback((stop) => {
    if (!disabledLines.size) return true          // fast path: nothing disabled
    if (!stop.routes?.length) return true         // stop has no route info — keep it
    return stop.routes.some(r => !disabledLines.has(r.line))
  }, [disabledLines])

  // Combined gate: stop must pass both district and line filters
  const stopPasses = useCallback((stop) => {
    if (!stop.coords) return false
    return stopPassesLegendFilter(stop.coords) && stopPassesLineFilter(stop)
  }, [stopPassesLegendFilter, stopPassesLineFilter])

  useEffect(() => {
    if (!mapReady || !stopResults) return
    const circles = []
    for (const [osmId, result] of Object.entries(stopResults)) {
      if (!result.best) continue
      const rawStop = rawData?.stopData?.[osmId]
      if (!rawStop) continue
      // Skip if legend/district filter removes this stop
      if (!stopPassesLegendFilter(rawStop.coords)) continue
      // Keep circle only if at least one valid option uses a non-disabled line
      const hasActiveOption = !disabledLines.size ||
        (result.allOptions || []).some(o => !disabledLines.has(o.line))
      if (!hasActiveOption) continue
      // Use best option from active lines to determine radius
      const activeBest = !disabledLines.size
        ? result.best
        : (result.allOptions || []).filter(o => !disabledLines.has(o.line)).sort((a,b) => a.total - b.total)[0]
      if (!activeBest) continue
      const remaining = timeBudget - activeBest.total
      if (remaining <= 0) continue
      const radiusKm = (remaining / 60) * WALK_SPEED_KMH
      if (radiusKm < 0.05) continue
      try {
        const circle = turf.circle(result.coords, radiusKm, { steps:32, units:'kilometers' })
        circles.push(circle)
      } catch {}
    }
    map.current?.getSource('walking-circles')?.setData({ type:'FeatureCollection', features:circles })
  }, [mapReady, stopResults, rawData, timeBudget, stopPassesLegendFilter, disabledLines])

  // Update station-circles source whenever walk budget, rawData, or legendFilter changes
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
    const features = []
    for (const stop of Object.values(rawData.stopData)) {
      if (!stopPasses(stop)) continue
      try { features.push(turf.circle(stop.coords, radiusKm, { steps: 24, units: 'kilometers' })) } catch {}
    }
    map.current?.getSource('station-circles')?.setData({ type:'FeatureCollection', features })
  }, [mapReady, rawData, transWalkMin, stopPasses])

  // Show/hide transit lines and walking circles based on mapMode
  useEffect(() => {
    if (!mapReady || !map.current) return
    const showTransit = mapMode !== 'MAP'
    const showCircles = mapMode === 'TRANSMISSION'
    const setVis = (id, show) => { try { map.current.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none') } catch {} }
    setVis('transit-lines-layer', showTransit)
    setVis('transit-stops-layer', showTransit)
    setVis('walking-circles-fill', showCircles)
    setVis('walking-circles-border', showCircles)
    // Station circles only shown on slider drag in TRANSPORTATION mode; hide on mode change
    if (!showTransit || mapMode !== 'TRANSPORTATION') {
      setVis('station-circles-fill', false)
      setVis('station-circles-border', false)
      stationCirclesActiveRef.current = false
      setStationCirclesActive(false)
    }
    // Hide origin pin in plain map mode
    if (destMarkerRef.current) {
      destMarkerRef.current.getElement().style.display = mapMode === 'TRANSMISSION' ? '' : 'none'
    }
  }, [mapMode, mapReady])

  // Dim disabled transit lines on the map
  useEffect(() => {
    if (!mapReady) return
    const lineOpacityExpr = disabledLines.size === 0
      ? 0.85
      : ['case',
          ...Array.from(disabledLines).flatMap(ref => [['==', ['get', 'ref'], ref], 0.34]),
          0.85
        ]
    try { map.current?.setPaintProperty('transit-lines-layer', 'line-opacity', lineOpacityExpr) } catch {}
  }, [mapReady, disabledLines])

  // Helper: map a 0-1 normalized value to the heatmap color ramp (white→yellow→orange→red)
  const heatmapColor = useCallback((norm) => {
    if (norm <= 0) return '#ffffff'
    if (norm <= 0.33) {
      const t = norm / 0.33
      // white (#fff) → yellow (#fef08a)
      const r = Math.round(255)
      const g = Math.round(255)
      const b = Math.round(255 - t * (255 - 138))
      return `rgb(${r},${g},${b})`
    }
    if (norm <= 0.66) {
      const t = (norm - 0.33) / 0.33
      // yellow (#fef08a) → orange (#f97316)
      const r = Math.round(254 + t * (249 - 254))
      const g = Math.round(240 - t * (240 - 115))
      const b = Math.round(138 - t * (138 - 22))
      return `rgb(${r},${g},${b})`
    }
    const t = (norm - 0.66) / 0.34
    // orange (#f97316) → red (#b91c1c)
    const r = Math.round(249 - t * (249 - 185))
    const g = Math.round(115 - t * (115 - 28))
    const b = Math.round(22 - t * (22 - 28))
    return `rgb(${r},${g},${b})`
  }, [])

  // Per-stop pin counts for transportation heatmap
  const stopPinCounts = useMemo(() => {
    if (!heatmapOn || mapMode !== 'TRANSPORTATION' || !rawData?.stopData || savedPins.length === 0) return null
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
    const counts = {}
    for (const [osmId, stop] of Object.entries(rawData.stopData)) {
      if (!stopPasses(stop)) continue
      let circle
      try { circle = turf.circle(stop.coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
      let count = 0
      for (const pin of savedPins) {
        if (!pinPassesFilters(pin, pinFilters)) continue
        if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) count++
      }
      counts[osmId] = count
    }
    return counts
  }, [heatmapOn, mapMode, rawData, savedPins, transWalkMin, pinFilters, pinPassesFilters, stopPasses])

  // Per-stop pin counts for transmission heatmap (variable radii based on transit reach)
  const stopPinCountsTransmission = useMemo(() => {
    if (!heatmapOn || mapMode !== 'TRANSMISSION' || !stopResults || savedPins.length === 0) return null
    const gridPins = savedPins.filter(p => pinPassesFilters(p, pinFilters))
    const counts = {}
    for (const [osmId, result] of Object.entries(stopResults)) {
      if (!result.best) continue
      const rawStop = rawData?.stopData?.[osmId]
      if (!rawStop || !stopPasses(rawStop)) continue
      const remaining = timeBudget - result.best.total
      if (remaining <= 0) continue
      const radiusKm = (remaining / 60) * WALK_SPEED_KMH
      if (radiusKm < 0.05) continue
      let circle
      try { circle = turf.circle(result.coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
      let count = 0
      for (const pin of gridPins) {
        if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) count++
      }
      counts[osmId] = count
    }
    return counts
  }, [heatmapOn, mapMode, stopResults, rawData, savedPins, timeBudget, pinFilters, pinPassesFilters, stopPasses])

  // Draw or clear the clicked-stop walk circle (Transportation mode)
  useEffect(() => {
    if (!mapReady) return
    if (!clickedStop || mapMode !== 'TRANSPORTATION') {
      map.current?.getSource('clicked-stop-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const rawStop = rawData?.stopData?.[clickedStop.osmId]
    if (!rawStop?.coords) return
    // Hide circle if all lines at this stop are toggled off
    const hasActiveLine = !disabledLines.size || rawStop.routes?.some(r => !disabledLines.has(r.line))
    if (!hasActiveLine) {
      map.current?.getSource('clicked-stop-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
    try {
      const circle = turf.circle(rawStop.coords, radiusKm, { steps: 48, units: 'kilometers' })
      map.current?.getSource('clicked-stop-circle')?.setData({ type:'FeatureCollection', features:[circle] })
      // If heatmap is on, color the walk circle to match the stop's heatmap color
      if (heatmapOn && stopPinCounts) {
        const maxPins = Math.max(1, ...Object.values(stopPinCounts))
        const count = stopPinCounts[clickedStop.osmId] || 0
        const norm = count / maxPins
        const color = heatmapColor(norm)
        // White stations (no pins) get a light grey border so the circle is visible
        const borderColor = norm === 0 ? '#94a3b8' : color
        map.current?.setPaintProperty('clicked-stop-circle-fill', 'fill-color', color)
        map.current?.setPaintProperty('clicked-stop-circle-border', 'line-color', borderColor)
      } else {
        map.current?.setPaintProperty('clicked-stop-circle-fill', 'fill-color', '#6366f1')
        map.current?.setPaintProperty('clicked-stop-circle-border', 'line-color', '#6366f1')
      }
    } catch {}
  }, [clickedStop, mapMode, mapReady, rawData, transWalkMin, disabledLines, pinFilters, pinPassesFilters, heatmapOn, stopPinCounts, heatmapColor])

  // Draw bold walk circle for clicked stop in Transmission mode
  useEffect(() => {
    if (!mapReady) return
    if (!clickedStop || mapMode !== 'TRANSMISSION') {
      map.current?.getSource('selected-walking-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const result = stopResults?.[clickedStop.osmId]
    if (!result) {
      map.current?.getSource('selected-walking-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    // Best active option (respects disabledLines)
    const activeBest = !disabledLines.size
      ? result.best
      : (result.allOptions || []).filter(o => !disabledLines.has(o.line)).sort((a,b) => a.total - b.total)[0]
    if (!activeBest || activeBest.total >= timeBudget) {
      map.current?.getSource('selected-walking-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const coords = result.coords || rawData?.stopData?.[clickedStop.osmId]?.coords
    if (!coords) return
    const radiusKm = ((timeBudget - activeBest.total) / 60) * WALK_SPEED_KMH
    if (radiusKm < 0.05) return
    try {
      const circle = turf.circle(coords, radiusKm, { steps: 48, units: 'kilometers' })
      map.current?.getSource('selected-walking-circle')?.setData({ type:'FeatureCollection', features:[circle] })
    } catch {}
  }, [clickedStop, mapMode, mapReady, stopResults, rawData, timeBudget, disabledLines])

  useEffect(() => {
    if (!clickedStop || !mapReady) return
    // In Transportation mode: draw walk circle + show popup with station info
    if (mapMode === 'TRANSPORTATION') {
      if (popupRef.current) {
        suppressPopupCloseRef.current = true
        popupRef.current.remove()
        popupRef.current = null
        suppressPopupCloseRef.current = false
      }
      const rawStop = rawData?.stopData?.[clickedStop.osmId]
      const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
      const radiusM = Math.round(radiusKm * 1000)
      const name = rawStop?.name || clickedStop.stopName || 'Station'
      const routes = rawStop?.routes || []
      // Compute pins in this stop's radius
      let pinTotal = 0
      const pinsByColor = {}
      if (rawStop?.coords && savedPinsRef.current.length > 0) {
        try {
          const circle = turf.circle(rawStop.coords, radiusKm, { steps: 48, units: 'kilometers' })
          for (const pin of savedPinsRef.current) {
            if (!pinPassesFilters(pin, pinFilters)) continue
            if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) {
              pinsByColor[pin.colorId] = (pinsByColor[pin.colorId] || 0) + 1
              pinTotal++
            }
          }
        } catch {}
      }
      // Build routes HTML - dim lines toggled off in legend
      const routesHtml = routes.map(r => {
        const bg = LINE_COLORS[r.line] || (rawData?.lineData?.[r.line]?.route_type === 'subway' ? '#555' : LINE_COLORS.tram) || '#888'
        const active = !disabledLines.has(r.line)
        return active
          ? `<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
          <span style="background:${bg};color:#fff;border-radius:3px;font-size:10px;padding:1px 5px;font-weight:600;white-space:nowrap">${r.line}</span>
          <span style="color:#475569">&#8594; ${r.direction}</span>
        </div>`
          : `<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;opacity:0.35">
          <span style="background:${bg};color:#fff;border-radius:3px;font-size:10px;padding:1px 5px;font-weight:400;white-space:nowrap">${r.line}</span>
          <span style="color:#94a3b8">&#8594; ${r.direction}</span>
        </div>`
      }).join('')
      // Build breakdown HTML
      const breakdownRows = PIN_COLORS.filter(c => pinsByColor[c.id]).map(c =>
        `<div style="display:flex;align-items:center;gap:5px;margin-top:3px">
          <span style="color:${c.fill};font-size:10px">&#9679;</span>
          <span style="font-weight:600">${pinsByColor[c.id]}</span>
          <span style="color:#64748b">${c.label}</span>
        </div>`
      ).join('')
      const radiusFmt = formatMetricDist(radiusM)
      const pinSummary = pinTotal > 0
        ? `<div style="margin-top:8px">
            <div style="display:flex;align-items:center;gap:4px">
              <span style="font-size:16px;font-weight:700;color:#1e293b">${pinTotal}</span>
              <span style="color:#64748b">pins within ${radiusFmt} walk</span>
              ${breakdownRows ? `<span id="trans-pin-toggle" style="cursor:pointer;margin-left:2px;color:#94a3b8;font-size:11px">&#9654;</span>` : ''}
            </div>
            <div id="trans-pin-breakdown" style="display:none">${breakdownRows}</div>
          </div>`
        : `<div style="margin-top:8px;color:#94a3b8;font-size:11px">No pins within ${radiusFmt} walk</div>`
      const html = `<strong style="font-size:13px">${name}</strong>
        <div style="margin-top:6px">${routesHtml}</div>
        ${pinSummary}`
      popupRef.current = new mapboxgl.Popup({ closeButton:true, maxWidth:'260px' })
        .setLngLat(clickedStop.lngLat)
        .setHTML(`<div style="font-family:sans-serif;font-size:12px;line-height:1.6">${html}</div>`)
        .addTo(map.current)
      popupRef.current.on('close', () => {
        if (suppressPopupCloseRef.current) return
        setClickedStop(null)
        map.current?.getSource('clicked-stop-circle')?.setData({ type:'FeatureCollection', features:[] })
      })
      // Wire up breakdown toggle
      const toggle = popupRef.current.getElement()?.querySelector('#trans-pin-toggle')
      const breakdown = popupRef.current.getElement()?.querySelector('#trans-pin-breakdown')
      if (toggle && breakdown) {
        toggle.addEventListener('click', () => {
          const open = breakdown.style.display === 'none'
          breakdown.style.display = open ? 'block' : 'none'
          toggle.innerHTML = open ? '&#9660;' : '&#9654;'
        })
      }
      return
    }
    // Transmission mode: existing popup logic
    if (popupRef.current) {
      suppressPopupCloseRef.current = true
      popupRef.current.remove()
      popupRef.current = null
      suppressPopupCloseRef.current = false
    }
    const { osmId, stopName, lngLat } = clickedStop
    const result = stopResults?.[osmId]
    const rawStop = rawData?.stopData?.[osmId]
    let html
    const findOppId = (wd, name) => {
      const oppId = result?.opposite_ids?.[wd.line]
      if (oppId) return oppId
      return Object.keys(stopResults).find(id => {
        if (id === osmId) return false
        if (rawData?.stopData?.[id]?.name !== name) return false
        const oppRoutes = rawData?.stopData?.[id]?.routes || []
        const oppResult = stopResults[id]
        return oppRoutes.some(r => r.line === wd.line) &&
               oppResult?.allOptions?.some(o => o.line === wd.line)
      }) || null
    }
    // Active options: valid routes whose line is not toggled off
    const activeOptions = (result?.allOptions || []).filter(o => !disabledLines.has(o.line))
    const activeBest = activeOptions.sort((a,b) => a.total - b.total)[0] || null
    // validLines: lines that are both reachable AND not disabled (for badge coloring)
    const validLines = new Set(activeOptions.map(o => o.line))
    const name = result?.name || rawStop?.name || stopName

    // Helper: pin count within a stop's walking-radius circles
    const pinsForStop = (coords, radiusKm) => {
      const byColor = {}
      let total = 0
      if (!coords || !savedPinsRef.current.length) return { total, byColor }
      try {
        const circle = turf.circle(coords, radiusKm, { steps: 32, units: 'kilometers' })
        for (const pin of savedPinsRef.current) {
          if (!pinPassesFilters(pin, pinFilters)) continue
          if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) {
            byColor[pin.colorId] = (byColor[pin.colorId] || 0) + 1
            total++
          }
        }
      } catch {}
      return { total, byColor }
    }

    // Build pin count HTML with toggle (shared between cases)
    const pinCountHtml = (coords, radiusKm) => {
      const { total, byColor } = pinsForStop(coords, radiusKm)
      const radiusFmt = formatMetricDist(radiusKm * 1000)
      const rows = PIN_COLORS.filter(c => byColor[c.id]).map(c =>
        `<div style="display:flex;align-items:center;gap:5px;margin-top:3px">
          <span style="color:${c.fill};font-size:10px">&#9679;</span>
          <span style="font-weight:600">${byColor[c.id]}</span>
          <span style="color:#64748b">${c.label}</span>
        </div>`
      ).join('')
      if (total === 0) return `<div style="color:#94a3b8;font-size:11px">No pins within ${radiusFmt} walk</div>`
      return `<div style="display:flex;align-items:center;gap:4px">
        <span style="font-size:16px;font-weight:700;color:#1e293b">${total}</span>
        <span style="color:#64748b">pins within ${radiusFmt} walk</span>
        ${rows ? `<span class="pin-toggle" style="cursor:pointer;margin-left:2px;color:#94a3b8;font-size:11px">&#9654;</span>` : ''}
      </div>
      <div class="pin-breakdown" style="display:none">${rows}</div>`
    }

    // Line badges row: bold/full color for lines that can reach destination AND are not toggled off
    const lineBadges = (routes, activeLines) => routes.map(r => {
      const bg = LINE_COLORS[r.line] || (rawData?.lineData?.[r.line]?.route_type === 'subway' ? '#555' : LINE_COLORS.tram) || '#888'
      const active = (!activeLines || activeLines.has(r.line)) && !disabledLines.has(r.line)
      return active
        ? `<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
        <span style="background:${bg};color:#fff;border-radius:3px;font-size:10px;padding:1px 5px;font-weight:600;white-space:nowrap">${r.line}</span>
        <span style="color:#475569">&#8594; ${r.direction}</span>
      </div>`
        : `<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;opacity:0.35">
        <span style="background:${bg};color:#fff;border-radius:3px;font-size:10px;padding:1px 5px;font-weight:400;white-space:nowrap">${r.line}</span>
        <span style="color:#94a3b8">&#8594; ${r.direction}</span>
      </div>`
    }).join('')

    // Time breakdown: walk to alight stop, then transit (note: walk here = alight-side walk to destination)
    const timeDropdown = (b) => {
      const remaining = timeBudget - b.total
      const withinBudget = remaining > 0
      const radiusM = withinBudget ? Math.round((remaining / 60) * WALK_SPEED_KMH * 1000) : 0
      const statusLine = withinBudget
        ? `<div style="color:#6366f1;margin-top:3px">${radiusM}m remaining walk radius</div>`
        : `<div style="color:#f87171;margin-top:3px">Outside ${timeBudget} min budget</div>`
      const breakdown = `<div class="time-breakdown" style="display:none;margin-top:4px;padding-left:4px;border-left:2px solid #e2e8f0">
        <div style="display:flex;align-items:center;gap:5px;margin-bottom:2px">
          <span style="color:#64748b">Walk to station</span>
          <span style="font-weight:600">${b.walk_min.toFixed(0)} min</span>
        </div>
        <div style="display:flex;align-items:center;gap:5px">
          <span style="color:#64748b">Transit (${b.line})</span>
          <span style="font-weight:600">${b.transit_min.toFixed(0)} min</span>
        </div>
        ${statusLine}
      </div>`
      return `<div style="display:flex;align-items:center;gap:4px;margin-top:8px">
        <span style="font-size:16px;font-weight:700;color:#1e293b">${b.total.toFixed(0)} min</span>
        <span style="color:#64748b">total</span>
        <span class="time-toggle" style="cursor:pointer;color:#94a3b8;font-size:11px;margin-left:2px">&#9654;</span>
      </div>${breakdown}`
    }

    if (result?.allOptions?.length || result?.wrongDirRoutes?.length) {
      const routes = rawStop?.routes || []
      // Show wrong-dir warnings for lines not served usefully here
      let wrongHtml = ''
      for (const wd of (result.wrongDirRoutes || [])) {
        if (validLines.has(wd.line)) continue
        const oppId = findOppId(wd, name)
        if (!oppId) continue
        const oppRoutes = rawData?.stopData?.[oppId]?.routes || []
        const oppRouteForLine = oppRoutes.find(r => r.line === wd.line)
        const oppDir = oppRouteForLine?.direction || stopResults[oppId]?.best?.direction || oppRoutes[0]?.direction || ''
        wrongHtml += `<div class="opp-link" data-id="${oppId}" data-name="${name}" style="color:#fb923c;font-size:11px;margin-top:3px;cursor:pointer">Line ${wd.line}: board opposite platform &#8594; ${oppDir}</div>`
      }

      if (activeBest && activeBest.total < timeBudget) {
        // Normal case: active best option within budget
        const radiusKm = ((timeBudget - activeBest.total) / 60) * WALK_SPEED_KMH
        html = `<strong style="font-size:13px">${name}</strong>
          <div style="margin-top:6px">${lineBadges(routes, validLines)}</div>
          ${wrongHtml}
          ${timeDropdown(activeBest)}
          <div style="margin-top:8px">${pinCountHtml(rawStop?.coords, radiusKm)}</div>`
      } else if (activeBest) {
        // Active lines exist but over budget
        html = `<strong style="font-size:13px">${name}</strong>
          <div style="margin-top:6px">${lineBadges(routes, validLines)}</div>
          ${wrongHtml}
          ${timeDropdown(activeBest)}
          <div style="margin-top:8px;color:#94a3b8;font-size:11px">Outside ${timeBudget} min budget</div>`
      } else if (disabledLines.size && result.allOptions?.length) {
        // All valid lines are toggled off
        const disabledUsed = [...new Set(result.allOptions.map(o => o.line))].filter(l => disabledLines.has(l))
        const lineList = disabledUsed.map(l => `<span style="background:${LINE_COLORS[l] || '#888'};color:#fff;border-radius:3px;font-size:10px;padding:1px 5px;font-weight:600">${l}</span>`).join(' ')
        html = `<strong style="font-size:13px">${name}</strong>
          <div style="margin-top:6px">${lineBadges(routes, validLines)}</div>
          <div style="margin-top:6px;color:#94a3b8;font-size:11px">Lines toggled off: ${lineList}</div>`
      } else {
        // No valid options at all (wrong direction only)
        html = `<strong style="font-size:13px">${name}</strong>
          ${wrongHtml || '<div style="color:#94a3b8;font-size:11px;margin-top:4px">No lines serve this stop within ' + MAX_ALIGHT_WALK_MIN + ' min walk of destination</div>'}`
      }
    } else if (result?.wrongDirRoutes?.length) {
      const wd = result.wrongDirRoutes[0]
      const oppId = findOppId(wd, name)
      const oppResult = oppId ? stopResults[oppId] : null
      const oppBest = oppResult?.best
      const oppRoutes = oppId ? rawData?.stopData?.[oppId]?.routes || [] : []
      const oppRouteForLine = oppRoutes.find(r => r.line === wd.line)
      const oppDir = oppRouteForLine?.direction || oppResult?.best?.direction || oppRoutes[0]?.direction || ''
      const warnHtml = oppId
        ? `<div class="opp-link" data-id="${oppId}" data-name="${name}" style="color:#fb923c;margin-top:4px;cursor:pointer">Board from the opposite platform:<br/>Line ${wd.line} &#8594; ${oppDir}</div>`
        : `<div style="color:#94a3b8;font-size:11px;margin-top:4px">No lines serve this stop within ${MAX_ALIGHT_WALK_MIN} min walk of destination</div>`
      const timeHtml = oppBest ? timeDropdown(oppBest) : ''
      const radiusKm = oppBest && oppBest.total < timeBudget ? ((timeBudget - oppBest.total) / 60) * WALK_SPEED_KMH : 0
      const pinHtml = oppBest ? `<div style="margin-top:8px">${pinCountHtml(rawData?.stopData?.[oppId]?.coords, radiusKm)}</div>` : ''
      html = `<strong style="font-size:13px">${name}</strong>${warnHtml}${timeHtml}${pinHtml}`
    } else if (rawStop) {
      html = `<strong style="font-size:13px">${name}</strong><div style="color:#94a3b8;font-size:11px;margin-top:4px">No lines serve this stop within ${MAX_ALIGHT_WALK_MIN} min walk of destination</div>`
    } else {
      html = `<strong style="font-size:13px">${stopName || 'Stop'}</strong><div style="color:#94a3b8;font-size:11px;margin-top:4px">Bus or regional stop - not on a tracked line</div>`
    }
    popupRef.current = new mapboxgl.Popup({ closeButton:true, maxWidth:'260px' })
      .setLngLat(lngLat)
      .setHTML(`<div style="font-family:sans-serif;font-size:12px;line-height:1.6">${html}</div>`)
      .addTo(map.current)
    popupRef.current.on('close', () => {
      if (suppressPopupCloseRef.current) return
      setClickedStop(null)
    })
    // Wire up interactive elements
    const el = popupRef.current.getElement()
    // Opposite platform links
    el?.querySelectorAll('.opp-link').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault()
        const partnerId = link.getAttribute('data-id')
        const partnerName = link.getAttribute('data-name')
        const partnerStop = rawData?.stopData?.[partnerId]
        if (partnerStop) {
          setClickedStop({ osmId: partnerId, stopName: partnerName, lngLat: { lng: partnerStop.coords[0], lat: partnerStop.coords[1] } })
        }
      })
    })
    // Time breakdown toggle
    const timeToggle = el?.querySelector('.time-toggle')
    const timeBreakdown = el?.querySelector('.time-breakdown')
    if (timeToggle && timeBreakdown) {
      timeToggle.addEventListener('click', () => {
        const open = timeBreakdown.style.display === 'none'
        timeBreakdown.style.display = open ? 'block' : 'none'
        timeToggle.innerHTML = open ? '&#9660;' : '&#9654;'
      })
    }
    // Pin breakdown toggle
    const pinToggle = el?.querySelector('.pin-toggle')
    const pinBreakdown = el?.querySelector('.pin-breakdown')
    if (pinToggle && pinBreakdown) {
      pinToggle.addEventListener('click', () => {
        const open = pinBreakdown.style.display === 'none'
        pinBreakdown.style.display = open ? 'block' : 'none'
        pinToggle.innerHTML = open ? '&#9660;' : '&#9654;'
      })
    }
  }, [clickedStop, stopResults, rawData, timeBudget, mapReady, mapMode, disabledLines, pinFilters, pinPassesFilters])

  const makePinEl = (color, strokeColor, className) => {
    const el = document.createElement('div')
    el.className = className
    el.innerHTML = `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="${color}" stroke="${strokeColor}" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
    return el
  }

  const handlePoiSelect = useCallback(({ coords, label }) => {
    if (!map.current) return
    poiMarkerRef.current?.remove()
    const c0 = PIN_COLORS[0]
    const el = makePinEl(c0.fill, c0.stroke, 'poi-pin')
    poiMarkerRef.current = new mapboxgl.Marker({ element:el, anchor:'bottom' }).setLngLat(coords).addTo(map.current)
    setPendingPoi({ coords, label })
    map.current.flyTo({ center:coords, zoom:14, duration:600 })
  }, [])

  const handlePoiClear = useCallback(() => {
    poiMarkerRef.current?.remove()
    poiMarkerRef.current = null
    setPendingPoi(null)
  }, [])

  const handleSavePin = useCallback(() => {
    if (!pendingPoi || !map.current) return
    const { coords, label } = pendingPoi
    const c = PIN_COLORS[0]
    const el = makePinEl(c.fill, c.stroke, 'saved-pin')
    const id = Date.now()
    const marker = new mapboxgl.Marker({ element:el, anchor:'bottom' }).setLngLat(coords).addTo(map.current)
    el.addEventListener('click', () => setScrollToPinId(id))
    setSavedPins(prev => [...prev, { id, coords, label, name: label.split(',')[0], colorId:'yellow', link:'', marker }])
    setExpandedPinId(id)
    poiMarkerRef.current?.remove()
    poiMarkerRef.current = null
    setPendingPoi(null)
    if (poiGeoSearchRef.current) poiGeoSearchRef.current._clear()
  }, [pendingPoi])

  const handleRenamePin = useCallback((id, name) => {
    setSavedPins(prev => prev.map(p => p.id === id ? { ...p, name } : p))
  }, [])

  const handleColorPin = useCallback((id, colorId) => {
    setSavedPins(prev => prev.map(p => {
      if (p.id !== id) return p
      const c = PIN_COLORS.find(x => x.id === colorId)
      const el = p.marker.getElement()
      el.innerHTML = `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
      return { ...p, colorId }
    }))
  }, [])

  const handleDeletePin = useCallback((id) => {
    setSavedPins(prev => { const pin = prev.find(p => p.id === id); pin?.marker?.remove(); return prev.filter(p => p.id !== id) })
    setExpandedPinId(prev => prev === id ? null : prev)
  }, [])

  const handleLinkPin = useCallback((id, link) => {
    setSavedPins(prev => prev.map(p => p.id === id ? { ...p, link } : p))
  }, [])

  const handleScreenshot = useCallback(() => {
    if (!map.current) return
    try {
      const dataUrl = map.current.getCanvas().toDataURL('image/png')
      setLightbox({ mode: 'screenshot', dataUrl })
    } catch (e) {
      console.error('Screenshot failed:', e)
    }
  }, [])

  const handleExport = useCallback(() => {
    const pinsToExport = pinFilters.length
      ? savedPins.filter(p => pinPassesFilters(p, pinFilters))
      : savedPins
    const filterMeta = exportMetaKeys.filter(k => k !== '')
    const data = {
      savedPins: pinsToExport.map(({ id, coords, label, name, colorId, link, metadata, osmType, osmId }) => {
        let meta = metadata
        if (meta && filterMeta.length > 0) {
          meta = Object.fromEntries(filterMeta.filter(k => k in meta).map(k => [k, meta[k]]))
          if (Object.keys(meta).length === 0) meta = undefined
        }
        return { id, coords, label, name, colorId, link: link || '', ...(meta ? { metadata: meta, osmType, osmId } : {}) }
      }),
      sentiment,
    }
    setLightbox({ mode: 'export', text: JSON.stringify(data, null, 2) })
  }, [savedPins, sentiment, pinFilters, pinPassesFilters, exportMetaKeys])

  /**
   * Build marker+pin objects from a raw JSON pin array and attach them to map.current.
   * @param {object[]} rawPins    - Raw pin data (from export JSON or Overpass save).
   * @param {Set<string>} existingIds - IDs already in savedPins; collisions get a new UUID.
   * @returns {object[]} Pin objects with { ...rawPin, id, marker, metadata }.
   * Side effect: each marker is added to map.current (if the map is ready).
   * Must be called outside a setSavedPins updater -- React StrictMode double-invokes
   * updaters, which would create orphaned markers.
   */
  const buildPins = useCallback((rawPins, existingIds = new Set()) => {
    const seenIds = new Set(existingIds)
    return rawPins.map(p => {
      const c = PIN_COLORS.find(x => x.id === p.colorId) || PIN_COLORS[0]
      const el = makePinEl(c.fill, c.stroke, 'saved-pin')
      let id = p.id
      if (!id || seenIds.has(id)) id = crypto.randomUUID()
      seenIds.add(id)
      el.addEventListener('click', () => {
        setScrollToPinId(id)
      })
      const marker = map.current
        ? new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(p.coords).addTo(map.current)
        : null
      const metadata = p.metadata
        ? Object.fromEntries(Object.entries(p.metadata).map(([k, v]) => [k.toLowerCase(), v]))
        : p.metadata
      return { ...p, id, marker, metadata }
    })
  }, [])

  const handleImport = useCallback((jsonText) => {
    try {
      const data = JSON.parse(jsonText)
      const integration = data.integration || 'set'
      if (Array.isArray(data.savedPins)) {
        if (integration === 'update') {
          // Build pins OUTSIDE setSavedPins updater — React 18 StrictMode double-invokes
          // updater functions, which would call buildPins twice and add orphaned markers to
          // the map that the filter effect never sees (not tracked in state) and can't remove.
          // Use savedPinsRef.current to read current coords synchronously without needing prev.
          const existingCoords = new Set(savedPinsRef.current.map(p => p.coords?.join(',')))
          const fresh = data.savedPins.filter(p => !existingCoords.has(p.coords?.join(',')))
          const added = buildPins(fresh)
          setSavedPins(prev => [...prev, ...added])
          if (data.sentiment) {
            setSentiment(prev => ({ ...prev, ...data.sentiment }))
          }
        } else {
          // set (default): replace everything
          if (data.sentiment) setSentiment(data.sentiment)
          setSavedPins(prev => { prev.forEach(p => p.marker?.remove()); return [] })
          const newPins = buildPins(data.savedPins)
          setSavedPins(newPins)
        }
      } else if (data.sentiment) {
        if (integration === 'update') {
          setSentiment(prev => ({ ...prev, ...data.sentiment }))
        } else {
          setSentiment(data.sentiment)
        }
      }
      setLightbox(null)
    } catch {
      alert('Invalid JSON - please check the data and try again.')
    }
  }, [buildPins])

  const handleWelcomeStart = useCallback(({ dest: newDest, budget, importJson }) => {
    if (newDest) setDest(newDest)
    if (budget) setTimeBudget(budget)
    if (importJson) {
      try {
        const data = JSON.parse(importJson)
        const integration = data.integration || 'set'
        if (Array.isArray(data.savedPins)) {
          if (integration === 'update') {
            // Same fix as handleImport: build outside updater to avoid StrictMode double-invoke
            const existingCoords = new Set(savedPinsRef.current.map(p => p.coords?.join(',')))
            const fresh = data.savedPins.filter(p => !existingCoords.has(p.coords?.join(',')))
            const added = buildPins(fresh)
            setSavedPins(prev => [...prev, ...added])
            if (data.sentiment) setSentiment(prev => ({ ...prev, ...data.sentiment }))
          } else {
            if (data.sentiment) setSentiment(data.sentiment)
            setSavedPins(prev => { prev.forEach(p => p.marker?.remove()); return [] })
            setSavedPins(buildPins(data.savedPins))
          }
        } else if (data.sentiment) {
          if (integration === 'update') setSentiment(prev => ({ ...prev, ...data.sentiment }))
          else setSentiment(data.sentiment)
        }
      } catch {
        alert('Invalid JSON in import - pins were not restored.')
      }
    }
    setLightbox(null)
  }, [])

  // ── Overpass query ──────────────────────────────────────────────────────────
  // Parse multi-query textarea: blocks separated by lines starting with #
  // A line "# Serbia" becomes the query name; block text below it is the QL.
  // A block with no # header gets name "Query N".
  const parseQueryBlocks = (raw) => {
    const lines = raw.split('\n')
    const blocks = []
    let curName = null
    let curLines = []
    const flush = () => {
      const ql = curLines.join('\n').trim()
      if (ql) blocks.push({ name: curName, ql })
      curLines = []
      curName = null
    }
    for (const line of lines) {
      if (/^#/.test(line.trim())) {
        flush()
        curName = line.trim().replace(/^#+\s*/, '').trim() || null
      } else {
        curLines.push(line)
      }
    }
    flush()
    return blocks.map((b, i) => ({ name: b.name || `Query ${i + 1}`, ql: b.ql }))
  }

  const handleOverpassSearch = useCallback(async (query, lbSentiment) => {
    if (!map.current) return
    const b = map.current.getBounds()
    const mapBbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`

    // ── Build targeted queries based on district sentiment priority ─────────────
    // Priority: green districts > red avoidance > {{bbox}} in query > full map bbox
    const usedSentiment = lbSentiment || sentiment
    const greenDistricts = new Set(Object.entries(usedSentiment).filter(([,v]) => v === 1).map(([k]) => k))
    const redDistricts   = new Set(Object.entries(usedSentiment).filter(([,v]) => v === -1).map(([k]) => k))
    // Strip meta settings that conflict with our timeout/server handling
    const stripMeta = q => q.replace(/\[timeout:\d+\]/gi, '').replace(/\[maxsize:\d+\]/gi, '').trim()
    const baseQuery = stripMeta(query)
    const hasBboxPlaceholder = /\{\{bbox\}\}/.test(baseQuery)

    // Build a poly: string from simplified district ring coords
    const districtCoordsRef_current = districtFeaturesRef.current
    const toPoly = (num) => {
      const f = districtCoordsRef_current.find(f => String(f.properties.districtNum) === String(num))
      if (!f) return null
      const rings = f.geometry.type === 'Polygon'
        ? [f.geometry.coordinates[0]]
        : f.geometry.coordinates.map(p => p[0])
      const ring = rings.reduce((a, b) => b.length > a.length ? b : a, rings[0])
      // RDP simplify
      const rdp = (pts, tol) => {
        if (pts.length < 3) return pts
        const perp = (pt, a, b) => {
          const dx = b[0]-a[0], dy = b[1]-a[1], d = dx*dx+dy*dy
          if (!d) return (pt[0]-a[0])**2+(pt[1]-a[1])**2
          const t = Math.max(0,Math.min(1,((pt[0]-a[0])*dx+(pt[1]-a[1])*dy)/d))
          return (pt[0]-a[0]-t*dx)**2+(pt[1]-a[1]-t*dy)**2
        }
        let dmax=0, idx=0
        for (let i=1;i<pts.length-1;i++){const d=perp(pts[i],pts[0],pts[pts.length-1]);if(d>dmax){dmax=d;idx=i}}
        if (dmax > tol*tol) return [...rdp(pts.slice(0,idx+1),tol).slice(0,-1),...rdp(pts.slice(idx),tol)]
        return [pts[0],pts[pts.length-1]]
      }
      return rdp(ring, 0.002).map(([lng,lat]) => `${lat} ${lng}`).join(' ')
    }

    const buildSingleQuery = (areaFilters, overrideBase) => {
      // areaFilters: array of strings — poly:"lat lon ..." or bbox:s,w,n,e
      // overrideBase: optional — when called from the multi-query loop, pass the block's baseQl
      const qBase = overrideBase !== undefined ? overrideBase : baseQuery
      const headerMatch = qBase.match(/^(\s*\[out:json\][^;]*;)/i)
      const header = headerMatch ? headerMatch[1].trim() : '[out:json];'
      const body = headerMatch ? qBase.slice(headerMatch[0].length).trim() : qBase.trim()

      // Recursively extract leaf data statements, flattening union blocks.
      // A union block is (...) that contains semicolons at depth 0 inside it.
      const extractStmts = (text) => {
        const stmts = []
        let depth = 0, cur = '', i = 0
        while (i < text.length) {
          const ch = text[i]
          if (ch === '(' && depth === 0) {
            // Collect the whole (...) block
            const blockStart = i
            let bd = 1; i++
            while (i < text.length && bd > 0) {
              if (text[i] === '(') bd++
              else if (text[i] === ')') bd--
              i++
            }
            const block = text.slice(blockStart, i).trim()
            const inner = block.slice(1, -1).trim()
            // Is it a union block? Has ; at depth 0 inside
            let d2 = 0, hasSemi = false
            for (const c of inner) {
              if (c === '(') d2++; else if (c === ')') d2--
              if (c === ';' && d2 === 0) { hasSemi = true; break }
            }
            if (hasSemi) {
              stmts.push(...extractStmts(inner)) // recurse — flatten the union
            } else {
              cur += block // it's a filter like (poly:...) — keep as part of stmt
            }
          } else {
            if (ch === '(') depth++; else if (ch === ')') depth--
            if (ch === ';' && depth === 0) {
              const s = cur.trim(); if (s) stmts.push(s); cur = ''
            } else { cur += ch }
            i++
          }
        }
        if (cur.trim()) stmts.push(cur.trim())
        return stmts
      }

      const allStmts = extractStmts(body)
      const terminalRe = /^(out\b|>>?|<<?|convert\b|make\b)/i
      const dataStmts = allStmts.filter(s => !terminalRe.test(s))
      const termStmts = allStmts.filter(s => terminalRe.test(s))
      const outStmt = termStmts.length ? termStmts.map(s => s + ';').join('\n') : 'out body;'

      const applyArea = (stmt, filter) => {
        if (/\{\{bbox\}\}/.test(stmt)) return stmt.replace(/\{\{bbox\}\}/g, filter)
        if (/\((?:poly|bbox):[^)]*\)/.test(stmt)) return stmt.replace(/\((?:poly|bbox):[^)]*\)/g, `(${filter})`)
        return stmt + `(${filter})`
      }

      const unionLines = areaFilters.flatMap(f => dataStmts.map(s => '  ' + applyArea(s, f) + ';')).join('\n')
      return `${header}\n(\n${unionLines}\n);\n${outStmt}`
    }

    // Single query to send — always exactly one HTTP request
    let finalQuery
    if (greenDistricts.size > 0) {
      // TIER 1: green districts — one poly filter per district, all in one union query
      const polyFilters = [...greenDistricts].map(num => {
        const p = toPoly(num)
        return p ? `poly:"${p}"` : null
      }).filter(Boolean)
      if (polyFilters.length > 0) {
        finalQuery = buildSingleQuery(polyFilters)
      } else {
        // No polygon data for selected districts — fall back to map bbox
        finalQuery = buildSingleQuery([`bbox:${mapBbox}`])
      }
    } else if (hasBboxPlaceholder) {
      // TIER 3: query has explicit {{bbox}} — substitute map view bbox
      finalQuery = baseQuery.replace(/\{\{bbox\}\}/g, mapBbox)
    } else {
      // TIER 4: no districts, no placeholder — inject global map bbox
      finalQuery = baseQuery.replace(/^(\s*\[out:json\][^;]*)/i, `$1[bbox:${mapBbox}]`)
    }
    const targetedQueries = [finalQuery]

    // Close lightbox immediately; show spinner on button
    setLightbox(null)
    setOverpassSearching(true)
    overpassLastRef.current.query = query
    setOverpassNotif({ type: 'pending', msg: 'Requesting OSM data…' })
    const OVERPASS_ENDPOINTS = [
      // Primary: keyed overpass.ch (10k req/month free, no slot-based rate limiting)
      ...(OVERPASS_CH_KEY ? [`https://api.overpass.ch/v1/${OVERPASS_CH_KEY}/interpreter`] : []),
      // Fallback: public mirrors (rate-limited, used only if key missing or primary fails)
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
      'https://overpass.private.coffee/api/interpreter',
    ]
    const overpassFetch = async (q) => {
      const body = 'data=' + encodeURIComponent(q)
      for (const url of OVERPASS_ENDPOINTS) {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), 35000)
        try {
          const r = await fetch(url, { method: 'POST', body, signal: ctrl.signal })
          clearTimeout(timer)
          if (r.ok) return r
          console.warn(`Overpass ${url} → ${r.status}, trying next…`)
        } catch (e) {
          clearTimeout(timer)
          if (e.name !== 'AbortError') console.warn(`Overpass ${url} failed: ${e.message}`)
        }
      }
      throw new Error('Overpass query failed - try again in a moment, or zoom in to reduce the query area')
    }

    // ── Post-filter helper ───────────────────────────────────────────────────
    const distFeatures = districtFeaturesRef.current
    const pinAllowed = (lon, lat) => {
      if (redDistricts.size === 0 || distFeatures.length === 0) return true
      const pt = turf.point([lon, lat])
      const inDistrict = distFeatures.find(f => turf.booleanPointInPolygon(pt, f))
      const num = inDistrict?.properties?.districtNum
      return num == null || !redDistricts.has(num)
    }

    // ── Parse multi-query blocks from textarea ───────────────────────────────
    const queryBlocks = parseQueryBlocks(query)
    setOverpassSearchProgress({ current: 0, total: queryBlocks.length })

    // Clear all existing overpass markers
    Object.values(overpassMarkerRefs.current).forEach(e => (e?.marker || e)?.remove())
    overpassMarkerRefs.current = {}
    setOverpassQuerySets([])
    setActiveQueryIdx(0)

    // Marker colours cycle through a small palette so different query sets are visually distinct

    try {
      const resultSets = []
      for (let qi = 0; qi < queryBlocks.length; qi++) {
        const { name: blockName, ql: blockQl } = queryBlocks[qi]
        setOverpassSearchProgress({ current: qi + 1, total: queryBlocks.length })
        setOverpassNotif({ type: 'pending', msg: queryBlocks.length > 1 ? `Query ${qi + 1}/${queryBlocks.length}: ${blockName}…` : 'Requesting OSM data…' })

        // Build the targeted query for this block
        const stripMetaBlock = q => q.replace(/\[timeout:\d+\]/gi, '').replace(/\[maxsize:\d+\]/gi, '').trim()
        const baseQl = stripMetaBlock(blockQl)
        const hasBboxBlock = /\{\{bbox\}\}/.test(baseQl)

        // Reuse the same buildSingleQuery / toPoly closures defined above
        let finalQl
        if (greenDistricts.size > 0) {
          const polyFilters = [...greenDistricts].map(num => {
            const p = toPoly(num); return p ? `poly:"${p}"` : null
          }).filter(Boolean)
          finalQl = polyFilters.length > 0 ? buildSingleQuery(polyFilters, baseQl) : buildSingleQuery([`bbox:${mapBbox}`], baseQl)
        } else if (hasBboxBlock) {
          finalQl = baseQl.replace(/\{\{bbox\}\}/g, mapBbox)
        } else {
          finalQl = baseQl.replace(/^(\s*\[out:json\][^;]*)/i, `$1[bbox:${mapBbox}]`)
        }

        const res = await overpassFetch(finalQl)
        const data = await res.json()
        const seen = new Set()
        const elements = (data.elements || []).filter(el => {
          const key = `${el.type}_${el.id}`
          if (seen.has(key)) return false
          seen.add(key); return true
        })

        const markerColor = QUERY_COLORS[qi % QUERY_COLORS.length]
        const newPins = []
        for (const el of elements) {
          const lat = el.lat ?? el.center?.lat
          const lon = el.lon ?? el.center?.lon
          if (!lat || !lon) continue
          if (!pinAllowed(lon, lat)) continue
          const id = `op_${qi}_${el.type}_${el.id}`
          const name = el.tags?.name || el.tags?.['name:en'] || el.tags?.brand || `${el.type} ${el.id}`
          const pinEl = document.createElement('div')
          pinEl.className = 'overpass-pin'
          pinEl.innerHTML = `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="${markerColor}" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
          const marker = new mapboxgl.Marker({ element: pinEl, anchor: 'bottom' })
            .setLngLat([lon, lat])
          // Only add to map if this is the first query set (activeQueryIdx = 0)
          if (qi === 0) marker.addTo(map.current)
          const markerKey = id
          overpassMarkerRefs.current[markerKey] = { marker, qi }
          newPins.push({ id, name, coords: [lon, lat], tags: el.tags || {}, osmType: el.type, osmId: el.id })
        }
        resultSets.push({ name: blockName, query: blockQl, pins: newPins })
      }

      setOverpassQuerySets(resultSets)
      setActiveQueryIdx(0)
      setOverpassSearching(false)
      setOverpassSearchProgress(null)
      overpassLastRef.current.query = ''
      overpassLastRef.current.error = null
      overpassLastRef.current.sentiment = null
      const totalPins = resultSets.reduce((s, r) => s + r.pins.length, 0)
      if (totalPins === 0) {
        setOverpassNotif({ type: 'error', msg: 'No results found.' })
      } else if (resultSets.length === 1) {
        setOverpassNotif({ type: 'success', msg: `Found ${totalPins} result${totalPins !== 1 ? 's' : ''}` })
      } else {
        setOverpassNotif({ type: 'success', msg: `${resultSets.length} queries complete — ${totalPins} total results` })
      }
    } catch (err) {
      setOverpassSearching(false)
      setOverpassSearchProgress(null)
      overpassLastRef.current.error = err.message
      overpassLastRef.current.sentiment = lbSentiment || usedSentiment
      setLightbox({ mode: 'overpass', query, loading: false, error: err.message, sentiment: lbSentiment || usedSentiment })
      setOverpassNotif({ type: 'error', msg: err.message })
    }
  }, [sentiment])


  const handleOverpassSave = useCallback((opPin, colorId, { expand = true } = {}) => {
    const c = PIN_COLORS.find(x => x.id === colorId) || PIN_COLORS[0]
    const el = makePinEl(c.fill, c.stroke, 'saved-pin')
    const id = Date.now() + Math.random()
    el.addEventListener('click', () => setScrollToPinId(id))
    overpassMarkerRefs.current[opPin.id]?.marker?.remove()
    delete overpassMarkerRefs.current[opPin.id]
    const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat(opPin.coords)
      .addTo(map.current)
    setSavedPins(prev => [...prev, { id, coords: opPin.coords, label: opPin.name, name: opPin.name, colorId, link: '', marker, metadata: opPin.tags, osmType: opPin.osmType, osmId: opPin.osmId }])
    setOverpassQuerySets(prev => prev.map((qs, i) => i === activeQueryIdx ? { ...qs, pins: qs.pins.filter(p => p.id !== opPin.id) } : qs))
    setOverpassColorPickId(null)
    if (expand) setExpandedPinId(id)
  }, [])

  const handleOverpassDelete = useCallback((id) => {
    overpassMarkerRefs.current[id]?.marker?.remove()
    delete overpassMarkerRefs.current[id]
    setOverpassQuerySets(prev => prev.map(qs => ({ ...qs, pins: qs.pins.filter(p => p.id !== id) })))
    setOverpassColorPickId(null)
    setOverpassTooltipId(null)
  }, [])

  const [showPinsInRange, setShowPinsInRange] = useState(false)
  const [showOsmInRange, setShowOsmInRange] = useState(false)

  const activeStops = stopResults
    ? Object.entries(stopResults).filter(([id,r]) => r.best && r.best.total < timeBudget && rawData?.stopData?.[id] && stopPasses(rawData.stopData[id])).length
    : 0

  // Pins within any walking circle
  const pinsInRange = useMemo(() => {
    if (!stopResults || savedPins.length === 0) return []
    const circles = []
    for (const [osmId, result] of Object.entries(stopResults)) {
      if (!result.best) continue
      const rawStop = rawData?.stopData?.[osmId]
      if (!rawStop || !stopPasses(rawStop)) continue
      const remaining = timeBudget - result.best.total
      if (remaining <= 0) continue
      const radiusKm = (remaining / 60) * WALK_SPEED_KMH
      if (radiusKm < 0.05) continue
      try { circles.push(turf.circle(result.coords, radiusKm, { steps: 32, units: 'kilometers' })) } catch {}
    }
    if (circles.length === 0) return []
    return savedPins.filter(pin => {
      // Apply active metadata filters
      const passesFilter = pinPassesFilters(pin, pinFilters)
      if (!passesFilter) return false
      const pt = turf.point(pin.coords)
      return circles.some(c => turf.booleanPointInPolygon(pt, c))
    })
  }, [stopResults, rawData, savedPins, timeBudget, pinFilters, stopPasses])

  const pinsInRangeByColor = useMemo(() => {
    const counts = {}
    for (const pin of pinsInRange) {
      counts[pin.colorId] = (counts[pin.colorId] || 0) + 1
    }
    return counts
  }, [pinsInRange])

  // OSM query results in range (all sets combined, then per-set breakdown)
  const osmInRange = useMemo(() => {
    if (!stopResults || overpassQuerySets.length === 0) return []
    const circles = []
    for (const result of Object.values(stopResults)) {
      if (!result.best) continue
      const remaining = timeBudget - result.best.total
      if (remaining <= 0) continue
      const radiusKm = (remaining / 60) * WALK_SPEED_KMH
      if (radiusKm < 0.05) continue
      try { circles.push(turf.circle(result.coords, radiusKm, { steps: 32, units: 'kilometers' })) } catch {}
    }
    if (circles.length === 0) return []
    return overpassQuerySets.map(qs => ({
      name: qs.name,
      count: qs.pins.filter(pin => {
        const pt = turf.point(pin.coords)
        return circles.some(c => turf.booleanPointInPolygon(pt, c))
      }).length
    }))
  }, [stopResults, overpassQuerySets, timeBudget])

  const osmInRangeTotal = useMemo(() => osmInRange.reduce((s, r) => s + r.count, 0), [osmInRange])

  // Pins within walking radius of ANY station (Transportation mode)
  const pinsNearStations = useMemo(() => {
    if (!rawData?.stopData || savedPins.length === 0) return []
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
    const covered = new Set()
    for (const stop of Object.values(rawData.stopData)) {
      if (!stopPasses(stop)) continue
      let circle
      try { circle = turf.circle(stop.coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
      for (const pin of savedPins) {
        if (covered.has(pin.id)) continue
        if (!pinPassesFilters(pin, pinFilters)) continue
        if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) covered.add(pin.id)
      }
    }
    return savedPins.filter(p => covered.has(p.id))
  }, [rawData, savedPins, transWalkMin, pinFilters, pinPassesFilters, stopPasses])

  // Pins within the specific clicked stop's walk radius (Transportation mode)
  const clickedStopPins = useMemo(() => {
    if (mapMode !== 'TRANSPORTATION' || !clickedStop || !rawData?.stopData) return { total: 0, byColor: {}, radiusM: 0 }
    const rawStop = rawData.stopData[clickedStop.osmId]
    if (!rawStop?.coords) return { total: 0, byColor: {}, radiusM: 0 }
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
    const radiusM = Math.round(radiusKm * 1000)
    let circle
    try { circle = turf.circle(rawStop.coords, radiusKm, { steps: 48, units: 'kilometers' }) } catch { return { total: 0, byColor: {}, radiusM } }
    const byColor = {}
    let total = 0
    for (const pin of savedPins) {
      if (!pinPassesFilters(pin, pinFilters)) continue
      if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) {
        byColor[pin.colorId] = (byColor[pin.colorId] || 0) + 1
        total++
      }
    }
    return { total, byColor, radiusM }
  }, [mapMode, clickedStop, rawData, transWalkMin, savedPins, pinFilters, pinPassesFilters])



  // Heatmap stats: mode-aware max count + per-color breakdown
  const heatmapStats = useMemo(() => {
    if (!heatmapOn || savedPins.length === 0) return { maxCount: 0, byColor: {}, label: 'max pins / cell' }

    // ── TRANSMISSION mode: variable walk-radius counts from stopPinCountsTransmission ──
    if (mapMode === 'TRANSMISSION' && stopPinCountsTransmission) {
      let maxCount = 0
      for (const count of Object.values(stopPinCountsTransmission)) {
        if (count > maxCount) maxCount = count
      }
      if (!rawData?.stopData || !stopResults) return { maxCount, byColor: {}, label: 'max pins / station' }
      const maxByColor = {}
      const gridPins2 = savedPins.filter(p => pinPassesFilters(p, pinFilters))
      for (const [osmId, result] of Object.entries(stopResults)) {
        if (!result.best) continue
        const rawStop = rawData.stopData[osmId]
        if (!rawStop || !stopPasses(rawStop)) continue
        const remaining = timeBudget - result.best.total
        if (remaining <= 0) continue
        const radiusKm = (remaining / 60) * WALK_SPEED_KMH
        if (radiusKm < 0.05) continue
        const total = stopPinCountsTransmission[osmId] || 0
        if (total === 0) continue
        let circle
        try { circle = turf.circle(result.coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
        const colorCountsHere = {}
        for (const pin of gridPins2) {
          if (!turf.booleanPointInPolygon(turf.point(pin.coords), circle)) continue
          colorCountsHere[pin.colorId] = (colorCountsHere[pin.colorId] || 0) + 1
        }
        for (const [cid, n] of Object.entries(colorCountsHere)) {
          if (n > (maxByColor[cid] || 0)) maxByColor[cid] = n
        }
      }
      return { maxCount, byColor: maxByColor, label: 'max pins / station' }
    }

    // ── TRANSPORTATION mode: per-stop walk-radius counts ──
    if (mapMode === 'TRANSPORTATION' && stopPinCounts) {
      // Max pins in any single station's walk circle
      let maxCount = 0
      for (const count of Object.values(stopPinCounts)) {
        if (count > maxCount) maxCount = count
      }
      // byColor: max pins of that color across all stations' walk circles
      // We need per-stop per-color counts; recompute them here
      if (!rawData?.stopData) return { maxCount, byColor: {}, label: 'max pins / station' }
      const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH
      const maxByColor = {}
      const gridPins2 = savedPins.filter(p => pinPassesFilters(p, pinFilters))
      for (const [osmId, stop] of Object.entries(rawData.stopData)) {
        if (!stopPasses(stop)) continue
        const total = stopPinCounts[osmId] || 0
        if (total === 0) continue
        let circle
        try { circle = turf.circle(stop.coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
        for (const pin of gridPins2) {
          if (!turf.booleanPointInPolygon(turf.point(pin.coords), circle)) continue
          if ((maxByColor[pin.colorId] || 0) < total) {
            // Per-color count for this stop
            const colorCount = gridPins2.filter(p =>
              p.colorId === pin.colorId &&
              turf.booleanPointInPolygon(turf.point(p.coords), circle)
            ).length
            if (colorCount > (maxByColor[pin.colorId] || 0)) maxByColor[pin.colorId] = colorCount
          }
        }
      }
      return { maxCount, byColor: maxByColor, label: 'max pins / station' }
    }

    // ── MAP mode: per-grid-cell counts, using the same offset as the drawn grid ──
    const LNG_MIN = 16.17, LNG_MAX = 16.60, LAT_MIN = 48.10, LAT_MAX = 48.34
    const cellKm = heatmapCellM / 1000
    const dLat = cellKm / 111.32
    const dLng = cellKm / (111.32 * Math.cos(48.22 * Math.PI / 180))
    const offLng = heatmapTX * dLng
    const offLat = heatmapTY * dLat
    const fmod = (a, b) => ((a % b) + b) % b
    const gridPins2 = savedPins.filter(p => pinPassesFilters(p, pinFilters))
    let maxCount = 0
    const cellColorCounts = new Map()
    for (const pin of gridPins2) {
      const [pLng, pLat] = pin.coords
      if (pLng < LNG_MIN || pLng >= LNG_MAX || pLat < LAT_MIN || pLat >= LAT_MAX) continue
      const col = Math.floor(fmod(pLng - LNG_MIN - offLng, LNG_MAX - LNG_MIN) / dLng)
      const row = Math.floor(fmod(pLat - LAT_MIN - offLat, LAT_MAX - LAT_MIN) / dLat)
      const key = `${col},${row}`
      if (!cellColorCounts.has(key)) cellColorCounts.set(key, {})
      const cc = cellColorCounts.get(key)
      cc[pin.colorId] = (cc[pin.colorId] || 0) + 1
    }
    const maxByColor = {}
    cellColorCounts.forEach(cc => {
      const cellTotal = Object.values(cc).reduce((a, b) => a + b, 0)
      if (cellTotal > maxCount) maxCount = cellTotal
      for (const [cid, n] of Object.entries(cc)) {
        if (n > (maxByColor[cid] || 0)) maxByColor[cid] = n
      }
    })
    return { maxCount, byColor: maxByColor, label: 'max pins / cell' }
  }, [heatmapOn, mapMode, savedPins, pinFilters, heatmapCellM, heatmapTX, heatmapTY,
      stopPinCounts, stopPinCountsTransmission, stopResults, rawData, transWalkMin, timeBudget, pinPassesFilters, stopPasses])

  const pinsNearStationsByColor = useMemo(() => {
    const counts = {}
    for (const pin of pinsNearStations) {
      counts[pin.colorId] = (counts[pin.colorId] || 0) + 1
    }
    return counts
  }, [pinsNearStations])

  // Transportation heatmap: color station circles and stop nodes by pin count
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH

    const isTransportHeatmap = heatmapOn && mapMode === 'TRANSPORTATION' && stopPinCounts
    const isTransmissionHeatmap = heatmapOn && mapMode === 'TRANSMISSION' && stopPinCountsTransmission
    const activeCounts = isTransportHeatmap ? stopPinCounts : isTransmissionHeatmap ? stopPinCountsTransmission : null

    if (!activeCounts) {
      // Reset to default styling
      try {
        map.current.setPaintProperty('transit-stops-layer', 'circle-color', '#fff')
        map.current.setPaintProperty('transit-stops-layer', 'circle-opacity', 0.85)
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-color', '#555')
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-width', 1)
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-opacity', 0.85)
        map.current.setPaintProperty('transit-stops-layer', 'circle-radius',
          ['interpolate',['linear'],['zoom'],10,2,14,5])
      } catch {}
      // Rebuild station-circles without color data
      if (mapReady && rawData?.stopData) {
        const features = []
        for (const stop of Object.values(rawData.stopData)) {
          if (!stopPasses(stop)) continue
          try { features.push(turf.circle(stop.coords, radiusKm, { steps: 24, units: 'kilometers' })) } catch {}
        }
        map.current?.getSource('station-circles')?.setData({ type:'FeatureCollection', features })
        try {
          map.current.setPaintProperty('station-circles-fill', 'fill-color', '#6366f1')
          map.current.setPaintProperty('station-circles-border', 'line-color', '#6366f1')
        } catch {}
      }
      // Reset walking-circles color (TRANSMISSION mode)
      try {
        map.current.setPaintProperty('walking-circles-fill', 'fill-color', '#6366f1')
        map.current.setPaintProperty('walking-circles-fill', 'fill-opacity', 0.06)
        map.current.setPaintProperty('walking-circles-border', 'line-color', '#6366f1')
        map.current.setPaintProperty('walking-circles-border', 'line-opacity', 0.3)
      } catch {}
      return
    }

    // Find max count for normalization
    const maxPins = Math.max(1, ...Object.values(activeCounts))

    // Build colored walk-circle features for station-circles layer (TRANSPORTATION fixed radius)
    if (isTransportHeatmap) {
      const circleFeatures = []
      for (const [osmId, stop] of Object.entries(rawData.stopData)) {
        if (!stopPasses(stop)) continue
        const count = activeCounts[osmId] || 0
        const norm = count / maxPins
        const color = heatmapColor(norm)
        try {
          const circle = turf.circle(stop.coords, radiusKm, { steps: 24, units: 'kilometers' })
          circle.properties = { pinCount: count, heatColor: color }
          circleFeatures.push(circle)
        } catch {}
      }
      map.current?.getSource('station-circles')?.setData({ type:'FeatureCollection', features: circleFeatures })
      try {
        map.current.setPaintProperty('station-circles-fill', 'fill-color', ['get','heatColor'])
        map.current.setPaintProperty('station-circles-fill', 'fill-opacity', heatmapOpacity)
        map.current.setPaintProperty('station-circles-border', 'line-color', ['get','heatColor'])
        map.current.setPaintProperty('station-circles-border', 'line-opacity', Math.min(1, heatmapOpacity * 2.5))
      } catch {}
    }

    // In TRANSMISSION mode, color the walking-circles layer (variable radii)
    if (isTransmissionHeatmap && stopResults) {
      const circleFeatures = []
      for (const [osmId, result] of Object.entries(stopResults)) {
        if (!result.best) continue
        const rawStop = rawData?.stopData?.[osmId]
        if (!rawStop || !stopPasses(rawStop)) continue
        const remaining = timeBudget - result.best.total
        if (remaining <= 0) continue
        const rKm = (remaining / 60) * WALK_SPEED_KMH
        if (rKm < 0.05) continue
        const count = activeCounts[osmId] || 0
        const norm = count / maxPins
        const color = heatmapColor(norm)
        try {
          const circle = turf.circle(result.coords, rKm, { steps: 32, units: 'kilometers' })
          circle.properties = { pinCount: count, heatColor: color }
          circleFeatures.push(circle)
        } catch {}
      }
      map.current?.getSource('walking-circles')?.setData({ type:'FeatureCollection', features: circleFeatures })
      try {
        map.current.setPaintProperty('walking-circles-fill', 'fill-color', ['get','heatColor'])
        map.current.setPaintProperty('walking-circles-fill', 'fill-opacity', heatmapOpacity)
        map.current.setPaintProperty('walking-circles-border', 'line-color', ['get','heatColor'])
        map.current.setPaintProperty('walking-circles-border', 'line-opacity', Math.min(1, heatmapOpacity * 2.5))
      } catch {}
    }

    // Color stop nodes via transit-stops-layer using a match expression on @id
    const stopColorMatch = ['match', ['get', '@id']]
    let hasAny = false
    for (const [osmId, count] of Object.entries(activeCounts)) {
      if (count === 0) continue
      const norm = count / maxPins
      stopColorMatch.push(osmId, heatmapColor(norm))
      hasAny = true
    }
    stopColorMatch.push('#fff') // fallback
    if (hasAny) {
      try {
        // Fill the node with heatmap color, fully opaque; keep a thin dark outline for legibility
        map.current.setPaintProperty('transit-stops-layer', 'circle-color', stopColorMatch)
        map.current.setPaintProperty('transit-stops-layer', 'circle-opacity', 1)
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-color', 'rgba(0,0,0,0.35)')
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-width', 1)
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-opacity', 1)
        // 50% larger nodes in heatmap mode
        map.current.setPaintProperty('transit-stops-layer', 'circle-radius',
          ['interpolate',['linear'],['zoom'],10,3,14,7.5])
      } catch {}
    } else {
      // All pins filtered out — reset stop layer to default appearance
      try {
        map.current.setPaintProperty('transit-stops-layer', 'circle-color', '#fff')
        map.current.setPaintProperty('transit-stops-layer', 'circle-opacity', 0.9)
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-color', 'rgba(0,0,0,0.5)')
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-width', 1)
        map.current.setPaintProperty('transit-stops-layer', 'circle-stroke-opacity', 1)
        map.current.setPaintProperty('transit-stops-layer', 'circle-radius',
          ['interpolate',['linear'],['zoom'],10,2,14,5])
      } catch {}
    }
  }, [heatmapOn, mapMode, stopPinCounts, stopPinCountsTransmission, stopResults,
      rawData, transWalkMin, timeBudget, heatmapOpacity, mapReady, heatmapColor, stopPasses])

  const pct = ((timeBudget - 5) / 55 * 100).toFixed(1)

  return (
    <div className="app">
      <nav className="navbar">
        <div className="welcome-title-row nav-title-main" style={{display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center"}}>
            {WIEN_LOGO}
            <span>Wien Social Data Map</span>
          </div>
        <div className="poi-search-wrap" ref={poiGeoSearchRef}>
          <GeoSearch placeholder="Drop a pin anywhere..." icon="&#128205;" iconColor="#6366f1"
            onSelect={handlePoiSelect} onClear={handlePoiClear}
            onRegisterClear={fn => { poiGeoSearchRef.current = { _clear: fn } }} />
          <button className={`save-pin-btn${pendingPoi ? ' active' : ''}`}
            onClick={handleSavePin} disabled={!pendingPoi} title="Save this pin">Save</button>
        </div>
        <div className="nav-actions nav-actions-btns">
          <button className="nav-btn overpass-btn" title="Overpass Query"
            onClick={() => {
              if (overpassSearching) {
                setOverpassNotif(n => n ? n : { type: 'pending', msg: 'Requesting OSM data…' })
              } else {
                setLightboxSentiment(overpassLastRef.current.error && overpassLastRef.current.sentiment ? overpassLastRef.current.sentiment : sentiment)
                setOverpassLegendOpen(false)
                setLightbox({ mode:'overpass', query: overpassLastRef.current.query, loading:false, error: overpassLastRef.current.error })
              }
            }}>
            <span style={{fontSize:'11px',fontWeight:600,letterSpacing:'0.03em',color: overpassSearching ? '#334155' : '#64748b',marginRight:'3px'}}>OSM</span>
            {overpassSearching
              ? <span className="overpass-spinner" />
              : <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#94a3b8"><path d="M19.57,21.54l-6.4-6.4q-0.74,0.54-1.7,0.87T9.39,16.33q-2.85,0-4.84-1.99T2.56,9.5T4.55,4.66T9.39,2.67t4.84,1.99T16.21,9.5q0,1.13-0.32,2.08t-0.87,1.68l6.41,6.43l-1.87,1.85ZM9.39,13.67q1.75,0 2.96-1.21T13.56,9.5T12.35,6.54T9.39,5.33T6.43,6.54T5.21,9.5t1.21,2.96t2.96,1.21Z"/></svg>
            }
          </button>
          <button className="nav-btn" onClick={() => setLightbox({ mode:'import', text:'' })}>Import</button>
          <button className="nav-btn" onClick={handleExport}>Export</button>
          <button className="nav-btn screenshot-btn" onClick={handleScreenshot} title="Capture">
            Capture
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="14px" width="14px" fill="currentColor" style={{display:'block'}}><path d="M12,17.61q1.92,0 3.27-1.34T16.61,13T15.27,9.73T12,8.39T8.73,9.73T7.39,13t1.34,3.27T12,17.61Zm0-2.37q-0.95,0-1.6-0.65T9.75,13t0.65-1.6T12,10.75t1.6,0.65T14.25,13T13.6,14.6T12,15.25ZM4.17,21.48q-1.11,0-1.88-0.77T1.52,18.83V7.17q0-1.11 0.77-1.88T4.17,4.52H6.9l2.05-2h6.11l2.05,2h2.73q1.11,0 1.88,0.77t0.77,1.88V18.83q0,1.11-0.77,1.88t-1.88,0.77H4.17Zm0-2.65H19.83V7.17H15.99l-1.98-2H10.03l-2.07,2H4.17V18.83ZM12,13Z"/></svg>
          </button>
          <button className="nav-btn help-btn" onClick={() => setLightbox({ mode: 'help' })}>
            Help <span className="help-btn-icon">?</span>
          </button>
        </div>
      </nav>

      <div className="app-body">
        <div className="side-panel">
          <div className="mobile-panel-title">
            {WIEN_LOGO}
            {' '}Wien Social Data Map
          </div>
          <div className="sp-section mode-section">
            <div className="sp-label">
              MODE
              <InfoTip text={TOOLTIPS.mode} />
            </div>
            <select className="mode-select" value={mapMode} onChange={e => setMapMode(e.target.value)}>
              <option value="MAP">MAP</option>
              <option value="TRANSPORTATION">TRANSPORTATION</option>
              <option value="TRANSMISSION">TRANSMISSION</option>
            </select>
            <div className="heatmap-toggle-row">
              <button
                className={`heatmap-toggle-btn${heatmapOn ? ' heatmap-on' : ' heatmap-off'}`}
                onClick={() => setHeatmapOn(v => !v)}
                title={heatmapOn ? 'Turn off heatmap' : 'Show pin density heatmap'}
              >Heatmap</button>
              <button
                className={`heatmap-toggle-btn${pinsVisible ? ' heatmap-off' : ' heatmap-on'}`}
                onClick={() => setPinsVisible(v => !v)}
                title={pinsVisible ? 'Hide all pins on the map' : 'Show all pins on the map'}
              >{pinsVisible ? 'Hide Pins' : 'Show Pins'}</button>
            </div>
            <div className="sp-label" style={{marginTop:'2px'}}>
              Legend
              <InfoTip text={TOOLTIPS.legend} />
            </div>
            <div className="legend-row">
              {[
                { key:'pos', cls:'pos', label:'Positive' },
                { key:'neg', cls:'neg', label:'Negative' },
                { key:'neu', cls:'neu', label:'Neutral'  },
              ].map(({ key, cls, label }) => (
                <span
                  key={key}
                  className={`legend-toggle${!legendFilter[key] ? ' legend-toggle-off' : ''}`}
                  onClick={() => setLegendFilter(f => ({ ...f, [key]: !f[key] }))}
                  title={legendFilter[key] ? `Hide ${label} districts` : `Show ${label} districts`}
                >
                  <span className={`sw ${cls}`} style={{opacity: legendFilter[key] ? 1 : 0.3}}/>
                  <span style={{opacity: legendFilter[key] ? 1 : 0.4}}>{label}</span>
                </span>
              ))}
            </div>

            {mapMode !== 'MAP' && (
            <>
            <div className="lines-row">
              {Object.entries(LINE_COLORS).filter(([k]) => k.startsWith('U')).map(([ref,color]) => {
                const off = disabledLines.has(ref)
                return (
                  <span key={ref}
                    className={`lbadge line-toggle${off ? ' line-toggle-off' : ''}`}
                    style={{background:color, opacity: off ? 0.35 : 1}}
                    onClick={() => setDisabledLines(s => { const n = new Set(s); if(n.has(ref)) n.delete(ref); else n.add(ref); return n })}
                    title={off ? `Enable ${ref}` : `Disable ${ref}`}
                  >{ref}</span>
                )
              })}
              {(() => {
                const tramRefs = rawData?.lineData
                  ? Object.entries(rawData.lineData)
                      .filter(([,info]) => info.route_type === 'tram')
                      .sort(([a],[b]) => { const na=isNaN(+a),nb=isNaN(+b); if(na&&nb) return a.localeCompare(b); if(na) return 1; if(nb) return -1; return +a - +b })
                      .map(([ref]) => ref)
                  : []
                const allTramOff = tramRefs.length > 0 && tramRefs.every(r => disabledLines.has(r))
                const someTramOff = tramRefs.some(r => disabledLines.has(r))
                const toggleAllTram = () => setDisabledLines(s => {
                  const n = new Set(s)
                  if (allTramOff) tramRefs.forEach(r => n.delete(r))
                  else tramRefs.forEach(r => n.add(r))
                  return n
                })
                return (
                  <span
                    className={`lbadge line-toggle${allTramOff ? ' line-toggle-off' : someTramOff ? ' line-toggle-partial' : ''}`}
                    style={{background:LINE_COLORS.tram, opacity: allTramOff ? 0.35 : 1, cursor:'pointer', userSelect:'none', paddingRight:'2px'}}
                    title={allTramOff ? 'Enable all tram lines' : 'Disable all tram lines (click arrow to expand)'}
                  >
                    <span
                      onPointerDown={e => { const t = setTimeout(() => { e.currentTarget._fired = true; toggleAllTram() }, 1000); e.currentTarget._timer = t }}
                      onPointerUp={e => { clearTimeout(e.currentTarget._timer); if (!e.currentTarget._fired) setTramExpanded(v => !v); e.currentTarget._fired = false }}
                      onPointerLeave={e => { clearTimeout(e.currentTarget._timer); e.currentTarget._fired = false }}
                      style={{cursor:'pointer'}}
                      title="Click to expand · Hold 1s to toggle all"
                    >Tram{someTramOff && !allTramOff ? ' ~' : ''}</span>
                    <span onClick={e => { e.stopPropagation(); setTramExpanded(v => !v) }} style={{paddingLeft:'3px', opacity:0.85}}>{tramExpanded ? '▾' : '▸'}</span>
                  </span>
                )
              })()}
            </div>
            {tramExpanded && rawData?.lineData && (
              <div className="tram-lines-callout">
                {(() => {
                  const tramRefs2 = Object.entries(rawData.lineData)
                    .filter(([,info]) => info.route_type === 'tram')
                    .map(([ref]) => ref)
                  const allOff2 = tramRefs2.length > 0 && tramRefs2.every(r => disabledLines.has(r))
                  return (
                    <span
                      className={`lbadge line-toggle${allOff2 ? ' line-toggle-off' : ''}`}
                      style={{background: LINE_COLORS.tram, opacity: allOff2 ? 0.35 : 1, fontWeight: 600}}
                      onClick={() => setDisabledLines(s => {
                        const n = new Set(s)
                        if (allOff2) tramRefs2.forEach(r => n.delete(r))
                        else tramRefs2.forEach(r => n.add(r))
                        return n
                      })}
                      title={allOff2 ? 'Enable all tram lines' : 'Disable all tram lines'}
                    >All</span>
                  )
                })()}
                {Object.entries(rawData.lineData)
                  .filter(([,info]) => info.route_type === 'tram')
                  .sort(([a],[b]) => { const na=isNaN(+a),nb=isNaN(+b); if(na&&nb) return a.localeCompare(b); if(na) return 1; if(nb) return -1; return +a - +b })
                  .map(([ref]) => {
                    const off = disabledLines.has(ref)
                    return (
                      <span key={ref}
                        className={`lbadge line-toggle${off ? ' line-toggle-off' : ''}`}
                        style={{background:LINE_COLORS.tram, opacity: off ? 0.35 : 1}}
                        onClick={() => setDisabledLines(s => { const n = new Set(s); if(n.has(ref)) n.delete(ref); else n.add(ref); return n })}
                        title={off ? `Enable tram ${ref}` : `Disable tram ${ref}`}
                      >{ref}</span>
                    )
                  })
                }
              </div>
            )}
            </>
            )}
          </div>

          {heatmapOn && (
          <div className="sp-section collapsible-section">
            <div className="collapsible-header" onClick={() => setHeatmapOpen(o => !o)} style={{marginBottom: heatmapOpen ? '6px' : 0}}>
              <span className="collapsible-chevron">{heatmapOpen ? '▾' : '▸'}</span>
              <span className="collapsible-title">Heatmap Settings</span>
            </div>
            {heatmapOpen && <>
            {mapMode !== 'TRANSPORTATION' && <>
            <div className="sp-label">Cell size</div>
            <div className="slider-row">
              <input type="range" min={250} max={2500} step={50} value={heatmapCellM}
                style={{'--pct':`${((heatmapCellM - 250) / (2500 - 250)) * 100}%`}}
                onChange={e => setHeatmapCellM(Number(e.target.value))}
                className="slider" />
              <span className="slider-val">{formatMetricDist(heatmapCellM)}</span>
            </div>
            <div className="sp-label" style={{marginTop:'6px'}}>Opacity</div>
            <div className="slider-row">
              <input type="range" min={5} max={80} step={1} value={Math.round(heatmapOpacity * 100)}
                style={{'--pct':`${((heatmapOpacity * 100 - 5) / (80 - 5)) * 100}%`}}
                onChange={e => setHeatmapOpacity(Number(e.target.value) / 100)}
                className="slider" />
              <span className="slider-val">{Math.round(heatmapOpacity * 100)}%</span>
            </div>
            <div className="sp-label" style={{marginTop:'6px'}}>Translation</div>
            <div className="heatmap-trans-row">
              <div className="slider-row" style={{flex:1,minWidth:0}}>
                <span className="heatmap-trans-lbl">X</span>
                <input type="range" min={0} max={100} step={1} value={Math.round(heatmapTX * 100)}
                  style={{'--pct':`${heatmapTX * 100}%`}}
                  onChange={e => setHeatmapTX(Number(e.target.value) / 100)}
                  className="slider" />
              </div>
              <div className="slider-row" style={{flex:1,minWidth:0}}>
                <span className="heatmap-trans-lbl">Y</span>
                <input type="range" min={0} max={100} step={1} value={Math.round(heatmapTY * 100)}
                  style={{'--pct':`${heatmapTY * 100}%`}}
                  onChange={e => setHeatmapTY(Number(e.target.value) / 100)}
                  className="slider" />
              </div>
            </div>
            </>}
            {savedPins.length > 0 && (
              <div className="stats-row pins-in-range-row">
                <span className="stat-num">{heatmapStats.maxCount}</span>
                <span className="stat-lbl"> {heatmapStats.label}</span>
                {heatmapStats.maxCount > 0 && (
                  <button className="pins-range-toggle" onClick={() => setShowHeatmapBreakdown(v => !v)} title={showHeatmapBreakdown ? 'Collapse' : 'Expand'}>
                    {showHeatmapBreakdown ? <ChevronCollapse /> : <ChevronExpand />}
                  </button>
                )}
              </div>
            )}
            {showHeatmapBreakdown && heatmapStats.maxCount > 0 && (
              <div className="pins-range-breakdown">
                {PIN_COLORS.filter(c => heatmapStats.byColor[c.id]).map(c => (
                  <div key={c.id} className="pins-range-item">
                    <span className="pins-range-dot" style={{color: c.fill}}>&#9679;</span>
                    <span className="pins-range-count">{heatmapStats.byColor[c.id]}</span>
                    <span className="pins-range-label">{c.label}</span>
                  </div>
                ))}
              </div>
            )}
            </>}
          </div>
          )}

          {mapMode === 'TRANSPORTATION' && (
          <div className="sp-section collapsible-section">
            <div className="collapsible-header" onClick={() => setTransportOpen(o => !o)} style={{marginBottom: transportOpen ? '6px' : 0}}>
              <span className="collapsible-chevron">{transportOpen ? '▾' : '▸'}</span>
              <span className="collapsible-title">Transportation Settings</span>
            </div>
            {transportOpen && <>
            <div className="sp-label" style={{marginTop:'4px'}}>
              Walk radius
            </div>
            <div className="slider-row">
              <input type="range" min={1} max={60} step={1} value={transWalkMin}
                style={{'--pct':`${((transWalkMin - 1) / 59 * 100).toFixed(1)}%`}}
                className="slider"
                onChange={e => setTransWalkMin(Number(e.target.value))}
                onPointerDown={() => {
                  stationCirclesActiveRef.current = true
                  setStationCirclesActive(true)
                  if (map.current) {
                    try { map.current.setLayoutProperty('station-circles-fill','visibility','visible') } catch {}
                    try { map.current.setLayoutProperty('station-circles-border','visibility','visible') } catch {}
                  }
                }}
                onPointerUp={() => {
                  stationCirclesActiveRef.current = false
                  setStationCirclesActive(false)
                  if (map.current) {
                    try { map.current.setLayoutProperty('station-circles-fill','visibility','none') } catch {}
                    try { map.current.setLayoutProperty('station-circles-border','visibility','none') } catch {}
                  }
                }}
              />
              <span className="slider-val">{transWalkMin}m</span>
            </div>
            <div className="stats-row pins-in-range-row">
              <span className="stat-num">{pinsNearStations.length}</span>
              <span className="stat-lbl"> pins in range</span>
              {pinsNearStations.length > 0 && (
                <button className="pins-range-toggle" onClick={() => setShowPinsNearBreakdown(v => !v)} title={showPinsNearBreakdown ? 'Collapse' : 'Expand'}>
                  {showPinsNearBreakdown ? <ChevronCollapse /> : <ChevronExpand />}
                </button>
              )}
            </div>
            {showPinsNearBreakdown && pinsNearStations.length > 0 && (
              <div className="pins-range-breakdown">
                {PIN_COLORS.filter(c => pinsNearStationsByColor[c.id]).map(c => (
                  <div key={c.id} className="pins-range-item">
                    <span className="pins-range-dot" style={{color: c.fill}}>&#9679;</span>
                    <span className="pins-range-count">{pinsNearStationsByColor[c.id]}</span>
                    <span className="pins-range-label">{c.label}</span>
                  </div>
                ))}
              </div>
            )}
            </>}
          </div>
        )}
        {mapMode === 'TRANSMISSION' && (
          <div className="sp-section collapsible-section">
            <div className="collapsible-header" onClick={() => setTransmissionOpen(o => !o)} style={{marginBottom: transmissionOpen ? '6px' : 0}}>
              <span className="collapsible-chevron">{transmissionOpen ? '▾' : '▸'}</span>
              <span className="collapsible-title">Transmission Settings</span>
            </div>
            {transmissionOpen && <>
            <div className="sp-label">
              <span style={{"fontSize":"14px"}}>&#9873;</span> Origin
              <InfoTip text={TOOLTIPS.destination} />
            </div>
            <GeoSearch placeholder="Set destination..." icon="&#128205;" iconColor="#6366f1"
              onSelect={setDest} initialLabel={DEFAULT_DEST.label} label={dest.label} />

            <div className="sp-label" style={{marginTop:'8px'}}>
              <span style={{"fontSize":"14px"}}>⏱</span> Time budget
              <InfoTip text={TOOLTIPS.timeBudget} />
            </div>
            <div className="slider-row">
              <input type="range" min={5} max={60} step={1} value={timeBudget}
                style={{'--pct':`${pct}%`}} onChange={e => setTimeBudget(Number(e.target.value))}
                className="slider" />
              <span className="slider-val">{timeBudget}m</span>
            </div>
            <div className="stats-row">
              <span className="stat-num">{activeStops}</span>
              <span className="stat-lbl"> stops in range</span>
            </div>
            {savedPins.length > 0 && (
              <div className="stats-row pins-in-range-row">
                <span className="stat-num">{pinsInRange.length}</span>
                <span className="stat-lbl"> pins in range</span>
                <button className="pins-range-toggle" onClick={() => setShowPinsInRange(v => !v)} title={showPinsInRange ? 'Collapse' : 'Expand'}>
                  {showPinsInRange
                    ? <ChevronCollapse />
                    : <ChevronExpand />
                  }
                </button>
              </div>
            )}
            {showPinsInRange && savedPins.length > 0 && (
              <div className="pins-range-breakdown">
                {Object.keys(pinsInRangeByColor).length === 0
                  ? <div className="pins-range-item" style={{color:'#64748b'}}>No pins in range</div>
                  : PIN_COLORS.filter(c => pinsInRangeByColor[c.id]).map(c => (
                      <div key={c.id} className="pins-range-item">
                        <span className="pins-range-dot" style={{color: c.fill}}>&#9679;</span>
                        <span className="pins-range-count">{pinsInRangeByColor[c.id]}</span>
                        <span className="pins-range-label">{c.label}</span>
                      </div>
                    ))
                }
              </div>
            )}
            {overpassQuerySets.length > 0 && (
              <div className="stats-row pins-in-range-row">
                <span className="stat-num">{osmInRangeTotal}</span>
                <span className="stat-lbl"> OSM results in range</span>
                {osmInRange.length > 1 && (
                  <button className="pins-range-toggle" onClick={() => setShowOsmInRange(v => !v)} title={showOsmInRange ? 'Collapse' : 'Expand'}>
                    {showOsmInRange
                      ? <ChevronCollapse />
                      : <ChevronExpand />
                    }
                  </button>
                )}
              </div>
            )}
            {showOsmInRange && overpassQuerySets.length > 1 && (
              <div className="pins-range-breakdown">
                {osmInRange.every(r => r.count === 0)
                  ? <div className="pins-range-item" style={{color:'#64748b'}}>No OSM results in range</div>
                  : osmInRange.filter(r => r.count > 0).map((r, i) => (
                      <div key={i} className="pins-range-item">
                        <span className="pins-range-dot" style={{color:'#94a3b8'}}>&#9679;</span>
                        <span className="pins-range-count">{r.count}</span>
                        <span className="pins-range-label">{r.name}</span>
                      </div>
                    ))
                }
              </div>
            )}
            </>}
          </div>
          )} {/* end TRANSMISSION only */}



          {savedPins.length > 0 && (
            <div className="sp-section mobile-full">
              <div className="collapsible-header sp-label" onClick={() => setSavedPinsOpen(o => !o)} style={{cursor:'pointer',marginBottom:'4px',justifyContent:'space-between'}}>
                <span className="collapsible-chevron">{savedPinsOpen ? '▾' : '▸'}</span>
                <span>&#128205; Saved pins</span>
                <InfoTip text={TOOLTIPS.savedPins} />
                <button
                  className="pin-visibility-btn pin-clear-all-btn"
                  onClick={e => {
                    e.stopPropagation()
                    if (savedPins.length === 0) return
                    savedPins.forEach(p => p.marker?.remove())
                    setSavedPins([])
                  }}
                  title="Delete all saved pins"
                >Clear All</button>
              </div>
              {savedPinsOpen && <>
              {(() => {
                const metaKeys = [...new Set(savedPins.flatMap(p => p.metadata ? Object.keys(p.metadata) : []))].sort()
                const metaValues = key => [...new Set(savedPins.flatMap(p => p.metadata && p.metadata[key] != null && p.metadata[key] !== '' ? [String(p.metadata[key])] : []))].sort()
                return metaKeys.length > 0 ? (
                  <div className="pin-filter-section">
                    <div className="pin-filter-header" onClick={() => setPinFilterOpen(o => !o)} style={{cursor:'pointer'}}>
                      <span className="pin-filter-title">
                        <span className="pin-filter-chevron">{pinFilterOpen ? <ChevronCollapse size="11px" /> : <ChevronExpand size="11px" />}</span> Filter by
                      </span>
                      {pinFilters.length > 0 && (
                        <button className="pin-filter-clear-all" onClick={e => { e.stopPropagation(); setPinFilters([]) }}>clear all</button>
                      )}
                    </div>
                    {pinFilterOpen && <>
                    {pinFilters.map((f, fi) => (
                      <div key={fi} className="pin-filter-row">
                        <select className="pin-filter-combinator" value={f.combinator || '&'}
                          onChange={e => setPinFilters(prev => prev.map((x, i) => i === fi ? {...x, combinator: e.target.value} : x))}>
                          <option value="&">&</option>
                          <option value="|">|</option>
                          <option value="&!">&!</option>
                          <option value="|!">|!</option>
                        </select>
                        <select className="pin-filter-select" value={f.key}
                          onChange={e => setPinFilters(prev => prev.map((x, i) => i === fi ? {combinator: x.combinator || '&', key: e.target.value, value: ''} : x))}>
                          <option value="">— key —</option>
                          {metaKeys.map(k => <option key={k} value={k}>{k}</option>)}
                        </select>
                        {f.key && (
                          <select className="pin-filter-select" value={f.value}
                            onChange={e => setPinFilters(prev => prev.map((x, i) => i === fi ? {...x, value: e.target.value} : x))}>
                            <option value="">— any —</option>
                            {metaValues(f.key).map(v => <option key={v} value={v}>{v}</option>)}
                          </select>
                        )}
                        <button className="pin-filter-remove" onClick={() => setPinFilters(prev => prev.filter((_, i) => i !== fi))}>✕</button>
                      </div>
                    ))}
                    <button className="pin-filter-add" onClick={() => setPinFilters(prev => [...prev, {combinator: '&', key: '', value: ''}])}>+ Add filter</button>
                    </>}
                  </div>
                ) : null
              })()}
              <div className="saved-pins-list" ref={pinListRef}>
                {savedPins.filter(pin => pinPassesFilters(pin, pinFilters)).map(pin => {
                  const c = PIN_COLORS.find(x => x.id === pin.colorId) || PIN_COLORS[0]
                  const isExpanded = expandedPinId === pin.id
                  return (
                    <div key={pin.id} data-pin-id={pin.id} className={`saved-pin-entry${highlightPinId === pin.id ? ' pin-highlight' : ''}`}>
                      <div className="saved-pin-row">
                        <span className="saved-pin-dot" style={{ color: c.fill }}>&#9679;</span>
                        <span className="saved-pin-label"
                          onClick={() => { map.current?.flyTo({ center:pin.coords, zoom:15, duration:500 }); setHighlightPinId(pin.id) }}>
                          {pin.name || pin.label.split(',')[0]}
                        </span>
                        {pin.metadata && (
                          <button className="pin-data-btn" title="View OSM data"
                            onClick={() => setSavedOsmTooltipId(savedOsmTooltipId === pin.id ? null : pin.id)}>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M6,13.86h8v-2H6v2Zm0-3H18v-2H6v2Zm0-3H18v-2H6v2Zm6,14.62L9.11,18.21H4.17q-1.11,0-1.88-0.77T1.52,15.56V4.17q0-1.11 0.77-1.88T4.17,1.52H19.83q1.11,0 1.88,0.77t0.77,1.88V15.56q0,1.11-0.77,1.88t-1.88,0.77H14.87L12,22.48Zm0-4.74l1.47-2.16h6.37V4.16H4.16V15.58h6.37L12,17.74Zm0-7.88Z"/></svg>
                          </button>
                        )}
                        {pin.link && (
                          <a href={pin.link.startsWith('http') ? pin.link : 'https://' + pin.link}
                            target="_blank" rel="noopener noreferrer"
                            className="pin-link-icon" title={pin.link}
                            onClick={e => e.stopPropagation()}>&#8599;</a>
                        )}
                        <button
                          className={`pin-toggle-btn${isExpanded ? ' open' : ''}`}
                          onClick={() => setExpandedPinId(isExpanded ? null : pin.id)}
                          title={isExpanded ? 'Collapse' : 'Edit pin'}>
                          {isExpanded ? '▼' : '▶'}
                        </button>
                      </div>
                      {savedOsmTooltipId === pin.id && pin.metadata && (
                        <div className="overpass-data-box">
                          <div className="overpass-data-title">OSM {pin.osmType} · <a href={`https://www.openstreetmap.org/${pin.osmType}/${pin.osmId}`} target="_blank" rel="noopener noreferrer" style={{color:'#6366f1',fontSize:'10px'}}>view &#8599;</a></div>
                          {Object.entries(pin.metadata).length === 0
                            ? <div style={{color:'#64748b',fontSize:'10px'}}>No tags</div>
                            : Object.entries(pin.metadata).map(([k,v]) => (
                                <div key={k} className="overpass-tag-row">
                                  <span className="overpass-tag-key">{k}</span>
                                  <span className="overpass-tag-val">{v}</span>
                                </div>
                              ))
                          }
                        </div>
                      )}
                      {isExpanded && (
                        <div className="pin-editor">
                          <input className="pin-name-input" value={pin.name || ''}
                            placeholder="Rename pin..." autoFocus
                            onChange={e => handleRenamePin(pin.id, e.target.value)} />
                          <input className="pin-name-input" value={pin.link || ''}
                            placeholder="Add a link (optional)..."
                            onChange={e => handleLinkPin(pin.id, e.target.value)} />
                          <div className="pin-editor-footer">
                            <div className="pin-color-row">
                              {PIN_COLORS.map(col => (
                                <button key={col.id}
                                  className={`color-swatch${pin.colorId === col.id ? ' selected' : ''}`}
                                  style={{ background: col.fill, borderColor: pin.colorId === col.id ? '#fff' : col.fill }}
                                  title={col.label} onClick={() => handleColorPin(pin.id, col.id)} />
                              ))}
                            </div>
                            <button className="pin-delete-btn" onClick={() => handleDeletePin(pin.id)} title="Delete pin">
                              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="currentColor"><path d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9ZM7,6V19V6Z"/></svg>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>}
            </div>
          )}

          {overpassQuerySets.length > 0 && (() => {
            const activeSet = overpassQuerySets[activeQueryIdx] || overpassQuerySets[0]
            return (
              <div className="sp-section mobile-full">
                <div className="sp-label">
                  Query Results
                  <span style={{color:'#64748b',fontWeight:400,textTransform:'none',letterSpacing:'normal',fontSize:'10px',marginLeft:'4px'}}>
                    ({activeSet?.pins?.length ?? 0})
                  </span>
                </div>
                {overpassQuerySets.length > 1 && (
                  <select
                    className="overpass-query-select"
                    value={activeQueryIdx}
                    onChange={e => { setActiveQueryIdx(Number(e.target.value)); setOverpassTooltipId(null); setOverpassColorPickId(null) }}
                  >
                    {overpassQuerySets.map((qs, i) => (
                      <option key={i} value={i}>
                        {qs.name} ({qs.pins.length})
                      </option>
                    ))}
                  </select>
                )}
                {(activeSet?.pins?.length ?? 0) > 0 && (
                  <div className="osm-saveall-row">
                    <div className="osm-saveall-left">
                      <div className="osm-color-swatch-btn-wrap">
                        <button
                          className="osm-color-swatch-btn"
                          style={{ background: (PIN_COLORS.find(c => c.id === saveAllColor) || PIN_COLORS[0]).fill }}
                          title="Pick color"
                          onClick={() => setShowSaveAllPicker(v => !v)}
                        />
                        {showSaveAllPicker && (
                          <div className="osm-color-palette-tooltip">
                            {PIN_COLORS.map(col => (
                              <button key={col.id}
                                className={`color-swatch${saveAllColor === col.id ? ' selected' : ''}`}
                                style={{ background: col.fill, borderColor: saveAllColor === col.id ? '#fff' : col.fill }}
                                title={col.label}
                                onClick={() => { setSaveAllColor(col.id); setShowSaveAllPicker(false) }}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                      <button className="osm-saveall-btn osm-saveall-btn--save" title="Save all results"
                        onClick={() => {
                          const pins = [...(activeSet?.pins || [])]
                          pins.forEach(pin => handleOverpassSave(pin, saveAllColor, { expand: false }))
                          setShowSaveAllPicker(false)
                          setOverpassQuerySets(prev => {
                            const next = prev.filter((_, i) => i !== activeQueryIdx)
                            setActiveQueryIdx(idx => Math.min(idx, Math.max(0, next.length - 1)))
                            return next
                          })
                        }}>
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="11px" width="11px" fill="#16a34a"><path d="M9.55,18.45L3.4,12.3l1.89-1.89l4.26,4.26l9.16-9.16L20.6,7.4L9.55,18.45Z"/></svg>
                        Save All
                      </button>
                    </div>
                    <button className="osm-saveall-btn osm-saveall-btn--clear" title="Clear all results"
                      onClick={() => {
                        const pins = [...(activeSet?.pins || [])]
                        pins.forEach(pin => handleOverpassDelete(pin.id))
                        setOverpassQuerySets(prev => {
                          const next = prev.filter((_, i) => i !== activeQueryIdx)
                          setActiveQueryIdx(idx => Math.min(idx, Math.max(0, next.length - 1)))
                          return next
                        })
                      }}>
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="11px" width="11px" fill="#dc4a4a"><path d="M6.4,19.45L4.55,17.6l5.6-5.6L4.55,6.4L6.4,4.55l5.6,5.6l5.6-5.6L19.45,6.4L13.85,12l5.6,5.6L17.6,19.45L12,13.85l-5.6,5.6Z"/></svg>
                      Clear All
                    </button>
                  </div>
                )}
                <div className="saved-pins-list">
                  {(activeSet?.pins || []).map(pin => {
                    const isTooltipOpen = overpassTooltipId === pin.id
                    const isColorOpen = overpassColorPickId === pin.id
                    const dotColor = QUERY_COLORS[activeQueryIdx % QUERY_COLORS.length]
                    return (
                      <div key={pin.id} data-pin-id={pin.id} className={`saved-pin-entry${highlightPinId === pin.id ? ' pin-highlight' : ''}`}>
                        <div className="saved-pin-row">
                          <span className="saved-pin-dot" style={{color: dotColor}}>&#9679;</span>
                          <span className="saved-pin-label"
                            onClick={() => map.current?.flyTo({ center: pin.coords, zoom: 16, duration: 500 })}>
                            {pin.name}
                          </span>
                          <button className="pin-data-btn" title="View OSM data"
                            onClick={() => setOverpassTooltipId(isTooltipOpen ? null : pin.id)}>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M6,13.86h8v-2H6v2Zm0-3H18v-2H6v2Zm0-3H18v-2H6v2Zm6,14.62L9.11,18.21H4.17q-1.11,0-1.88-0.77T1.52,15.56V4.17q0-1.11 0.77-1.88T4.17,1.52H19.83q1.11,0 1.88,0.77t0.77,1.88V15.56q0,1.11-0.77,1.88t-1.88,0.77H14.87L12,22.48Zm0-4.74l1.47-2.16h6.37V4.16H4.16V15.58h6.37L12,17.74Zm0-7.88Z"/></svg>
                          </button>
                          <button className="pin-save-op-btn" title="Save pin"
                            onClick={() => setOverpassColorPickId(isColorOpen ? null : pin.id)}>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M9.55,18.45L3.4,12.3l1.89-1.89l4.26,4.26l9.16-9.16L20.6,7.4L9.55,18.45Z"/></svg>
                          </button>
                          <button className="pin-delete-btn" title="Delete"
                            onClick={() => handleOverpassDelete(pin.id)}>
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M6.4,19.45L4.55,17.6l5.6-5.6L4.55,6.4L6.4,4.55l5.6,5.6l5.6-5.6L19.45,6.4L13.85,12l5.6,5.6L17.6,19.45L12,13.85l-5.6,5.6Z"/></svg>
                          </button>
                        </div>
                        {isTooltipOpen && (
                          <div className="overpass-data-box">
                            <div className="overpass-data-title">OSM {pin.osmType} · <a href={`https://www.openstreetmap.org/${pin.osmType}/${pin.osmId}`} target="_blank" rel="noopener noreferrer" style={{color:'#6366f1',fontSize:'10px'}}>view &#8599;</a></div>
                            {Object.entries(pin.tags).length === 0
                              ? <div style={{color:'#64748b',fontSize:'10px'}}>No tags</div>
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
            )
          })()}

          <div className="sp-section mobile-full collapsible-section">
            <div className="collapsible-header" onClick={() => setShowDistricts(v => !v)} style={{marginBottom: showDistricts ? '4px' : 0}}>
              <span className="collapsible-chevron">{showDistricts ? '▾' : '▸'}</span>
              <span className="collapsible-title">Districts</span>
              <span style={{flex:1}}/>
              <button
                className={'dp-selectall-btn dp-selectall-btn--plus' + (Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === 1) ? ' active' : '')}
                title={Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === 1) ? 'Deselect all (+)' : 'Select all (+)'}
                onClick={e => { e.stopPropagation(); const all = Object.keys(DISTRICT_NAMES); if (all.every(k => (sentiment[k] ?? 0) === 1)) setSentiment(Object.fromEntries(all.map(k=>[k,0]))); else setSentiment(Object.fromEntries(all.map(k=>[k,1]))); }}
              >+</button>
              <button
                className={'dp-selectall-btn dp-selectall-btn--minus' + (Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === -1) ? ' active' : '')}
                title={Object.keys(DISTRICT_NAMES).every(k => (sentiment[k] ?? 0) === -1) ? 'Deselect all (-)' : 'Select all (-)'}
                onClick={e => { e.stopPropagation(); const all = Object.keys(DISTRICT_NAMES); if (all.every(k => (sentiment[k] ?? 0) === -1)) setSentiment(Object.fromEntries(all.map(k=>[k,0]))); else setSentiment(Object.fromEntries(all.map(k=>[k,-1]))); }}
              >-</button>
            </div>
            {showDistricts && (
              <DistrictPanel
                sentiment={sentiment}
                onChange={(num,val) => setSentiment(p => ({...p,[num]:val}))}
                onSelectAll={() => setSentiment(Object.fromEntries(Object.keys(DISTRICT_NAMES).map(k => [k, 1])))}
                onClearAll={() => setSentiment(Object.fromEntries(Object.keys(DISTRICT_NAMES).map(k => [k, -1])))}
                savedPins={savedPins}
                districtFeatures={districtFeatures}
                pinFilters={pinFilters}
                pinPassesFilters={pinPassesFilters}
              />
            )}
          </div>
        </div>

        <div ref={mapContainer} className="map-container">
          <div className="mobile-legend">
            <div className="legend-row">
              {[
                { key:'pos', cls:'pos', label:'Positive' },
                { key:'neg', cls:'neg', label:'Negative' },
                { key:'neu', cls:'neu', label:'Neutral'  },
              ].map(({ key, cls, label }) => (
                <span
                  key={key}
                  className={`legend-toggle${!legendFilter[key] ? ' legend-toggle-off' : ''}`}
                  onClick={() => setLegendFilter(f => ({ ...f, [key]: !f[key] }))}
                  title={legendFilter[key] ? `Hide ${label} districts` : `Show ${label} districts`}
                >
                  <span className={`sw ${cls}`} style={{opacity: legendFilter[key] ? 1 : 0.3}}/>
                  <span style={{opacity: legendFilter[key] ? 1 : 0.4}}>{label}</span>
                </span>
              ))}
            </div>
            <div className="lines-row">
              {Object.entries(LINE_COLORS).filter(([k]) => k.startsWith('U')).map(([ref,color]) => (
                <span key={ref} className="lbadge" style={{background:color}}>{ref}</span>
              ))}
              <span className="lbadge" style={{background:LINE_COLORS.tram}}>Tram</span>
            </div>
          </div>
        </div>
      </div>

      {(lightbox?.mode === 'welcome' || lightbox?.mode === 'help') && (
        <WelcomeLightbox
          helpOnly={lightbox.mode === 'help'}
          initialDest={dest}
          initialBudget={timeBudget}
          onClose={() => setLightbox(null)}
          onStart={handleWelcomeStart}
        />
      )}

      {lightbox?.mode === 'screenshot' && (
        <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
          <div className="lightbox screenshot-lightbox">
            <div className="lightbox-header">
              <span>Screenshot</span>
              <button className="lightbox-close" onClick={() => setLightbox(null)}>&#10005;</button>
            </div>
            <div className="screenshot-preview">
              <img src={lightbox.dataUrl} alt="Map screenshot" style={{width:'100%',borderRadius:'6px',display:'block'}} />
            </div>
            <div className="lightbox-actions">
              <a
                className="lightbox-btn primary"
                href={lightbox.dataUrl}
                download="wiener-map.png"
              >Save image</a>
              <button className="lightbox-btn" onClick={() => setLightbox(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {(lightbox?.mode === 'export' || lightbox?.mode === 'import') && (
        <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) setLightbox(null) }}>
          <div className="lightbox">
            <div className="lightbox-header">
              <span>{lightbox.mode === 'export' ? 'Export Session' : 'Import Session'}</span>
              <button className="lightbox-close" onClick={() => setLightbox(null)}>&#10005;</button>
            </div>
            <p className="lightbox-desc">
              {lightbox.mode === 'export'
                ? 'Copy the JSON below to save your pins and district selections.'
                : 'Paste a previously exported JSON to restore your session. Add “integration”: “update” to merge with the current map rather than replace it.'}
            </p>
            {lightbox.mode === 'export' && (() => {
              const allMetaKeys = [...new Set(savedPins.flatMap(p => p.metadata ? Object.keys(p.metadata) : []))].sort()
              if (allMetaKeys.length === 0) return null
              return (
                <div className="op-district-callout" style={{marginBottom:'10px'}}>
                  <button className="op-callout-toggle" onClick={() => setExportMetaCalloutOpen(v => !v)}>
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor" style={{flexShrink:0}}>
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
                    </svg>
                    <span>Metadata export{exportMetaKeys.filter(k=>k!=='').length > 0 ? ` · ${exportMetaKeys.filter(k=>k!=='').length} key${exportMetaKeys.filter(k=>k!=='').length>1?'s':''}` : ' · all keys'}</span>
                    {exportMetaCalloutOpen
                      ? <ChevronCollapse style={{marginLeft:'auto',flexShrink:0}} />
                      : <ChevronExpand style={{marginLeft:'auto',flexShrink:0}} />
                    }
                  </button>
                  {exportMetaCalloutOpen && (
                    <div className="op-callout-body">
                      <div className="op-callout-panel-label" style={{paddingTop:'10px'}}>
                        {exportMetaKeys.filter(k=>k!=='').length === 0
                          ? 'All metadata keys will be exported. Add keys below to export a subset.'
                          : 'Only the selected metadata keys will be exported.'}
                      </div>
                      {exportMetaKeys.map((k, i) => (
                        <div key={i} className="pin-filter-row" style={{marginTop:'6px'}}>
                          <select
                            className="pin-filter-select"
                            value={k}
                            onChange={e => setExportMetaKeys(prev => prev.map((x, j) => j === i ? e.target.value : x))}
                          >
                            <option value="">— select key —</option>
                            {allMetaKeys.map(mk => <option key={mk} value={mk}>{mk}</option>)}
                          </select>
                          <button className="pin-filter-remove" onClick={() => setExportMetaKeys(prev => prev.filter((_, j) => j !== i))}>✕</button>
                        </div>
                      ))}
                      <button className="pin-filter-add" style={{marginTop:'6px'}} onClick={() => setExportMetaKeys(prev => [...prev, ''])}>+ Add metadata key</button>
                    </div>
                  )}
                </div>
              )
            })()}
            {lightbox.mode === 'export' ? (() => {
              const fMeta = exportMetaKeys.filter(k => k !== '')
              const pinsToExport = pinFilters.length ? savedPins.filter(p => pinPassesFilters(p, pinFilters)) : savedPins
              const exportData = {
                savedPins: pinsToExport.map(({ id, coords, label, name, colorId, link, metadata, osmType, osmId }) => {
                  let meta = metadata
                  if (meta && fMeta.length > 0) {
                    meta = Object.fromEntries(fMeta.filter(k => k in meta).map(k => [k, meta[k]]))
                    if (Object.keys(meta).length === 0) meta = undefined
                  }
                  return { id, coords, label, name, colorId, link: link || '', ...(meta ? { metadata: meta, osmType, osmId } : {}) }
                }),
                sentiment,
              }
              const exportText = JSON.stringify(exportData, null, 2)
              return (
                <>
                  <textarea className="lightbox-textarea" value={exportText} readOnly spellCheck={false} onChange={() => {}} />
                  <div className="lightbox-actions">
                    <button className="lightbox-btn primary" onClick={() => navigator.clipboard?.writeText(exportText)}>Copy to clipboard</button>
                    <button className="lightbox-btn" onClick={() => setLightbox(null)}>Close</button>
                  </div>
                </>
              )
            })() : (
              <>
                <textarea className="lightbox-textarea"
                  value={lightbox.text}
                  onChange={e => setLightbox(lb => ({ ...lb, text: e.target.value }))}
                  spellCheck={false} />
                <div className="lightbox-actions">
                  <button className="lightbox-btn" onClick={async () => {
                    const r = await fetch('/demo.json'); const txt = await r.text()
                    setLightbox(lb => ({ ...lb, text: txt }))
                  }}>Load demo data</button>
                  <button className="lightbox-btn primary" onClick={() => handleImport(lightbox.text)}>Import</button>
                  <button className="lightbox-btn" onClick={() => setLightbox(null)}>Close</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {lightbox?.mode === 'overpass' && (
        <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget && !lightbox.loading) setLightbox(null) }}>
          <div className="lightbox overpass-lightbox">
            <div className="lightbox-header">
              <span>OSM Overpass Query</span>
              <button className="lightbox-close" onClick={() => !lightbox.loading && setLightbox(null)}>&#10005;</button>
            </div>
            <p className="lightbox-desc">Enter an Overpass QL query to find OSM points of interest. Paste multiple queries at once by separating them with a <code style={{background:'rgba(255,255,255,0.07)',padding:'1px 4px',borderRadius:'3px',fontSize:'10px'}}># Query Name</code> header line - each runs in sequence and the side panel shows results per named set via a dropdown. Use <code style={{background:'rgba(255,255,255,0.07)',padding:'1px 4px',borderRadius:'3px',fontSize:'10px'}}>{'{{bbox}}'}</code> as a placeholder for the visible map bounds.</p>

            {/* ── District Filter Callout ──────────────────────────────────── */}
            <div className="op-district-callout">
              <button className="op-callout-toggle" onClick={() => setOverpassLegendOpen(v => !v)}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor" style={{flexShrink:0}}>
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
                </svg>
                <span>District filter applies to this query</span>
                {overpassLegendOpen
                  ? <ChevronCollapse style={{marginLeft:'auto',flexShrink:0}} />
                  : <ChevronExpand style={{marginLeft:'auto',flexShrink:0}} />
                }
              </button>
              {overpassLegendOpen && (
                <div className="op-callout-body">
                  <div className="op-legend-rows">
                    <div className="op-legend-row">
                      <span className="op-legend-dot op-legend-dot--green"/>
                      <span><strong>Green districts selected</strong> - only those districts are queried; all others are ignored</span>
                    </div>
                    <div className="op-legend-row">
                      <span className="op-legend-dot op-legend-dot--red"/>
                      <span><strong>Red districts only</strong> - results from those districts are excluded; everything else is included</span>
                    </div>
                    <div className="op-legend-row">
                      <span className="op-legend-dot op-legend-dot--grey"/>
                      <span><strong>No districts selected</strong> - query area or full map view is used as-is</span>
                    </div>
                  </div>
                  <div className="op-callout-divider"/>
                  <div className="op-callout-panel-label">Override districts for this query only:</div>
                  {(() => {
                    const lbKeys = Object.keys(DISTRICT_NAMES)
                    const lbAllPlus  = lbKeys.every(k => (lightboxSentiment[k] ?? 0) === 1)
                    const lbAllMinus = lbKeys.every(k => (lightboxSentiment[k] ?? 0) === -1)
                    return (
                      <div className="dp-selectall-row">
                        <span className="dp-selectall-spacer"/>
                        <button
                          className={'dp-selectall-btn dp-selectall-btn--plus' + (lbAllPlus ? ' active' : '')}
                          title={lbAllPlus ? 'Deselect all (+)' : 'Select all (+)'}
                          onClick={() => setLightboxSentiment(Object.fromEntries(lbKeys.map(k => [k, lbAllPlus ? 0 : 1])))}>+</button>
                        <span className="dp-selectall-spacer"/>
                        <button
                          className={'dp-selectall-btn dp-selectall-btn--minus' + (lbAllMinus ? ' active' : '')}
                          title={lbAllMinus ? 'Deselect all (-)' : 'Select all (-)'}
                          onClick={() => setLightboxSentiment(Object.fromEntries(lbKeys.map(k => [k, lbAllMinus ? 0 : -1])))}>-</button>
                      </div>
                    )
                  })()}
                  <div className="op-district-mini">
                    {Object.entries(DISTRICT_NAMES).map(([num, name]) => {
                      const val = lightboxSentiment[num] ?? 0
                      return (
                        <label key={num} className="dp-row" title={name}>
                          <span className="dp-num">{num}</span>
                          <span className="dp-name">{name}</span>
                          <div className="dp-checks">
                            <input type="checkbox" checked={val === 1} onChange={() => setLightboxSentiment(p => ({...p,[num]: p[num]===1?0:1}))} />
                            <span className="dp-plus">+</span>
                            <input type="checkbox" checked={val === -1} onChange={() => setLightboxSentiment(p => ({...p,[num]: p[num]===-1?0:-1}))} />
                            <span className="dp-minus">-</span>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <textarea className="lightbox-textarea" style={{minHeight:'100px', height:'150px'}}
              value={lightbox.query}
              placeholder="Enter Overpass QL query here..."
              onChange={e => setLightbox(lb => ({ ...lb, query: e.target.value }))}
              spellCheck={false}
              disabled={lightbox.loading} />
            {lightbox.error && <p style={{color:'#f87171',fontSize:'11px',margin:0}}>Error: {lightbox.error}</p>}
            <div className="lightbox-actions">
              <button className="lightbox-btn" onClick={() => setLightbox(null)} disabled={lightbox.loading}>Cancel</button>
              <button className="lightbox-btn primary" disabled={!lightbox.query?.trim() || lightbox.loading}
                onClick={() => handleOverpassSearch(lightbox.query, lightboxSentiment)}>
                Search
              </button>
            </div>
          </div>
        </div>
      )}

      {overpassNotif && (
        <div className={`overpass-toast overpass-toast--${overpassNotif.type}`} role="status">
          <span className="overpass-toast-msg">{overpassNotif.msg}</span>
          <button className="overpass-toast-close" onClick={() => setOverpassNotif(null)}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M6.4,19.45L4.55,17.6l5.6-5.6L4.55,6.4L6.4,4.55l5.6,5.6l5.6-5.6L19.45,6.4L13.85,12l5.6,5.6L17.6,19.45L12,13.85l-5.6,5.6Z"/></svg>
          </button>
        </div>
      )}
    </div>
  )
}