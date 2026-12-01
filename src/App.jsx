import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import mapboxgl from 'mapbox-gl'
import * as turf from '@turf/turf'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

// ── Component imports ─────────────────────────────────────────────────────────
import InfoTip from './components/InfoTip.jsx'
import GeoSearch from './components/GeoSearch.jsx'
import DistrictPanel from './components/DistrictPanel.jsx'
import Navbar from './components/Navbar.jsx'
import LightboxRouter from './components/LightboxRouter.jsx'
import StopPopup from './components/StopPopup.jsx'
import Toast from './components/Toast.jsx'
import OverpassPanel from './components/OverpassPanel.jsx'
import { ChevronExpand, ChevronCollapse } from './components/Chevrons.jsx'
import SavedPinList from './components/SavedPinList.jsx'
import { formatMetricDist } from './utils/format.js'
import { pinPassesFilters } from './utils/pinFilters.js'
import { getStopLines } from './utils/stopLines.js'
import { loadJson } from './utils/loadJson.js'
import { useIsMobile } from './utils/useIsMobile.js'
import {
  DEFAULT_DEST, WALK_SPEED_KMH, MAX_ALIGHT_WALK_MIN, HOME_SNAP_M,
  WIEN_LOGO, PIN_COLORS, DISTRICT_NAMES, DEFAULT_SENTIMENT,
  LINE_COLORS, QUERY_RESULT_COLOR, TOOLTIPS, TRANSMISSION_HEATMAP_OPACITY,
  EMPTY_CIRCLE_COLOR, MAP_MODES, VIENNA_BOUNDS,
} from './constants.jsx'

// ── Environment ───────────────────────────────────────────────────────────────
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN
const OVERPASS_CH_KEY = import.meta.env.VITE_OVERPASS_CH_TOKEN

const MOBILE_LIGHTBOX = { mode: 'welcome', mobile: true }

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
        wrongDirOptions.push({ line })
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
        total:       Math.round(total * 10) / 10,
      })
    }
    if (!validOptions.length && !wrongDirOptions.length) continue
    validOptions.sort((a, b) => a.total - b.total)
    output[osmId] = {
      name:          stopInfo.name,
      coords:        stopInfo.coords,
      best:          validOptions[0] || null,
      allOptions:    validOptions,
      wrongDirRoutes: wrongDirOptions,
      opposite_ids:  stopInfo.opposite_ids || {},
    }
  }
  return output
}

// The fastest option from a stop that uses an enabled line, or null if there is none.
// `allOptions` is already sorted by total travel time.
function getActiveBest(result, disabledLines) {
  return result.allOptions.find(o => !disabledLines.has(o.line)) || null
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  // ════════════════════════════════════════════════════════════════════════════
  // STATE
  //
  // All shared state lives here and is passed down as props. Grouped by feature.
  //   useState  - drives rendering
  //   useRef    - map objects, DOM nodes, and values that Mapbox callbacks must
  //               read synchronously; changing a ref does not re-render
  // Counts and heatmap figures are not stored: they are derived further down.
  // ════════════════════════════════════════════════════════════════════════════

  // ── Map instance ──────────────────────────────────────────────────────────
  const mapContainer = useRef(null)
  const map = useRef(null)
  const [mapReady, setMapReady] = useState(false)   // true once sources + layers exist; gate map effects on it

  // ── Transit data ──────────────────────────────────────────────────────────
  const [rawData, setRawData] = useState(null)           // { stopData, lineData } fetched from /public
  const [stopLines, setStopLines] = useState(null)             // { stopId: [line refs] }
  const [stopResults, setStopResults] = useState(null)   // per-stop routes to `dest`, recomputed when dest changes

  // ── View mode and map visibility ──────────────────────────────────────────
  const isMobile = useIsMobile()
  const [mapMode, setMapMode] = useState(MAP_MODES.MAP)
  const [legendFilter, setLegendFilter] = useState({ pos: true, neg: true, neu: true })  // district sentiments whose stops are shown
  const [pinsVisible, setPinsVisible] = useState(true)

  // ── Transit lines and stop selection ──────────────────────────────────────
  const [disabledLines, setDisabledLines] = useState(new Set())  // line refs that are toggled OFF
  const [tramExpanded, setTramExpanded] = useState(false)        // individual tram line list in the legend
  const [clickedStop, setClickedStop] = useState(null)           // { osmId, stopName, lngLat }; drives StopPopup

  // ── Transportation mode ───────────────────────────────────────────────────
  const [transportOpen, setTransportOpen] = useState(true)       // settings section collapsed/expanded
  const [transWalkMin, setTransWalkMin] = useState(5)            // walk-radius minutes
  const [showPinsNearBreakdown, setShowPinsNearBreakdown] = useState(false)

  // ── Transmission mode ─────────────────────────────────────────────────────
  const [dest, setDest] = useState(DEFAULT_DEST)                 // origin of the reach analysis
  const destMarkerRef = useRef(null)                             // draggable map marker for `dest`
  const [timeBudget, setTimeBudget] = useState(30)               // minutes: transit + walk
  const [transmissionOpen, setTransmissionOpen] = useState(true)
  const [showPinsInRange, setShowPinsInRange] = useState(false)
  const [showOsmInRange, setShowOsmInRange] = useState(false)

  // ── Districts ─────────────────────────────────────────────────────────────
  const [sentiment, setSentiment] = useState(DEFAULT_SENTIMENT)  // districtNum -> 1 | 0 | -1
  const [showDistricts, setShowDistricts] = useState(true)
  // The polygons are held twice and set together on map load:
  //   state - re-renders DistrictPanel
  //   ref   - read inside callbacks, where stale state would miss point-in-polygon checks
  const [districtFeatures, setDistrictFeatures] = useState([])
  const districtFeaturesRef = useRef([])

  // ── Saved pins ────────────────────────────────────────────────────────────
  // Each pin carries its live Mapbox marker in `pin.marker` (null until the map exists).
  const [savedPins, setSavedPins] = useState([])
  // Mirror of savedPins for callbacks that run outside render or are memoised
  // with stable deps (marker backfill, import, clear all) and would otherwise see
  // a stale list. Written only by the sync effect below; never set savedPins through it.
  const savedPinsRef = useRef([])
  const [savedPinsOpen, setSavedPinsOpen] = useState(true)
  const [expandedPinId, setExpandedPinId] = useState(null)       // pin whose editor is open
  const [highlightPinId, setHighlightPinId] = useState(null)
  const [scrollToPinId, setScrollToPinId] = useState(null)       // one-shot request set by marker clicks
  const pinListRef = useRef(null)
  const [savedOsmTooltipId, setSavedOsmTooltipId] = useState(null)

  // ── Pin metadata filters ──────────────────────────────────────────────────
  // Applies to the list, markers, counts, heatmap and export.
  const [pinFilters, setPinFilters] = useState([])               // [{ combinator, key, value }]
  const [pinFilterOpen, setPinFilterOpen] = useState(false)

  // ── Address search (navbar "drop a pin") ──────────────────────────────────
  const [pendingPoi, setPendingPoi] = useState(null)             // searched place not yet saved
  const poiMarkerRef = useRef(null)
  const poiGeoSearchRef = useRef(null)                           // exposes the search box's clear()

  // ── Heatmap ───────────────────────────────────────────────────────────────
  const [heatmapOn, setHeatmapOn] = useState(false)
  const [heatmapOpen, setHeatmapOpen] = useState(true)
  const [heatmapCellM, setHeatmapCellM] = useState(500)          // grid cell size in metres (MAP mode)
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.30)
  const [heatmapTX, setHeatmapTX] = useState(0)                  // grid offset, 0-1 fraction of cell width
  const [heatmapTY, setHeatmapTY] = useState(0)                  // grid offset, 0-1 fraction of cell height
  const [showHeatmapBreakdown, setShowHeatmapBreakdown] = useState(false)

  // ── Overpass: query results ───────────────────────────────────────────────
  const [overpassQuerySets, setOverpassQuerySets] = useState([]) // [{ name, pins: [] }]
  const [activeQueryIdx, setActiveQueryIdx] = useState(0)
  const overpassMarkerRefs = useRef({})                          // pin id -> Mapbox marker
  const [overpassTooltipId, setOverpassTooltipId] = useState(null)
  const [overpassColorPickId, setOverpassColorPickId] = useState(null)
  const [saveAllColor, setSaveAllColor] = useState(PIN_COLORS[0].id)
  const [showSaveAllPicker, setShowSaveAllPicker] = useState(false)

  // ── Overpass: query modal and request status ──────────────────────────────
  const [lightboxSentiment, setLightboxSentiment] = useState(DEFAULT_SENTIMENT)  // per-query district override
  const [overpassLegendOpen, setOverpassLegendOpen] = useState(false)
  const overpassLastRef = useRef({ query: '', error: null, sentiment: null })    // restores the modal after an error
  const [overpassSearching, setOverpassSearching] = useState(false)
  const [overpassNotif, setOverpassNotif] = useState(null)       // Toast: { type: 'pending'|'success'|'error', msg }

  // ── Modals ────────────────────────────────────────────────────────────────
  const [lightbox, setLightbox] = useState(null)                 // { mode, ... }; see LightboxRouter
  const [exportMetaKeys, setExportMetaKeys] = useState([])       // metadata keys to export; empty = all
  const [exportMetaCalloutOpen, setExportMetaCalloutOpen] = useState(false)

  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: keep refs, markers and the pin list in step with state
  // ════════════════════════════════════════════════════════════════════════════
  useEffect(() => { savedPinsRef.current = savedPins }, [savedPins])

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

  // Show only the markers for pins in the active query set. Visibility is read from the
  // pin list itself, so it stays correct when a set is removed and the others shift down.
  useEffect(() => {
    const visible = new Set(overpassQuerySets[activeQueryIdx]?.pins.map(p => p.id))
    Object.entries(overpassMarkerRefs.current).forEach(([id, marker]) => {
      if (!visible.has(id)) marker.remove()
      else if (map.current) marker.addTo(map.current)
    })
  }, [overpassQuerySets, activeQueryIdx])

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

  // ════════════════════════════════════════════════════════════════════════════
  // PIN FILTERING
  // ════════════════════════════════════════════════════════════════════════════
  // ════════════════════════════════════════════════════════════════════════════
  // FILTERS: district legend + line toggles
  // ════════════════════════════════════════════════════════════════════════════
  // Helper: district sentiment (1=pos, -1=neg, 0=neu) at a [lng, lat] point
  const getDistrictSentiment = useCallback((coords) => {
    const pt = turf.point(coords)
    const feat = districtFeaturesRef.current.find(f => {
      try { return turf.booleanPointInPolygon(pt, f) } catch { return false }
    })
    if (!feat) return 0
    return sentiment[feat.properties.districtNum] ?? 0
  }, [sentiment])

  // Helper: does the district at this point pass the current legend filter? (stops and pins)
  const passesLegendFilter = useCallback((coords) => {
    const val = getDistrictSentiment(coords)
    if (val === 1  && !legendFilter.pos) return false
    if (val === -1 && !legendFilter.neg) return false
    if (val === 0  && !legendFilter.neu) return false
    return true
  }, [getDistrictSentiment, legendFilter])

  // Helper: does a stop serve at least one enabled line?
  const stopPassesLineFilter = useCallback((stop) => {
    if (!disabledLines.size) return true          // fast path: nothing disabled
    // Until stopLines has loaded, fall back to the lines listed on the stop
    const refs = stopLines?.[stop.id] || stop.routes?.map(r => r.line)
    if (!refs?.length) return true                // no known lines — keep it
    return refs.some(ref => !disabledLines.has(ref))
  }, [disabledLines, stopLines])

  // Stop nodes to hide: every line serving them is toggled off
  const hiddenStopIds = useMemo(() => new Set(
    Object.entries(stopLines || {})
      .filter(([, refs]) => refs.length > 0 && refs.every(ref => disabledLines.has(ref)))
      .map(([id]) => id)
  ), [stopLines, disabledLines])

  // Combined gate: stop must pass both district and line filters
  const stopPasses = useCallback((stop) => {
    if (!stop.coords) return false
    return passesLegendFilter(stop.coords) && stopPassesLineFilter(stop)
  }, [passesLegendFilter, stopPassesLineFilter])

  // MAP-mode heatmap: pins passing both the metadata filters and the district legend.
  // The drawn grid and "max pins / cell" read this same list.
  // mapReady is a dependency because district shapes load with the map.
  const mapHeatmapPins = useMemo(() => {
    if (!heatmapOn || mapMode !== MAP_MODES.MAP || !mapReady) return []
    return savedPins.filter(p => pinPassesFilters(p, pinFilters) && passesLegendFilter(p.coords))
  }, [heatmapOn, mapMode, mapReady, savedPins, pinFilters, passesLegendFilter])

  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: marker visibility and MAP-mode heatmap grid
  // ════════════════════════════════════════════════════════════════════════════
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
    if (!heatmapOn || savedPins.length === 0 || mapMode === MAP_MODES.TRANSPORTATION || mapMode === MAP_MODES.TRANSMISSION) {
      map.current.getSource('heatmap-grid').setData({ type:'FeatureCollection', features:[] })
      map.current.setLayoutProperty('heatmap-grid-fill', 'visibility', 'none')
      return
    }
    map.current.setLayoutProperty('heatmap-grid-fill', 'visibility', 'visible')
    const { lngMin: LNG_MIN, latMin: LAT_MIN, refLat } = VIENNA_BOUNDS
    const cellKm = heatmapCellM / 1000
    // Approximate degrees per cellKm at Vienna's latitude
    const dLat = cellKm / 111.32
    const dLng = cellKm / (111.32 * Math.cos(refLat * Math.PI / 180))
    // The pinsVisible toggle hides markers only; it does not change the grid
    const gridPins = mapHeatmapPins
    // Apply translation offset (fraction of cell)
    const offLng = heatmapTX * dLng
    const offLat = heatmapTY * dLat
    // First pass: assign each pin to an offset bin.
    // Shift the coordinate space by -offset before flooring so the grid cells
    // move with the offset. Pins west or south of the grid origin get negative
    // indices, so every pin is drawn in the cell where it actually sits.
    const cellCounts = new Map()
    for (const pin of gridPins) {
      const [pLng, pLat] = pin.coords
      const col = Math.floor((pLng - LNG_MIN - offLng) / dLng)
      const row = Math.floor((pLat - LAT_MIN - offLat) / dLat)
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
        const c2 = Math.floor((pLng - LNG_MIN - offLng) / dLng)
        const r2 = Math.floor((pLat - LAT_MIN - offLat) / dLat)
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
  }, [heatmapOn, mapMode, savedPins, mapHeatmapPins, heatmapCellM, heatmapTX, heatmapTY, heatmapOpacity, mapReady])

  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: startup, data loading and map initialisation
  // ════════════════════════════════════════════════════════════════════════════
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
    ]).then(([stopData, lineData]) => {
      for (const [id, stop] of Object.entries(stopData)) stop.id = id
      setRawData({ stopData, lineData })
    })
  }, [])

  // Lines per stop node. Loaded separately so stop data does not wait for the
  // large line file, which the map shares.
  useEffect(() => {
    if (!rawData) return
    Promise.all([
      loadJson('/wiener_linien_stops.geojson'),
      loadJson('/wiener_linien_lines.geojson'),
    ]).then(([stopsGeo, linesGeo]) => setStopLines(getStopLines(rawData.stopData, stopsGeo, linesGeo)))
  }, [rawData])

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
      // Keeps the rendered frame in the WebGL buffer so the Capture button can
      // read it with getCanvas().toDataURL(). Mapbox defaults to false for
      // performance, and the option can only be set when the map is created.
      // Removing it without capturing during a render event gives blank screenshots.
      preserveDrawingBuffer: true,
    })
    map.current.on('error', e => console.error('Mapbox:', e.error))
    map.current.on('load', async () => {
      const [stops, lines, districts] = await Promise.all([
        loadJson('/wiener_linien_stops.geojson'),
        loadJson('/wiener_linien_lines.geojson'),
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

  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: transit map layers
  // ════════════════════════════════════════════════════════════════════════════
  // Transmission mode: the walking circles reachable within the time budget, after the
  // district legend and line toggles. The map layer, heatmap and counts all read this list.
  const reachableStops = useMemo(() => {
    if (!stopResults) return []
    const reachable = []
    for (const [osmId, result] of Object.entries(stopResults)) {
      const rawStop = rawData?.stopData?.[osmId]
      if (!rawStop || !passesLegendFilter(rawStop.coords)) continue
      const activeBest = getActiveBest(result, disabledLines)
      if (!activeBest) continue
      const radiusKm = ((timeBudget - activeBest.total) / 60) * WALK_SPEED_KMH
      if (radiusKm < 0.05) continue
      reachable.push({ osmId, coords: result.coords, radiusKm })
    }
    return reachable
  }, [stopResults, rawData, timeBudget, passesLegendFilter, disabledLines])

  useEffect(() => {
    if (!mapReady) return
    const circles = []
    for (const { coords, radiusKm } of reachableStops) {
      try { circles.push(turf.circle(coords, radiusKm, { steps:32, units:'kilometers' })) } catch {}
    }
    map.current?.getSource('walking-circles')?.setData({ type:'FeatureCollection', features:circles })
  }, [mapReady, reachableStops])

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
    const showTransit = mapMode !== MAP_MODES.MAP
    const showCircles = mapMode === MAP_MODES.TRANSMISSION
    const setVis = (id, show) => { try { map.current.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none') } catch {} }
    setVis('transit-lines-layer', showTransit)
    setVis('transit-stops-layer', showTransit)
    setVis('walking-circles-fill', showCircles)
    setVis('walking-circles-border', showCircles)
    // Station circles only shown on slider drag in TRANSPORTATION mode; hide on mode change
    if (!showTransit || mapMode !== MAP_MODES.TRANSPORTATION) {
      setVis('station-circles-fill', false)
      setVis('station-circles-border', false)
    }
    // Hide origin pin in plain map mode
    if (destMarkerRef.current) {
      destMarkerRef.current.getElement().style.display = mapMode === MAP_MODES.TRANSMISSION ? '' : 'none'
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

  // Hide stop nodes whose lines are all toggled off. A filtered stop is not clickable.
  useEffect(() => {
    if (!mapReady || !map.current) return
    const filter = hiddenStopIds.size
      ? ['!', ['in', ['get', '@id'], ['literal', [...hiddenStopIds]]]]
      : null
    map.current.setFilter('transit-stops-layer', filter)
  }, [mapReady, hiddenStopIds])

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
    if (!heatmapOn || mapMode !== MAP_MODES.TRANSPORTATION || !rawData?.stopData || savedPins.length === 0) return null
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
  }, [heatmapOn, mapMode, rawData, savedPins, transWalkMin, pinFilters, stopPasses])

  // Per-stop pin counts for transmission heatmap (variable radii based on transit reach)
  const stopPinCountsTransmission = useMemo(() => {
    if (!heatmapOn || mapMode !== MAP_MODES.TRANSMISSION || !stopResults || savedPins.length === 0) return null
    const gridPins = savedPins.filter(p => pinPassesFilters(p, pinFilters))
    const counts = {}
    for (const { osmId, coords, radiusKm } of reachableStops) {
      let circle
      try { circle = turf.circle(coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
      let count = 0
      for (const pin of gridPins) {
        if (turf.booleanPointInPolygon(turf.point(pin.coords), circle)) count++
      }
      counts[osmId] = count
    }
    return counts
  }, [heatmapOn, mapMode, stopResults, reachableStops, savedPins, pinFilters])

  // Draw or clear the clicked-stop walk circle (Transportation mode)
  useEffect(() => {
    if (!mapReady) return
    if (!clickedStop || mapMode !== MAP_MODES.TRANSPORTATION) {
      map.current?.getSource('clicked-stop-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const rawStop = rawData?.stopData?.[clickedStop.osmId]
    if (!rawStop?.coords) return
    // Hide circle if all lines at this stop are toggled off
    if (!stopPassesLineFilter(rawStop)) {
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
  }, [clickedStop, mapMode, mapReady, rawData, transWalkMin, stopPassesLineFilter, pinFilters, heatmapOn, stopPinCounts, heatmapColor])

  // Draw bold walk circle for clicked stop in Transmission mode
  useEffect(() => {
    if (!mapReady) return
    if (!clickedStop || mapMode !== MAP_MODES.TRANSMISSION) {
      map.current?.getSource('selected-walking-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const result = stopResults?.[clickedStop.osmId]
    if (!result) {
      map.current?.getSource('selected-walking-circle')?.setData({ type:'FeatureCollection', features:[] })
      return
    }
    const activeBest = getActiveBest(result, disabledLines)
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

  // ════════════════════════════════════════════════════════════════════════════
  // HANDLERS: address search and saved pins
  // ════════════════════════════════════════════════════════════════════════════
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

  const handleClearAllPins = useCallback(() => {
    savedPinsRef.current.forEach(p => p.marker?.remove())
    setSavedPins([])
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

  // ════════════════════════════════════════════════════════════════════════════
  // HANDLERS: session import
  // ════════════════════════════════════════════════════════════════════════════
  /**
   * Build marker+pin objects from a raw JSON pin array and attach them to map.current.
   * @param {object[]} rawPins    - Raw pin data (from export JSON or Overpass save).
   * @param {Set<string>} existingIds - IDs already in savedPins; collisions get a new UUID.
   * @returns {object[]} Pin objects with { ...rawPin, id, marker, metadata }.
   * Side effect: each marker is added to map.current (if the map is ready).
   * Call it outside setSavedPins updater functions: updaters must be free of side
   * effects, and this one adds markers to the map.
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

  // Apply an exported session (pins and/or district sentiment). `integration` in the JSON
  // is 'set' (default, replace) or 'update' (merge). Throws if the text is not valid JSON.
  const importSession = useCallback((jsonText) => {
    const data = JSON.parse(jsonText)
    const merge = data.integration === 'update'
    if (Array.isArray(data.savedPins)) {
      if (merge) {
        // Build pins outside the setSavedPins updater: buildPins adds markers to the map,
        // and updaters must be free of side effects.
        // savedPinsRef gives the current pins without needing the updater's prev.
        const existingCoords = new Set(savedPinsRef.current.map(p => p.coords?.join(',')))
        const added = buildPins(data.savedPins.filter(p => !existingCoords.has(p.coords?.join(','))))
        setSavedPins(prev => [...prev, ...added])
      } else {
        setSavedPins(prev => { prev.forEach(p => p.marker?.remove()); return [] })
        setSavedPins(buildPins(data.savedPins))
      }
    }
    if (data.sentiment) {
      setSentiment(prev => merge ? { ...prev, ...data.sentiment } : data.sentiment)
    }
  }, [buildPins])

  // Import modal: stays open if the text is invalid
  const handleImport = useCallback((jsonText) => {
    try {
      importSession(jsonText)
      setLightbox(null)
    } catch {
      alert('Invalid JSON - please check the data and try again.')
    }
  }, [importSession])

  // Welcome modal: applies origin and budget, then closes even if the import fails
  const handleWelcomeStart = useCallback(({ dest: newDest, budget, importJson }) => {
    if (newDest) setDest(newDest)
    if (budget) setTimeBudget(budget)
    if (importJson) {
      try {
        importSession(importJson)
      } catch {
        alert('Invalid JSON in import - pins were not restored.')
      }
    }
    setLightbox(null)
  }, [importSession])

  // ════════════════════════════════════════════════════════════════════════════
  // HANDLERS: Overpass query
  // ════════════════════════════════════════════════════════════════════════════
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

    const buildSingleQuery = (areaFilters, qBase) => {
      // areaFilters: array of strings — poly:"lat lon ..." or bbox:s,w,n,e
      // qBase: one query block's QL with meta settings stripped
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

    // Clear all existing overpass markers
    Object.values(overpassMarkerRefs.current).forEach(marker => marker.remove())
    overpassMarkerRefs.current = {}
    setOverpassQuerySets([])
    setActiveQueryIdx(0)

    try {
      const resultSets = []
      for (let qi = 0; qi < queryBlocks.length; qi++) {
        const { name: blockName, ql: blockQl } = queryBlocks[qi]
        setOverpassNotif({ type: 'pending', msg: queryBlocks.length > 1 ? `Query ${qi + 1}/${queryBlocks.length}: ${blockName}…` : 'Requesting OSM data…' })

        // Build the targeted query for this block
        const baseQl = stripMeta(blockQl)
        const hasBboxBlock = /\{\{bbox\}\}/.test(baseQl)

        // Area priority: green districts, then {{bbox}} in the query, then the map bbox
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
          pinEl.innerHTML = `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="${QUERY_RESULT_COLOR}" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
          const marker = new mapboxgl.Marker({ element: pinEl, anchor: 'bottom' })
            .setLngLat([lon, lat])
          overpassMarkerRefs.current[id] = marker   // added to the map by the visibility effect
          newPins.push({ id, name, coords: [lon, lat], tags: el.tags || {}, osmType: el.type, osmId: el.id })
        }
        resultSets.push({ name: blockName, pins: newPins })
      }

      setOverpassQuerySets(resultSets)
      setActiveQueryIdx(0)
      setOverpassSearching(false)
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
      overpassLastRef.current.error = err.message
      overpassLastRef.current.sentiment = lbSentiment || usedSentiment
      setLightbox({ mode: 'overpass', query, error: err.message, sentiment: lbSentiment || usedSentiment })
      setOverpassNotif({ type: 'error', msg: err.message })
    }
  }, [sentiment])


  const handleOverpassSave = useCallback((opPin, colorId, { expand = true } = {}) => {
    const c = PIN_COLORS.find(x => x.id === colorId) || PIN_COLORS[0]
    const el = makePinEl(c.fill, c.stroke, 'saved-pin')
    const id = Date.now() + Math.random()
    el.addEventListener('click', () => setScrollToPinId(id))
    overpassMarkerRefs.current[opPin.id]?.remove()
    delete overpassMarkerRefs.current[opPin.id]
    const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat(opPin.coords)
      .addTo(map.current)
    setSavedPins(prev => [...prev, { id, coords: opPin.coords, label: opPin.name, name: opPin.name, colorId, link: '', marker, metadata: opPin.tags, osmType: opPin.osmType, osmId: opPin.osmId }])
    // Pin ids are unique across query sets, so no dependency on which set is showing
    setOverpassQuerySets(prev => prev.map(qs => ({ ...qs, pins: qs.pins.filter(p => p.id !== opPin.id) })))
    setOverpassColorPickId(null)
    if (expand) setExpandedPinId(id)
  }, [])

  const handleOverpassDelete = useCallback((id) => {
    overpassMarkerRefs.current[id]?.remove()
    delete overpassMarkerRefs.current[id]
    setOverpassQuerySets(prev => prev.map(qs => ({ ...qs, pins: qs.pins.filter(p => p.id !== id) })))
    setOverpassColorPickId(null)
    setOverpassTooltipId(null)
  }, [])

  // ════════════════════════════════════════════════════════════════════════════
  // DERIVED VALUES: computed from state, never stored
  // ════════════════════════════════════════════════════════════════════════════
  const activeStops = Object.entries(stopResults || {}).filter(([id, r]) => {
    const rawStop = rawData?.stopData?.[id]
    const activeBest = getActiveBest(r, disabledLines)
    return rawStop && passesLegendFilter(rawStop.coords) && activeBest && activeBest.total < timeBudget
  }).length

  // Pins within any walking circle
  const pinsInRange = useMemo(() => {
    if (!stopResults || savedPins.length === 0) return []
    const circles = []
    for (const { coords, radiusKm } of reachableStops) {
      try { circles.push(turf.circle(coords, radiusKm, { steps: 32, units: 'kilometers' })) } catch {}
    }
    if (circles.length === 0) return []
    return savedPins.filter(pin => {
      // Apply active metadata filters
      const passesFilter = pinPassesFilters(pin, pinFilters)
      if (!passesFilter) return false
      const pt = turf.point(pin.coords)
      return circles.some(c => turf.booleanPointInPolygon(pt, c))
    })
  }, [stopResults, reachableStops, savedPins, pinFilters])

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
    for (const { coords, radiusKm } of reachableStops) {
      try { circles.push(turf.circle(coords, radiusKm, { steps: 32, units: 'kilometers' })) } catch {}
    }
    if (circles.length === 0) return []
    return overpassQuerySets.map(qs => ({
      name: qs.name,
      count: qs.pins.filter(pin => {
        const pt = turf.point(pin.coords)
        return circles.some(c => turf.booleanPointInPolygon(pt, c))
      }).length
    }))
  }, [stopResults, reachableStops, overpassQuerySets])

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
  }, [rawData, savedPins, transWalkMin, pinFilters, stopPasses])



  // Heatmap stats: mode-aware max count + per-color breakdown
  const heatmapStats = useMemo(() => {
    if (!heatmapOn || savedPins.length === 0) return { maxCount: 0, byColor: {}, label: 'max pins / cell' }

    // ── TRANSMISSION mode: variable walk-radius counts from stopPinCountsTransmission ──
    if (mapMode === MAP_MODES.TRANSMISSION && stopPinCountsTransmission) {
      let maxCount = 0
      for (const count of Object.values(stopPinCountsTransmission)) {
        if (count > maxCount) maxCount = count
      }
      const maxByColor = {}
      const gridPins2 = savedPins.filter(p => pinPassesFilters(p, pinFilters))
      for (const { osmId, coords, radiusKm } of reachableStops) {
        const total = stopPinCountsTransmission[osmId] || 0
        if (total === 0) continue
        let circle
        try { circle = turf.circle(coords, radiusKm, { steps: 24, units: 'kilometers' }) } catch { continue }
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
    if (mapMode === MAP_MODES.TRANSPORTATION && stopPinCounts) {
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
    const { lngMin: LNG_MIN, latMin: LAT_MIN, refLat } = VIENNA_BOUNDS
    const cellKm = heatmapCellM / 1000
    const dLat = cellKm / 111.32
    const dLng = cellKm / (111.32 * Math.cos(refLat * Math.PI / 180))
    const offLng = heatmapTX * dLng
    const offLat = heatmapTY * dLat
    let maxCount = 0
    const cellColorCounts = new Map()
    for (const pin of mapHeatmapPins) {
      const [pLng, pLat] = pin.coords
      const col = Math.floor((pLng - LNG_MIN - offLng) / dLng)
      const row = Math.floor((pLat - LAT_MIN - offLat) / dLat)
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
  }, [heatmapOn, mapMode, savedPins, pinFilters, heatmapCellM, heatmapTX, heatmapTY, stopPinCounts, stopPinCountsTransmission, reachableStops, rawData, transWalkMin, stopPasses, mapHeatmapPins])

  const pinsNearStationsByColor = useMemo(() => {
    const counts = {}
    for (const pin of pinsNearStations) {
      counts[pin.colorId] = (counts[pin.colorId] || 0) + 1
    }
    return counts
  }, [pinsNearStations])

  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: per-stop heatmap colouring
  // ════════════════════════════════════════════════════════════════════════════
  // Transportation heatmap: color station circles and stop nodes by pin count
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const radiusKm = (transWalkMin / 60) * WALK_SPEED_KMH

    const isTransportHeatmap = heatmapOn && mapMode === MAP_MODES.TRANSPORTATION && stopPinCounts
    const isTransmissionHeatmap = heatmapOn && mapMode === MAP_MODES.TRANSMISSION && stopPinCountsTransmission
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
    if (isTransmissionHeatmap) {
      const circleFeatures = []
      for (const { osmId, coords, radiusKm: reachKm } of reachableStops) {
        const count = activeCounts[osmId] || 0
        const color = count === 0 ? EMPTY_CIRCLE_COLOR : heatmapColor(count / maxPins)
        try {
          const circle = turf.circle(coords, reachKm, { steps: 32, units: 'kilometers' })
          circle.properties = { pinCount: count, heatColor: color }
          circleFeatures.push(circle)
        } catch {}
      }
      // Later features draw on top: ascending order layers the highest pin counts highest
      circleFeatures.sort((a, b) => a.properties.pinCount - b.properties.pinCount)
      map.current?.getSource('walking-circles')?.setData({ type:'FeatureCollection', features: circleFeatures })
      try {
        map.current.setPaintProperty('walking-circles-fill', 'fill-color', ['get','heatColor'])
        map.current.setPaintProperty('walking-circles-fill', 'fill-opacity', TRANSMISSION_HEATMAP_OPACITY)
        map.current.setPaintProperty('walking-circles-border', 'line-color', ['get','heatColor'])
        map.current.setPaintProperty('walking-circles-border', 'line-opacity', Math.min(1, TRANSMISSION_HEATMAP_OPACITY * 2.5))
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
  }, [heatmapOn, mapMode, stopPinCounts, stopPinCountsTransmission, reachableStops,
      rawData, transWalkMin, heatmapOpacity, mapReady, heatmapColor, stopPasses])

  // ════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════════════════════════
  const pct = ((timeBudget - 5) / 55 * 100).toFixed(1)

  return (
    <div className="app">
      <Navbar
        poiGeoSearchRef={poiGeoSearchRef}
        onPoiSelect={handlePoiSelect}
        onPoiClear={handlePoiClear}
        pendingPoi={pendingPoi}
        onSavePin={handleSavePin}
        onHelp={() => setLightbox({ mode: 'help' })}
        onExport={() => setLightbox({ mode: 'export' })}
        onImport={() => setLightbox({ mode: 'import', text: '' })}
        onOverpass={() => {
          if (overpassSearching) {
            setOverpassNotif(n => n ? n : { type: 'pending', msg: 'Requesting OSM data…' })
          } else {
            setLightboxSentiment(overpassLastRef.current.error && overpassLastRef.current.sentiment ? overpassLastRef.current.sentiment : sentiment)
            setOverpassLegendOpen(false)
            setLightbox({ mode: 'overpass', query: overpassLastRef.current.query, error: overpassLastRef.current.error })
          }
        }}
        onScreenshot={handleScreenshot}
        overpassSearching={overpassSearching}
      />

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
              <option value={MAP_MODES.MAP}>{MAP_MODES.MAP}</option>
              <option value={MAP_MODES.TRANSPORTATION}>{MAP_MODES.TRANSPORTATION}</option>
              <option value={MAP_MODES.TRANSMISSION}>{MAP_MODES.TRANSMISSION}</option>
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
              >Hide Pins</button>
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

            {mapMode !== MAP_MODES.MAP && (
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
            {mapMode === MAP_MODES.MAP && <>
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

          {mapMode === MAP_MODES.TRANSPORTATION && (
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
                // Station circles are visible only while this slider is being dragged
                onPointerDown={() => {
                  if (map.current) {
                    try { map.current.setLayoutProperty('station-circles-fill','visibility','visible') } catch {}
                    try { map.current.setLayoutProperty('station-circles-border','visibility','visible') } catch {}
                  }
                }}
                onPointerUp={() => {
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
        {mapMode === MAP_MODES.TRANSMISSION && (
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
            <SavedPinList
              savedPins={savedPins}
              pinFilters={pinFilters}
              setPinFilters={setPinFilters}
              pinFilterOpen={pinFilterOpen}
              setPinFilterOpen={setPinFilterOpen}
              pinPassesFilters={pinPassesFilters}
              pinListRef={pinListRef}
              highlightPinId={highlightPinId}
              expandedPinId={expandedPinId}
              setExpandedPinId={setExpandedPinId}
              savedOsmTooltipId={savedOsmTooltipId}
              setSavedOsmTooltipId={setSavedOsmTooltipId}
              savedPinsOpen={savedPinsOpen}
              setSavedPinsOpen={setSavedPinsOpen}
              onFlyTo={pin => { map.current?.flyTo({ center: pin.coords, zoom: 15, duration: 500 }); setHighlightPinId(pin.id) }}
              onRename={handleRenamePin}
              onLink={handleLinkPin}
              onColor={handleColorPin}
              onDelete={handleDeletePin}
              onClearAll={handleClearAllPins}
            />
          )}

          {overpassQuerySets.length > 0 && (
            <OverpassPanel
              overpassQuerySets={overpassQuerySets}
              activeQueryIdx={activeQueryIdx}
              setActiveQueryIdx={setActiveQueryIdx}
              overpassTooltipId={overpassTooltipId}
              setOverpassTooltipId={setOverpassTooltipId}
              overpassColorPickId={overpassColorPickId}
              setOverpassColorPickId={setOverpassColorPickId}
              saveAllColor={saveAllColor}
              setSaveAllColor={setSaveAllColor}
              showSaveAllPicker={showSaveAllPicker}
              setShowSaveAllPicker={setShowSaveAllPicker}
              highlightPinId={highlightPinId}
              onFlyTo={coords => map.current?.flyTo({ center: coords, zoom: 16, duration: 500 })}
              onSave={(pin, colorId) => handleOverpassSave(pin, colorId)}
              onSaveAll={(pins, colorId) => {
                pins.forEach(pin => handleOverpassSave(pin, colorId, { expand: false }))
                setOverpassQuerySets(prev => {
                  const next = prev.filter((_, i) => i !== activeQueryIdx)
                  setActiveQueryIdx(idx => Math.min(idx, Math.max(0, next.length - 1)))
                  return next
                })
              }}
              onDelete={id => handleOverpassDelete(id)}
              onClearAll={pins => {
                pins.forEach(pin => handleOverpassDelete(pin.id))
                setOverpassQuerySets(prev => {
                  const next = prev.filter((_, i) => i !== activeQueryIdx)
                  setActiveQueryIdx(idx => Math.min(idx, Math.max(0, next.length - 1)))
                  return next
                })
              }}
            />
          )}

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

      {mapReady && clickedStop && !hiddenStopIds.has(clickedStop.osmId) && (
        <StopPopup
          map={map}
          clickedStop={clickedStop}
          mapMode={mapMode}
          stopResults={stopResults}
          rawData={rawData}
          timeBudget={timeBudget}
          transWalkMin={transWalkMin}
          disabledLines={disabledLines}
          savedPins={savedPins}
          pinFilters={pinFilters}
          pinPassesFilters={pinPassesFilters}
          onSelectStop={setClickedStop}
          onClose={() => setClickedStop(null)}
        />
      )}

      {/* Mobile screens only ever get the welcome screen with its notice */}
      <LightboxRouter
        lightbox={isMobile ? MOBILE_LIGHTBOX : lightbox}
        setLightbox={setLightbox}
        dest={dest}
        timeBudget={timeBudget}
        onWelcomeStart={handleWelcomeStart}
        onImport={handleImport}
        savedPins={savedPins}
        sentiment={sentiment}
        pinFilters={pinFilters}
        pinPassesFilters={pinPassesFilters}
        exportMetaKeys={exportMetaKeys}
        setExportMetaKeys={setExportMetaKeys}
        exportMetaCalloutOpen={exportMetaCalloutOpen}
        setExportMetaCalloutOpen={setExportMetaCalloutOpen}
        lightboxSentiment={lightboxSentiment}
        setLightboxSentiment={setLightboxSentiment}
        overpassLegendOpen={overpassLegendOpen}
        setOverpassLegendOpen={setOverpassLegendOpen}
        onOverpassSearch={handleOverpassSearch}
      />

      <Toast notif={overpassNotif} onClose={() => setOverpassNotif(null)} />
    </div>
  )
}