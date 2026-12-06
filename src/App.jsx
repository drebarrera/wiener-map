import { useState, useEffect, useEffectEvent, useRef, useCallback, useMemo } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

// ── Component imports ─────────────────────────────────────────────────────────
import SidePanel from './components/layout/SidePanel.jsx'
import ToastStack from './components/layout/ToastStack.jsx'
import MapView from './components/map/MapView.jsx'
import MapPopups from './components/map/MapPopups.jsx'
import ModeSection from './components/sidebar/ModeSection.jsx'
import HeatmapSettings from './components/sidebar/HeatmapSettings.jsx'
import TransportationSettings from './components/sidebar/TransportationSettings.jsx'
import TransmissionSettings from './components/sidebar/TransmissionSettings.jsx'
import DistrictsSection from './components/sidebar/DistrictsSection.jsx'
import LinesSection from './components/sidebar/LinesSection.jsx'
import Navbar from './components/layout/Navbar.jsx'
import LightboxRouter from './components/modals/LightboxRouter.jsx'
import OverpassPanel from './components/sidebar/OverpassPanel.jsx'
import SavedPinList from './components/sidebar/SavedPinList.jsx'
import { CountStat } from './components/shared/Breakdown.jsx'
import { useMetrics, useMetricPins } from './metrics/runtime/useMetrics.js'
import { stringifyCompact } from './utils/data/stringifyCompact.js'
import { buildSummary, metadataKeysFor } from './metrics/export/summary.js'
import { buildPlaces, savedPlace, listKeys } from './metrics/analysis/places.js'
import { buildStops } from './metrics/analysis/reach.js'
import { isVisible } from './metrics/analysis/visibility.js'
import { createDistrictLookup } from './metrics/analysis/geo.js'
import { createGrid } from './metrics/analysis/grid.js'
import { computeStopRoutes } from './metrics/transit/routes.js'
import { computeHubs } from './metrics/transit/hubs.js'
import { extendThroughHubs, combineOrigins } from './metrics/transit/transmission.js'
import { heatmapColor, heatNorm } from './utils/charts/heatmapColor.js'
import { circleAt, districtPolyString } from './utils/geo/geometry.js'
import { EMPTY_RESULT } from './metrics/runtime/engine.js'
import { breakdownRows } from './metrics/analysis/breakdown.js'
import { valueColors } from './metrics/analysis/chartData.js'
import { leadingValues } from './metrics/analysis/leading.js'
import { chartForRequest } from './metrics/analysis/lineChart.js'
import { getStopLines } from './utils/geo/stopLines.js'
import { parseQueryBlocks, stripMeta, buildAreaQuery, fetchOverpass } from './services/overpass.js'
import { useHeatmapSettings } from './hooks/useHeatmapSettings.js'
import { useHubSettings } from './hooks/useHubSettings.js'
import { useNotices } from './hooks/useNotices.js'
import { parseSession } from './utils/data/parseSession.js'
import { makePinEl, pinSvg } from './utils/dom/pinElement.js'
import { MAPBOX_TOKEN } from './config/mapbox.js'
import { nextPaint } from './utils/dom/nextPaint.js'
import { loadJson } from './utils/data/loadJson.js'
import { useIsMobile } from './hooks/useIsMobile.js'
import { useHubLayer } from './hooks/useHubLayer.js'
import { mergeLineDirections } from './utils/geo/lineGeometry.js'
import { DEFAULT_DEST, PIN_COLORS, DEFAULT_SENTIMENT, QUERY_RESULT_COLOR, TRANSMISSION_HEATMAP_OPACITY, EMPTY_CIRCLE_COLOR, MAP_MODES, HUB_DEFAULT_MIN, WALK_COLOR, getLineColor } from './config/constants.js'

// ── Environment ───────────────────────────────────────────────────────────────
const OVERPASS_CH_KEY = import.meta.env.VITE_OVERPASS_CH_TOKEN

const MOBILE_LIGHTBOX = { mode: 'welcome', mobile: true }

const SLOW_MS = 300           // updates slower than this are announced
const IMPORT_BATCH = 250      // pins built between pauses that let the page repaint

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  // ════════════════════════════════════════════════════════════════════════════
  // STATE
  //
  // All shared state lives here and is passed down as props. Grouped by feature.
  //   useState  - drives rendering
  //   useRef    - map objects, DOM nodes, and values that Mapbox callbacks must
  //               read synchronously; changing a ref does not re-render
  // Counts and heatmap figures are not state of their own: they come from the
  // metrics engine (see METRICS below).
  // ════════════════════════════════════════════════════════════════════════════

  // ── Map instance ──────────────────────────────────────────────────────────
  const mapContainer = useRef(null)
  const map = useRef(null)
  const [mapReady, setMapReady] = useState(false)   // true once sources + layers exist; gate map effects on it

  // ── Transit data ──────────────────────────────────────────────────────────
  const [rawData, setRawData] = useState(null)           // { stopData, lineData } fetched from /public
  const [stopLines, setStopLines] = useState(null)             // { stopId: [line refs] }

  // ── View mode and map visibility ──────────────────────────────────────────
  const isMobile = useIsMobile()
  const [mapMode, setMapMode] = useState(MAP_MODES.MAP)
  const [legendFilter, setLegendFilter] = useState({ pos: true, neg: true, neu: true })  // district sentiments whose pins are shown
  const [pinsVisible, setPinsVisible] = useState(true)

  // ── Transit lines and stop selection ──────────────────────────────────────
  const [disabledLines, setDisabledLines] = useState(new Set())  // line refs that are toggled OFF
  const [clickedStop, setClickedStop] = useState(null)           // { osmId, stopName, lngLat }; drives StopPopup

  // ── Transportation mode ───────────────────────────────────────────────────
  const [transportOpen, setTransportOpen] = useState(true)       // settings section collapsed/expanded
  const [transWalkMin, setTransWalkMin] = useState(5)            // walk-radius minutes
  const [showLines, setShowLines] = useState(true)

  // ── Transmission mode ─────────────────────────────────────────────────────
  const [dest, setDest] = useState(DEFAULT_DEST)                 // origin of the reach analysis
  const destMarkerRef = useRef(null)                             // draggable map marker for `dest`
  const [timeBudget, setTimeBudget] = useState(30)               // minutes: transit + walk
  const [transmissionOpen, setTransmissionOpen] = useState(true)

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
  // Open the Saved Pins list and scroll to a pin (see the effect below)
  const scrollToPin = useCallback(id => { setSavedPinsOpen(true); setScrollToPinId(id) }, [])
  const [savedOsmTooltipId, setSavedOsmTooltipId] = useState(null)

  // ── Pin metadata filters ──────────────────────────────────────────────────
  // "Filter by". With the legend, applies to saved pins' list, markers, counts and export.
  const [pinFilters, setPinFilters] = useState([])               // [{ combinator, key, value }]
  const [pinFilterOpen, setPinFilterOpen] = useState(false)

  // ── Address search (navbar "drop a pin") ──────────────────────────────────
  const [pendingPoi, setPendingPoi] = useState(null)             // searched place not yet saved
  const poiMarkerRef = useRef(null)
  const poiGeoSearchRef = useRef(null)                           // exposes the search box's clear()

  // ── Heatmap ───────────────────────────────────────────────────────────────
  const {
    heatmapOn, setHeatmapOn, maxMapOn, setMaxMapOn, heatmapOpen, setHeatmapOpen, heatmapCellM, setHeatmapCellM,
    heatmapOpacity, setHeatmapOpacity, heatmapTX, setHeatmapTX, heatmapTY, setHeatmapTY,
  } = useHeatmapSettings()

  // ── Hubs and origins (Transmission mode only) ─────────────────────────────
  const {
    hubsOn, hubMin, hubsVisible, setHubsVisible, multiOrigin, setMultiOrigin,
    originPinIds, selectedHub, setSelectedHub, toggleHubs, changeHubMin, toggleOriginPin,
  } = useHubSettings()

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

  // ── Notices (the toasts) ──────────────────────────────────────────────────
  const {
    overpassNotif, setOverpassNotif, metricsNotif, setMetricsNotif, saveNotif, setSaveNotif,
    importNotif, setImportNotif, summaryNotif, setSummaryNotif,
  } = useNotices()

  // ── Metrics ───────────────────────────────────────────────────────────────
  const [breakdownKey, setBreakdownKey] = useState(null)         // Breakdown Metric: null = pin color
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const importRef = useRef(null)                                 // the import in progress, if any
  const shownMarkersRef = useRef(new Set())                      // saved pin markers now on the map

  // ── Modals ────────────────────────────────────────────────────────────────
  const [lightbox, setLightbox] = useState({ mode: 'welcome' })   // { mode, ... }; see LightboxRouter; starts on the welcome screen
  const [exportMetaKeys, setExportMetaKeys] = useState([])       // metadata keys to export; empty = all
  const [exportNoMeta, setExportNoMeta] = useState(false)         // Export Session with no metadata at all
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
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-pin-id="${scrollToPinId}"]`)   // a saved pin or a Query Results entry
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

  // ════════════════════════════════════════════════════════════════════════════
  // METRICS
  //
  // Every count, the saved pin markers and the pin list come from one calculation
  // (metrics/runtime/engine.js), run in the background. Add new figures there, not here.
  // ════════════════════════════════════════════════════════════════════════════
  // Stop nodes to hide: every line serving them is toggled off
  const hiddenStopIds = useMemo(() => new Set(
    Object.entries(stopLines || {})
      .filter(([, refs]) => refs.length > 0 && refs.every(ref => disabledLines.has(ref)))
      .map(([id]) => id)
  ), [stopLines, disabledLines])

  const metricPins = useMetricPins(savedPins)
  const places = useMemo(() => buildPlaces(metricPins, overpassQuerySets), [metricPins, overpassQuerySets])
  const savedPlaces = useMemo(() => places.filter(p => p.source === 'saved'), [places])
  const stops = useMemo(() => buildStops(rawData?.stopData, stopLines), [rawData, stopLines])

  const settings = useMemo(() => ({
    sentiment, legend: legendFilter, filters: pinFilters, disabledLines,
    walkMin: transWalkMin, timeBudget, cellM: heatmapCellM, tx: heatmapTX, ty: heatmapTY,
  }), [sentiment, legendFilter, pinFilters, disabledLines, transWalkMin, timeBudget, heatmapCellM, heatmapTX, heatmapTY])

  // Origins of the transmission: the origin pin, or the flagged saved pins in Multiple Origins mode
  const originPins = useMemo(() => savedPins.filter(p => originPinIds.has(p.id)), [savedPins, originPinIds])
  const originCoords = useMemo(
    () => multiOrigin ? originPins.map(p => p.coords) : [dest.coords],
    [multiOrigin, originPins, dest])

  // Hubs exist only while shown: off, or outside Transmission mode, there are none
  const hubsShown = hubsOn && mapMode === MAP_MODES.TRANSMISSION
  const hubs = useMemo(() => hubsShown
    ? computeHubs({ lineData: rawData?.lineData, stopData: rawData?.stopData, hubMin, disabledLines })
    : [], [hubsShown, rawData, hubMin, disabledLines])
  // With hubs on, transmission continues down other lines from each hub within the time budget
  // Per origin: its routes, continued through hubs when Transit Hubs is on. routeResults is the
  // nearest-origin combination of them, which is what the map and the totals use.
  // Per origin: the per-stop routes, recomputed when the origins change
  const originRoutes = useMemo(
    () => rawData ? originCoords.map(o => computeStopRoutes(rawData.stopData, rawData.lineData, o)) : null,
    [rawData, originCoords])
  const perOrigin = useMemo(() => originRoutes && rawData
    ? originRoutes.map((routes, i) => hubsShown
        ? extendThroughHubs({ stopResults: routes, stopData: rawData.stopData, lineData: rawData.lineData, hubs, disabledLines, origin: originCoords[i], maxMin: timeBudget })
        : routes)
    : null, [originRoutes, rawData, hubsShown, hubs, disabledLines, originCoords, timeBudget])
  const routeResults = useMemo(() => perOrigin ? combineOrigins(perOrigin.length ? perOrigin : [{}]) : null, [perOrigin])
  const originResults = useMemo(
    () => multiOrigin && perOrigin?.length === originPins.length ? originPins.map((pin, i) => ({ id: pin.id, stopResults: perOrigin[i] })) : null,
    [multiOrigin, perOrigin, originPins])

  // District shapes load with the map, so nothing is calculated before mapReady
  const metricInputs = useMemo(
    () => (mapReady ? { places, districts: districtFeatures, stops, stopResults: routeResults, originResults, settings } : null),
    [mapReady, places, districtFeatures, stops, routeResults, originResults, settings]
  )

  // Export Summary builds in the background; the lightbox closes and a notice reports
  // progress, then offers the data. The calculation is read now, so it stays consistent.
  const handleExportSummary = async ({ metrics, keys }) => {
    // Hubs as the Transit Hub Size sets them; the default size when hubs are off
    const hubSizeMin = hubMin > 0 ? hubMin : HUB_DEFAULT_MIN
    const context = {
      snapshot, lineData: rawData?.lineData || {}, stopData: rawData?.stopData || {}, stopLines,
      mapMode, heatmapOn, heatmapOpacity, dest,
      hubs: computeHubs({ lineData: rawData?.lineData, stopData: rawData?.stopData, hubMin: hubSizeMin, disabledLines }),
      hubSizeMin,
      walkingLinks: hubsOn,
      origins: multiOrigin ? originPins.map(p => ({ id: p.id, label: p.name || p.label, coords: p.coords })) : null,
    }
    setLightbox(null)
    setExporting(true)
    setSummaryNotif({ type: 'pending', msg: 'Preparing the summary export…' })
    try {
      await nextPaint()
      const data = await buildSummary({ ...context, metrics, keys, yieldToUi: nextPaint })
      await nextPaint()
      const text = stringifyCompact(data)
      setSummaryNotif({
        type: 'success', msg: 'Summary export is ready',
        action: { label: 'Inspect data', onClick: () => { setSummaryNotif(null); setLightbox({ mode: 'summary', text }) } },
      })
    } catch (error) {
      console.error('Export summary:', error)
      setSummaryNotif({ type: 'error', msg: 'Could not build the summary export.' })
    } finally {
      setExporting(false)
    }
  }

  const finishImport = (notice) => {
    const job = importRef.current
    if (!job) return
    importRef.current = null
    clearTimeout(job.timer)
    setImporting(false)
    setImportNotif(notice || (job.slow ? { type: 'success', msg: 'Import complete - counts are up to date' } : null))
  }

  const snapshot = useMetrics(metricInputs, {
    // An import has its own notices; start-up with no pins needs none
    onSlow: latest => {
      if (!importRef.current && latest.places.length) setMetricsNotif({ type: 'pending', msg: 'Updating counts…' })
    },
    onSettled: () => setMetricsNotif(n => n && { type: 'success', msg: 'Counts are up to date' }),
    onError: error => {
      console.error('Metrics:', error)
      const msg = 'Could not update the counts. The previous figures are still shown.'
      setMetricsNotif({ type: 'error', msg })
      finishImport({ type: 'error', msg })
    },
  })
  const result = snapshot?.result || EMPTY_RESULT
  const resultPlaces = useMemo(() => snapshot?.inputs.places || [], [snapshot])
  // The color of each value of the Breakdown Metric: the same colors the charts use.
  // Only what is shown changes; a pin's own color setting is never touched.
  const metricColors = useMemo(
    () => breakdownKey === null ? null : valueColors(places, breakdownKey), [places, breakdownKey])
  const metricColorOfPin = useMemo(() => {
    if (!metricColors) return null
    return new Map(savedPlaces.map(p => [p.id,
      metricColors.get(Object.hasOwn(p.fields, breakdownKey) ? p.fields[breakdownKey] : 'No Value')]))
  }, [metricColors, savedPlaces, breakdownKey])
  const rowsFor = indices => () => breakdownRows(resultPlaces, indices, breakdownKey, metricColors)

  // Paint each saved pin: its own color, or the Breakdown Metric's color for its value
  // (the same colors as the charts). Skips markers that are already painted that way.
  useEffect(() => {
    for (const pin of savedPins) {
      const own = PIN_COLORS.find(x => x.id === pin.colorId) || PIN_COLORS[0]
      const shown = metricColorOfPin?.get(pin.id)
      const fill = shown || own.fill, stroke = shown ? '#334155' : own.stroke
      const el = pin.marker.getElement()
      if (el.dataset.paint === `${fill}|${stroke}`) continue
      el.dataset.paint = `${fill}|${stroke}`
      el.innerHTML = pinSvg(fill, stroke)
    }
  }, [savedPins, metricColorOfPin])

  // Saved pins that passed the Legend and "Filter by" in the latest calculation.
  // A new pin therefore appears only once the counts include it. Matching on the
  // coords array as well as the id keeps a re-imported pin waiting too.
  const listedPins = useMemo(() => {
    const visible = new Map(result.visibleSaved.map(i => [resultPlaces[i].id, resultPlaces[i].coords]))
    return savedPins.filter(p => visible.get(p.id) === p.coords)
  }, [savedPins, result, resultPlaces])

  const breakdownKeys = useMemo(() => {
    const keys = listKeys(places)
    return breakdownKey !== null && !keys.includes(breakdownKey) ? [...keys, breakdownKey] : keys
  }, [places, breakdownKey])

  // The same visibility rule for single pins, for use at the moment of saving or exporting
  const districtOf = useMemo(() => createDistrictLookup(districtFeatures), [districtFeatures])
  const isPinVisible = useCallback(
    pin => isVisible(savedPlace(pin), districtOf(pin.coords), settings),
    [districtOf, settings]
  )


  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: saved pin markers and MAP-mode heatmap grid
  // ════════════════════════════════════════════════════════════════════════════
  // The only place saved pin markers are added to or removed from the map
  useEffect(() => {
    if (!mapReady) return
    const wanted = new Set(pinsVisible ? listedPins.map(p => p.marker) : [])
    for (const marker of shownMarkersRef.current) if (!wanted.has(marker)) marker.remove()
    for (const marker of wanted) if (!shownMarkersRef.current.has(marker)) marker.addTo(map.current)
    shownMarkersRef.current = wanted
  }, [mapReady, listedPins, pinsVisible])

  // An import is finished once the counts include its pins
  const finishImportWhenCounted = useEffectEvent(() => {
    const ids = importRef.current?.ids
    if (!ids) return
    const counted = new Map(resultPlaces.map(p => [p.id, p.coords]))
    if (savedPins.every(p => !ids.has(p.id) || counted.get(p.id) === p.coords)) finishImport()
  })
  useEffect(() => { finishImportWhenCounted() }, [snapshot, importing, savedPins])

  // Heatmap grid. The pinsVisible toggle hides markers only; it does not change the grid.
  useEffect(() => {
    if (!mapReady || !map.current?.getSource('heatmap-grid')) return
    const show = heatmapOn && mapMode === MAP_MODES.MAP && snapshot !== null
    map.current.setLayoutProperty('heatmap-grid-fill', 'visibility', show ? 'visible' : 'none')
    const features = []
    if (show) {
      const grid = createGrid(snapshot.inputs.settings)
      const { cells, max } = snapshot.result.grid
      for (const [col, row, count] of cells) {
        features.push({
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [grid.ring(col, row)] },
          properties: { count, maxCount: max },
        })
      }
    }
    map.current.getSource('heatmap-grid').setData({ type:'FeatureCollection', features })
  }, [mapReady, heatmapOn, mapMode, snapshot])

  useEffect(() => {
    if (!mapReady || !map.current?.getLayer?.('heatmap-grid-fill')) return
    map.current.setPaintProperty('heatmap-grid-fill', 'fill-opacity', heatmapOpacity)
  }, [mapReady, heatmapOpacity])

  useHubLayer({ map, mapReady, hubs, visible: hubsShown && hubsVisible, onSelect: setSelectedHub })

  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: startup, data loading and map initialisation
  // ════════════════════════════════════════════════════════════════════════════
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
      // Per-stop walking circles for Transportation mode
      map.current.addSource('stop-circles', { type:'geojson', data:{ type:'FeatureCollection', features:[] } })
      map.current.addLayer({ id:'stop-circles-fill', type:'fill', source:'stop-circles',
        layout:{ visibility:'none' },
        paint:{ 'fill-color':'#6366f1', 'fill-opacity':0.06 } })
      map.current.addLayer({ id:'stop-circles-border', type:'line', source:'stop-circles',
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
      const dedupedLines = { type:'FeatureCollection', features: mergeLineDirections(lines.features)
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
      destEl.innerHTML = pinSvg('#6366f1', '#c7d2fe')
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
  // Walking circles and stop nodes. The reach and the pin counts behind them come
  // from the same calculation as the sidebar figures.
  const isStopHeat = heatmapOn && savedPins.length > 0
  const transportHeat = isStopHeat && mapMode === MAP_MODES.TRANSPORTATION
  const transmissionHeat = isStopHeat && mapMode === MAP_MODES.TRANSMISSION
  // Max-Map: the stops colored by the Breakdown Metric value with the most pins in range
  const isStopMax = maxMapOn && savedPins.length > 0 && mapMode !== MAP_MODES.MAP
  const transportMax = isStopMax && mapMode === MAP_MODES.TRANSPORTATION
  const transmissionMax = isStopMax && mapMode === MAP_MODES.TRANSMISSION
  const stopLeaders = useMemo(
    () => isStopMax && rawData?.stopData
      ? leadingValues(result, mapMode === MAP_MODES.TRANSMISSION ? 'transmission' : 'transportation', resultPlaces, rawData.stopData, breakdownKey, metricColors)
      : {},
    [isStopMax, result, mapMode, resultPlaces, rawData, breakdownKey, metricColors])

  // Transportation: one circle per stop, shown while the walk slider is dragged
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const { stopRadius, stopCounts, maxPerStop } = result.transportation
    const features = Object.entries(stopRadius).map(([id, radiusM]) => circleAt(rawData.stopData[id].coords, radiusM, {
      color: transportMax ? (stopLeaders[id]?.color ?? EMPTY_CIRCLE_COLOR) : transportHeat ? heatmapColor(heatNorm(stopCounts[id], maxPerStop)) : WALK_COLOR,
    }))
    map.current.getSource('stop-circles')?.setData({ type:'FeatureCollection', features })
  }, [mapReady, rawData, result, transportHeat, transportMax, stopLeaders])

  useEffect(() => {
    if (!mapReady) return
    try {
      map.current.setPaintProperty('stop-circles-fill', 'fill-color', ['get', 'color'])
      map.current.setPaintProperty('stop-circles-border', 'line-color', ['get', 'color'])
      map.current.setPaintProperty('stop-circles-fill', 'fill-opacity', transportHeat || transportMax ? heatmapOpacity : 0.06)
      map.current.setPaintProperty('stop-circles-border', 'line-opacity', transportHeat || transportMax ? Math.min(1, heatmapOpacity * 2.5) : 0.3)
    } catch { /* layers not added yet */ }
  }, [mapReady, transportHeat, transportMax, heatmapOpacity])

  // Transmission: one circle per reachable stop, sized by the walking time left
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const { stopRadius, stopCounts, maxPerStop } = result.transmission
    const features = Object.entries(stopRadius).map(([id, radiusM]) => {
      const count = stopCounts[id]
      const heat = count === 0 ? EMPTY_CIRCLE_COLOR : heatmapColor(heatNorm(count, maxPerStop))
      const color = transmissionMax ? (stopLeaders[id]?.color ?? EMPTY_CIRCLE_COLOR) : transmissionHeat ? heat : WALK_COLOR
      return circleAt(rawData.stopData[id].coords, radiusM, { count, color })
    })
    // Later features draw on top: ascending order layers the highest pin counts highest
    if (transmissionHeat || transmissionMax) features.sort((a, b) => a.properties.count - b.properties.count)
    map.current.getSource('walking-circles')?.setData({ type:'FeatureCollection', features })
  }, [mapReady, rawData, result, transmissionHeat, transmissionMax, stopLeaders])

  useEffect(() => {
    if (!mapReady) return
    const colored = transmissionHeat || transmissionMax
    const opacity = colored ? TRANSMISSION_HEATMAP_OPACITY : 0.06
    try {
      map.current.setPaintProperty('walking-circles-fill', 'fill-color', ['get', 'color'])
      map.current.setPaintProperty('walking-circles-border', 'line-color', ['get', 'color'])
      map.current.setPaintProperty('walking-circles-fill', 'fill-opacity', opacity)
      map.current.setPaintProperty('walking-circles-border', 'line-opacity', colored ? Math.min(1, opacity * 2.5) : 0.3)
    } catch { /* layers not added yet */ }
  }, [mapReady, transmissionHeat, transmissionMax])

  // Show/hide transit lines and walking circles based on mapMode
  useEffect(() => {
    if (!mapReady || !map.current) return
    const showTransit = mapMode !== MAP_MODES.MAP
    const showCircles = mapMode === MAP_MODES.TRANSMISSION
    const setVis = (id, show) => { try { map.current.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none') } catch { /* layer not on the map yet */ } }
    setVis('transit-lines-layer', showTransit)
    setVis('transit-stops-layer', showTransit)
    setVis('walking-circles-fill', showCircles)
    setVis('walking-circles-border', showCircles)
    // Stop circles only shown on slider drag in TRANSPORTATION mode; hide on mode change
    if (!showTransit || mapMode !== MAP_MODES.TRANSPORTATION) {
      setVis('stop-circles-fill', false)
      setVis('stop-circles-border', false)
    }
    // Hide origin pin in plain map mode
    if (destMarkerRef.current) {
      destMarkerRef.current.getElement().style.display = mapMode === MAP_MODES.TRANSMISSION && !multiOrigin ? '' : 'none'
    }
  }, [mapMode, mapReady, multiOrigin])

  // Dim disabled transit lines on the map
  useEffect(() => {
    if (!mapReady) return
    const lineOpacityExpr = disabledLines.size === 0
      ? 0.85
      : ['case',
          ...Array.from(disabledLines).flatMap(ref => [['==', ['get', 'ref'], ref], 0.34]),
          0.85
        ]
    try { map.current?.setPaintProperty('transit-lines-layer', 'line-opacity', lineOpacityExpr) } catch { /* layer not on the map yet */ }
  }, [mapReady, disabledLines])

  // Hide stop nodes whose lines are all toggled off. A filtered stop is not clickable.
  useEffect(() => {
    if (!mapReady || !map.current) return
    const filter = hiddenStopIds.size
      ? ['!', ['in', ['get', '@id'], ['literal', [...hiddenStopIds]]]]
      : null
    map.current.setFilter('transit-stops-layer', filter)
  }, [mapReady, hiddenStopIds])

  // Highlight the clicked stop's walk circle (either transit mode)
  useEffect(() => {
    if (!mapReady) return
    const setCircle = (source, feature) => map.current.getSource(source)?.setData(
      { type:'FeatureCollection', features: feature ? [feature] : [] })
    const stop = clickedStop && rawData?.stopData?.[clickedStop.osmId]
    const circleFor = mode => {
      const radiusM = stop && mapMode === mode &&
        result[mode === MAP_MODES.TRANSPORTATION ? 'transportation' : 'transmission'].stopRadius[clickedStop.osmId]
      return radiusM ? circleAt(stop.coords, radiusM, {}) : null
    }
    const transport = circleFor(MAP_MODES.TRANSPORTATION)
    setCircle('clicked-stop-circle', transport)
    setCircle('selected-walking-circle', circleFor(MAP_MODES.TRANSMISSION))
    if (!transport) return
    // With the heatmap on, the circle takes the stop's heatmap color
    let color = WALK_COLOR, border = WALK_COLOR
    if (transportMax) {
      color = stopLeaders[clickedStop.osmId]?.color ?? EMPTY_CIRCLE_COLOR
      border = stopLeaders[clickedStop.osmId] ? color : '#94a3b8'
    } else if (transportHeat) {
      const { stopCounts, maxPerStop } = result.transportation
      const norm = heatNorm(stopCounts[clickedStop.osmId], maxPerStop)
      color = heatmapColor(norm)
      border = norm === 0 ? '#94a3b8' : color   // keep empty circles visible
    }
    map.current.setPaintProperty('clicked-stop-circle-fill', 'fill-color', color)
    map.current.setPaintProperty('clicked-stop-circle-border', 'line-color', border)
  }, [mapReady, clickedStop, mapMode, rawData, result, transportHeat, transportMax, stopLeaders])

  // ════════════════════════════════════════════════════════════════════════════
  // HANDLERS: address search and saved pins
  // ════════════════════════════════════════════════════════════════════════════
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

  // A saved pin's marker. It is not added to the map here: the marker effect does
  // that once the pin has been counted.
  const createPinMarker = (colorId, id, coords) => {
    const c = PIN_COLORS.find(x => x.id === colorId) || PIN_COLORS[0]
    const el = makePinEl(c.fill, c.stroke, 'saved-pin')
    el.addEventListener('click', () => scrollToPin(id))
    return new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(coords)
  }

  // Say so when newly saved pins are hidden by the current filters
  const noticeFilteredOut = (saved) => {
    const hidden = saved.filter(pin => !isPinVisible(pin)).length
    if (!hidden) { setSaveNotif(null); return }
    setSaveNotif({ type: 'pending', msg: saved.length === 1
      ? 'Pin saved. It is filtered out by your Legend or Filter by settings.'
      : `Saved ${saved.length} pins. ${hidden} filtered out by your Legend or Filter by settings.` })
  }

  const handleSavePin = () => {
    if (!pendingPoi || !map.current) return
    const { coords, label } = pendingPoi
    const id = Date.now()
    const pin = { id, coords, label, name: label.split(',')[0], colorId:'yellow', link:'',
      marker: createPinMarker('yellow', id, coords) }
    setSavedPins(prev => [...prev, pin])
    setExpandedPinId(id)
    poiMarkerRef.current?.remove()
    poiMarkerRef.current = null
    setPendingPoi(null)
    if (poiGeoSearchRef.current) poiGeoSearchRef.current._clear()
    noticeFilteredOut([pin])
  }

  const handleRenamePin = useCallback((id, name) => {
    setSavedPins(prev => prev.map(p => p.id === id ? { ...p, name } : p))
  }, [])

  const handleColorPin = useCallback((id, colorId) => {
    setSavedPins(prev => prev.map(p => {
      if (p.id !== id) return p
      return { ...p, colorId }   // the marker effect repaints the pin
    }))
  }, [])

  // Their markers are removed by the marker effect
  const handleDeletePin = useCallback((id) => {
    setSavedPins(prev => prev.filter(p => p.id !== id))
    setExpandedPinId(prev => prev === id ? null : prev)
  }, [])

  // Clear All: the pins listed in the panel, not the filtered-out ones. It also clears the
  // Filter by rows. The Breakdown Metric stays as it is.
  const handleClearListedPins = useCallback((ids) => {
    const listed = new Set(ids)
    setSavedPins(prev => prev.filter(p => !listed.has(p.id)))
    setExpandedPinId(prev => listed.has(prev) ? null : prev)
    setPinFilters([])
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
   * Build pin objects, each with its marker, from raw JSON pins.
   * Pauses between batches so a large import does not freeze the page.
   * @param {object[]} rawPins     - Pins from an export file.
   * @param {Set} existingIds      - Ids already in use; collisions get a new UUID.
   */
  const buildPins = async (rawPins, existingIds = new Set()) => {
    const seenIds = new Set(existingIds)
    const built = []
    for (let i = 0; i < rawPins.length; i++) {
      if (i > 0 && i % IMPORT_BATCH === 0) await nextPaint()
      const p = rawPins[i]
      let id = p.id
      if (!id || seenIds.has(id)) id = crypto.randomUUID()
      seenIds.add(id)
      const metadata = p.metadata
        ? Object.fromEntries(Object.entries(p.metadata).map(([k, v]) => [k.toLowerCase(), v]))
        : p.metadata
      built.push({ ...p, id, marker: createPinMarker(p.colorId, id, p.coords), metadata })
    }
    return built
  }

  // Apply a parsed session (pins and/or district sentiment). `integration` in the
  // JSON is 'set' (default, replace) or 'update' (merge). Pins and sentiment are
  // set together, and the import ends once the counts include the new pins.
  const applySession = async (data) => {
    if (importRef.current) return
    const job = { ids: null, slow: false }
    job.timer = setTimeout(() => {
      job.slow = true
      setImportNotif({ type: 'pending', msg: 'Importing pins and updating counts…' })
    }, SLOW_MS)
    importRef.current = job
    setImporting(true)
    setImportNotif(null)
    try {
      await nextPaint()   // let the spinner appear first
      const merge = data.integration === 'update'
      let added = null
      if (Array.isArray(data.savedPins)) {
        const current = merge ? savedPinsRef.current : []
        const existingCoords = new Set(current.map(p => p.coords?.join(',')))
        added = await buildPins(
          data.savedPins.filter(p => !existingCoords.has(p.coords.join(','))),
          new Set(current.map(p => p.id)))
        setSavedPins(prev => merge ? [...prev, ...added] : added)
      }
      if (data.sentiment) {
        setSentiment(prev => merge ? { ...prev, ...data.sentiment } : data.sentiment)
      }
      if (added?.length) job.ids = new Set(added.map(p => p.id))
      else finishImport()
    } catch (e) {
      console.error('Import:', e)
      finishImport({ type: 'error', msg: 'The import failed. Your pins were not changed.' })
    }
  }

  // Import modal: stays open if the text is invalid
  const handleImport = (jsonText) => {
    let data
    try {
      data = parseSession(jsonText)
    } catch {
      alert('Invalid JSON - please check the data and try again.')
      return
    }
    setLightbox(null)
    applySession(data)
  }

  // Welcome modal: applies origin and budget, then closes even if the import fails
  const handleWelcomeStart = ({ dest: newDest, budget, importJson }) => {
    if (newDest) setDest(newDest)
    if (budget) setTimeBudget(budget)
    if (importJson) {
      try {
        applySession(parseSession(importJson))
      } catch {
        alert('Invalid JSON in import - pins were not restored.')
      }
    }
    setLightbox(null)
  }
  // ════════════════════════════════════════════════════════════════════════════
  // HANDLERS: Overpass query
  // ════════════════════════════════════════════════════════════════════════════
  const handleOverpassSearch = useCallback(async (query, lbSentiment) => {
    if (!map.current) return
    const b = map.current.getBounds()
    const mapBbox = `${b.getSouth()},${b.getWest()},${b.getNorth()},${b.getEast()}`

    // ── Build targeted queries based on district sentiment priority ─────────────
    // Priority: green districts > red avoidance > {{bbox}} in query > full map bbox
    const usedSentiment = lbSentiment || sentiment
    const greenDistricts = new Set(Object.entries(usedSentiment).filter(([,v]) => v === 1).map(([k]) => k))
    const redDistricts   = new Set(Object.entries(usedSentiment).filter(([,v]) => v === -1).map(([k]) => k))

    // Build a poly: string from simplified district ring coords
    const toPoly = (num) => districtPolyString(
      districtFeaturesRef.current.find(f => String(f.properties.districtNum) === String(num)))

    // Close lightbox immediately; show spinner on button
    setLightbox(null)
    setOverpassSearching(true)
    overpassLastRef.current.query = query
    setOverpassNotif({ type: 'pending', msg: 'Requesting OSM data…' })
    // ── Post-filter helper ───────────────────────────────────────────────────
    const distFeatures = districtFeaturesRef.current
    const districtOf = createDistrictLookup(distFeatures)
    const pinAllowed = (lon, lat) => {
      if (redDistricts.size === 0 || distFeatures.length === 0) return true
      const num = districtOf([lon, lat])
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
          finalQl = polyFilters.length > 0 ? buildAreaQuery(polyFilters, baseQl) : buildAreaQuery([`bbox:${mapBbox}`], baseQl)
        } else if (hasBboxBlock) {
          finalQl = baseQl.replace(/\{\{bbox\}\}/g, mapBbox)
        } else {
          finalQl = baseQl.replace(/^(\s*\[out:json\][^;]*)/i, `$1[bbox:${mapBbox}]`)
        }

        const res = await fetchOverpass(finalQl, OVERPASS_CH_KEY)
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
          pinEl.innerHTML = pinSvg(QUERY_RESULT_COLOR, 'rgba(255,255,255,0.7)')
          const marker = new mapboxgl.Marker({ element: pinEl, anchor: 'bottom' })
            .setLngLat([lon, lat])
          pinEl.addEventListener('click', () => setScrollToPinId(id))   // scroll to its entry in Query Results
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
      setLightboxSentiment(lbSentiment || usedSentiment)
      setLightbox({ mode: 'overpass', query, error: err.message, sentiment: lbSentiment || usedSentiment })
      setOverpassNotif({ type: 'error', msg: err.message })
    }
  }, [sentiment, setOverpassNotif])


  // Save OSM results as pins. Every result passed in is saved; the filters then
  // decide which of them are shown.
  const saveOverpassPins = (opPins, colorId, { expand = false } = {}) => {
    const saved = opPins.map(opPin => {
      const id = Date.now() + Math.random()
      overpassMarkerRefs.current[opPin.id]?.remove()
      delete overpassMarkerRefs.current[opPin.id]
      return { id, coords: opPin.coords, label: opPin.name, name: opPin.name, colorId, link: '',
        marker: createPinMarker(colorId, id, opPin.coords), metadata: opPin.tags,
        osmType: opPin.osmType, osmId: opPin.osmId }
    })
    const savedIds = new Set(opPins.map(p => p.id))
    setSavedPins(prev => [...prev, ...saved])
    // Pin ids are unique across query sets, so no dependency on which set is showing
    setOverpassQuerySets(prev => prev.map(qs => ({ ...qs, pins: qs.pins.filter(p => !savedIds.has(p.id)) })))
    setOverpassColorPickId(null)
    if (expand && saved.length === 1) setExpandedPinId(saved[0].id)
    noticeFilteredOut(saved)
  }

  const handleOverpassDelete = useCallback((id) => {
    overpassMarkerRefs.current[id]?.remove()
    delete overpassMarkerRefs.current[id]
    setOverpassQuerySets(prev => prev.map(qs => ({ ...qs, pins: qs.pins.filter(p => p.id !== id) })))
    setOverpassColorPickId(null)
    setOverpassTooltipId(null)
  }, [])


  // ════════════════════════════════════════════════════════════════════════════
  // EFFECTS: per-stop heatmap colouring of the stop nodes
  // ════════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    if (!mapReady || !map.current.getLayer?.('transit-stops-layer')) return
    const mode = transportHeat ? result.transportation : transmissionHeat ? result.transmission : null
    // Heatmap: by pins in range. Max-Map: by the leading value of the Breakdown Metric.
    const counted = transportMax || transmissionMax
      ? Object.entries(stopLeaders).map(([id, lead]) => [id, lead.color])
      : mode ? Object.entries(mode.stopCounts).filter(([, count]) => count > 0).map(([id, count]) => [id, heatmapColor(count / mode.maxPerStop)]) : []
    const heat = counted.length > 0
    const color = heat
      ? ['match', ['get', '@id'], ...counted.flat(), '#fff']
      : '#fff'
    const paint = {
      'circle-color': color,
      'circle-opacity': heat ? 1 : 0.85,
      'circle-stroke-color': heat ? 'rgba(0,0,0,0.35)' : '#555',
      'circle-stroke-width': 1,
      'circle-stroke-opacity': heat ? 1 : 0.85,
      // 50% larger nodes in heatmap mode
      'circle-radius': ['interpolate',['linear'],['zoom'], 10, heat ? 3 : 2, 14, heat ? 7.5 : 5],
    }
    try {
      for (const [property, value] of Object.entries(paint)) {
        map.current.setPaintProperty('transit-stops-layer', property, value)
      }
    } catch { /* layer not added yet */ }
  }, [mapReady, result, transportHeat, transmissionHeat, transportMax, transmissionMax, stopLeaders])

  // ════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════════════════════════
  const inRange = mapMode === MAP_MODES.TRANSMISSION ? result.transmission : result.transportation

  // The chart a chart lightbox asks for, from the same calculation as the figures
  const chart = lightbox?.mode === 'chart' && snapshot
    ? chartForRequest({ request: lightbox, snapshot, rawData, stopLines, inRange, result, resultPlaces, breakdownKey, disabledLines })
    : null

  // OSM results have no pin color, so their counts split only by a metadata key
  const osmRows = breakdownKey === null ? null : rowsFor
  const osmStat = overpassQuerySets.length > 0 && (
    <CountStat key={`osm-${breakdownKey}`} count={inRange.osm.length} label="OSM results in range"
      rows={osmRows?.(inRange.osm)} />
  )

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
        importing={importing}
        exporting={exporting}
      />

      <div className="app-body">
        <SidePanel>
          <ModeSection
            heatLegend={{ label: mapMode === MAP_MODES.MAP ? 'pins per cell' : 'pins per stop', max: Math.max(1, mapMode === MAP_MODES.MAP ? result.grid.max : inRange.maxPerStop) }}
            breakdownKey={breakdownKey}
            breakdownKeys={breakdownKeys}
            disabledLines={disabledLines}
            heatmapOn={heatmapOn}
            maxMapOn={maxMapOn}
            legendFilter={legendFilter}
            mapMode={mapMode}
            pinsVisible={pinsVisible}
            rawData={rawData}
            result={result}
            rowsFor={rowsFor}
            setBreakdownKey={setBreakdownKey}
            setDisabledLines={setDisabledLines}
            setHeatmapOn={setHeatmapOn}
            setMaxMapOn={setMaxMapOn}
            setLegendFilter={setLegendFilter}
            setMapMode={setMapMode}
            setPinsVisible={setPinsVisible}
          />

          {heatmapOn && (
            <HeatmapSettings
              heatmapCellM={heatmapCellM}
              heatmapOpacity={heatmapOpacity}
              heatmapOpen={heatmapOpen}
              heatmapTX={heatmapTX}
              heatmapTY={heatmapTY}
              inRange={inRange}
              mapMode={mapMode}
              result={result}
              setHeatmapCellM={setHeatmapCellM}
              setHeatmapOpacity={setHeatmapOpacity}
              setHeatmapOpen={setHeatmapOpen}
              setHeatmapTX={setHeatmapTX}
              setHeatmapTY={setHeatmapTY}
              setLightbox={setLightbox}
            />
          )}

          {mapMode === MAP_MODES.TRANSPORTATION && (
            <TransportationSettings
              rawData={rawData}
              setLightbox={setLightbox}
              map={map}
              osmStat={osmStat}
              result={result}
              rowsFor={rowsFor}
              setTransWalkMin={setTransWalkMin}
              setTransportOpen={setTransportOpen}
              transWalkMin={transWalkMin}
              transportOpen={transportOpen}
            />
          )}

          {mapMode === MAP_MODES.TRANSMISSION && (
            <TransmissionSettings
              rawData={rawData}
              setLightbox={setLightbox}
              breakdownKey={breakdownKey}
              changeHubMin={changeHubMin}
              dest={dest}
              hubMin={hubMin}
              hubs={hubs}
              hubsOn={hubsOn}
              hubsVisible={hubsVisible}
              map={map}
              metricColorOfPin={metricColorOfPin}
              multiOrigin={multiOrigin}
              originPins={originPins}
              osmStat={osmStat}
              result={result}
              rowsFor={rowsFor}
              setDest={setDest}
              setHubsVisible={setHubsVisible}
              setMultiOrigin={setMultiOrigin}
              scrollToPin={scrollToPin}
              setTimeBudget={setTimeBudget}
              setTransmissionOpen={setTransmissionOpen}
              timeBudget={timeBudget}
              toggleHubs={toggleHubs}
              toggleOriginPin={toggleOriginPin}
              transmissionOpen={transmissionOpen}
            />
          )}

          <SavedPinList
            metricColorOfPin={metricColorOfPin}
            listedPins={listedPins}
            places={savedPlaces}
            pinFilters={pinFilters}
            setPinFilters={setPinFilters}
            pinFilterOpen={pinFilterOpen}
            setPinFilterOpen={setPinFilterOpen}
            pinListRef={pinListRef}
            highlightPinId={highlightPinId}
            expandedPinId={expandedPinId}
            setExpandedPinId={setExpandedPinId}
            savedOsmTooltipId={savedOsmTooltipId}
            setSavedOsmTooltipId={setSavedOsmTooltipId}
            savedPinsOpen={savedPinsOpen}
            setSavedPinsOpen={setSavedPinsOpen}
            multiOrigin={multiOrigin && mapMode === MAP_MODES.TRANSMISSION}
            originPinIds={originPinIds}
            onToggleOrigin={toggleOriginPin}
            onFlyTo={pin => { map.current?.flyTo({ center: pin.coords, zoom: 15, duration: 500 }); setHighlightPinId(pin.id) }}
            onRename={handleRenamePin}
            onLink={handleLinkPin}
            onColor={handleColorPin}
            onDelete={handleDeletePin}
            onClearAll={handleClearListedPins}
          />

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
              onSave={(pin, colorId) => saveOverpassPins([pin], colorId, { expand: true })}
              onSaveAll={(pins, colorId) => {
                saveOverpassPins(pins, colorId)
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

          <DistrictsSection
            breakdownKey={breakdownKey}
            metricColors={metricColors}
            result={result}
            resultPlaces={resultPlaces}
            sentiment={sentiment}
            setLightbox={setLightbox}
            setSentiment={setSentiment}
            setShowDistricts={setShowDistricts}
            showDistricts={showDistricts}
          />

          {mapMode !== MAP_MODES.MAP && rawData && (
            <LinesSection
              breakdownKey={breakdownKey}
              disabledLines={disabledLines}
              inRange={inRange}
              metricColors={metricColors}
              rawData={rawData}
              resultPlaces={resultPlaces}
              setLightbox={setLightbox}
              setShowLines={setShowLines}
              showLines={showLines}
            />
          )}
        </SidePanel>

        <MapView
          legendFilter={legendFilter}
          mapContainer={mapContainer}
          setLegendFilter={setLegendFilter}
        />
      </div>

      <MapPopups
        breakdownKey={breakdownKey}
        clickedStop={clickedStop}
        disabledLines={disabledLines}
        hiddenStopIds={hiddenStopIds}
        hubMin={hubMin}
        hubs={hubs}
        hubsVisible={hubsVisible}
        map={map}
        mapMode={mapMode}
        mapReady={mapReady}
        metricColors={metricColors}
        rawData={rawData}
        routeResults={routeResults}
        selectedHub={selectedHub}
        setClickedStop={setClickedStop}
        setSelectedHub={setSelectedHub}
        snapshot={snapshot}
        timeBudget={timeBudget}
        transWalkMin={transWalkMin}
      />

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
        isPinVisible={isPinVisible}
        exportMetaKeys={exportMetaKeys}
        setExportMetaKeys={setExportMetaKeys}
        exportNoMeta={exportNoMeta}
        setExportNoMeta={setExportNoMeta}
        exportMetaCalloutOpen={exportMetaCalloutOpen}
        setExportMetaCalloutOpen={setExportMetaCalloutOpen}
        lightboxSentiment={lightboxSentiment}
        setLightboxSentiment={setLightboxSentiment}
        overpassLegendOpen={overpassLegendOpen}
        setOverpassLegendOpen={setOverpassLegendOpen}
        onOverpassSearch={handleOverpassSearch}
        chart={chart}
        metricLabel={breakdownKey === null ? 'Color' : breakdownKey}
        networkContext={{ rawData, initial: { disabledLines, hubsOn, hubMin, heatmapOn: heatmapOn && savedPins.length > 0, maxMapOn: maxMapOn && savedPins.length > 0 }, mode: mapMode === MAP_MODES.TRANSMISSION ? 'transmission' : 'transportation',
          heat: { stopCounts: inRange.stopCounts, maxPerStop: inRange.maxPerStop, stopRadius: inRange.stopRadius },
          metrics: { places, districts: districtFeatures, stopLines, settings, multiOrigin, metaKeys: metadataKeysFor(savedPins), breakdown: { key: breakdownKey, colors: metricColors }, origins: multiOrigin ? originPins.map(p => ({ id: p.id, coords: p.coords })) : [{ id: 'origin', coords: dest.coords }] },
          transmission: { origins: multiOrigin ? originPins.map(p => ({ id: p.id, label: p.name || p.label || 'Pin', coords: p.coords, color: metricColorOfPin?.get(p.id) })) : [{ id: 'origin', label: dest.label, coords: dest.coords }], timeBudget } }}
        summaryContext={{ ready: snapshot !== null, mapMode, heatmapOn }}
        onExportSummary={handleExportSummary}
      />

      <ToastStack
        importNotif={importNotif}
        metricsNotif={metricsNotif}
        overpassNotif={overpassNotif}
        saveNotif={saveNotif}
        setImportNotif={setImportNotif}
        setMetricsNotif={setMetricsNotif}
        setOverpassNotif={setOverpassNotif}
        setSaveNotif={setSaveNotif}
        setSummaryNotif={setSummaryNotif}
        summaryNotif={summaryNotif}
      />
    </div>
  )
}