import { useState, useEffect, useEffectEvent, useRef, useCallback, useMemo } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import './App.css'

// ── Component imports ─────────────────────────────────────────────────────────
import InfoTip from './components/InfoTip.jsx'
import GeoSearch from './components/GeoSearch.jsx'
import DistrictPanel from './components/DistrictPanel.jsx'
import LinePanel from './components/LinePanel.jsx'
import Navbar from './components/Navbar.jsx'
import LightboxRouter from './components/LightboxRouter.jsx'
import StopPopup from './components/StopPopup.jsx'
import HubsControl from './components/HubsControl.jsx'
import { TransmissionToggles, OriginsStat } from './components/TransmissionToggles.jsx'
import HubPopup from './components/HubPopup.jsx'
import Toast from './components/Toast.jsx'
import OverpassPanel from './components/OverpassPanel.jsx'
import SavedPinList from './components/SavedPinList.jsx'
import { formatMetricDist } from './utils/format.js'
import { CountStat } from './components/Breakdown.jsx'
import DistributionIcon from './components/DistributionIcon.jsx'
import { useMetrics, useMetricPins } from './metrics/useMetrics.js'
import { stringifyCompact } from './utils/stringifyCompact.js'
import { buildSummary } from './metrics/summary.js'
import { buildPlaces, savedPlace, listKeys } from './metrics/places.js'
import { buildStops } from './metrics/reach.js'
import { isVisible } from './metrics/visibility.js'
import { createDistrictLookup } from './metrics/geo.js'
import { createGrid } from './metrics/grid.js'
import { computeStopRoutes } from './metrics/routes.js'
import { computeHubs } from './metrics/hubs.js'
import { extendThroughHubs, combineOrigins } from './metrics/transmission.js'
import { compareLines } from './metrics/lineOrder.js'
import { heatmapColor, heatNorm } from './utils/heatmapColor.js'
import { circleAt, districtPolyString } from './utils/geometry.js'
import { EMPTY_RESULT } from './metrics/engine.js'
import { breakdownRows } from './metrics/breakdown.js'
import { valueColors } from './metrics/chartData.js'
import { lineChartData, districtChartData, linesChartData, stopTotalsChartData, cellTotalsChartData } from './metrics/lineChart.js'
import { getStopLines } from './utils/stopLines.js'
import { loadJson } from './utils/loadJson.js'
import { useIsMobile } from './utils/useIsMobile.js'
import { useHubLayer } from './utils/useHubLayer.js'
import { mergeLineDirections } from './utils/lineGeometry.js'
import {
  DEFAULT_DEST, MAX_RANGE_MIN, walkMetres,
  WIEN_LOGO, PIN_COLORS, DISTRICT_NAMES, DEFAULT_SENTIMENT,
  LINE_COLORS, QUERY_RESULT_COLOR, TOOLTIPS, TRANSMISSION_HEATMAP_OPACITY,
  EMPTY_CIRCLE_COLOR, MAP_MODES, HUB_DEFAULT_MIN,
} from './constants.jsx'

// ── Environment ───────────────────────────────────────────────────────────────
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN
const OVERPASS_CH_KEY = import.meta.env.VITE_OVERPASS_CH_TOKEN

const MOBILE_LIGHTBOX = { mode: 'welcome', mobile: true }

const SLOW_MS = 300           // updates slower than this are announced
const NOTICE_MS = 4000        // how long a finished-update notice stays up
const IMPORT_BATCH = 250      // pins built between pauses that let the page repaint
const WALK_COLOR = '#6366f1'

// Resolves once the browser has had a chance to paint (also in a background tab)
const nextPaint = () => new Promise(resolve => {
  const timeout = setTimeout(resolve, 100)
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(timeout); resolve() }))
})

function getLineColor(ref, routeType) {
  if (LINE_COLORS[ref]) return LINE_COLORS[ref]
  if (routeType === 'tram') return LINE_COLORS.tram
  return '#888'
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
  const [originRoutes, setOriginRoutes] = useState(null)   // per origin: per-stop routes (computeStopRoutes), recomputed when the origins change

  // ── View mode and map visibility ──────────────────────────────────────────
  const isMobile = useIsMobile()
  const [mapMode, setMapMode] = useState(MAP_MODES.MAP)
  const [legendFilter, setLegendFilter] = useState({ pos: true, neg: true, neu: true })  // district sentiments whose pins are shown
  const [pinsVisible, setPinsVisible] = useState(true)

  // ── Transit lines and stop selection ──────────────────────────────────────
  const [disabledLines, setDisabledLines] = useState(new Set())  // line refs that are toggled OFF
  const [tramExpanded, setTramExpanded] = useState(false)        // individual tram line list in the legend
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
  const [heatmapOn, setHeatmapOn] = useState(false)
  const [heatmapOpen, setHeatmapOpen] = useState(true)
  const [heatmapCellM, setHeatmapCellM] = useState(500)          // grid cell size in metres (MAP mode)
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.30)
  const [heatmapTX, setHeatmapTX] = useState(0)                  // grid offset, 0-1 fraction of cell width
  const [heatmapTY, setHeatmapTY] = useState(0)                  // grid offset, 0-1 fraction of cell height

  // ── Hubs (Transmission mode only) ─────────────────────────────────────────
  const [hubsOn, setHubsOn] = useState(false)
  const [hubMin, setHubMin] = useState(HUB_DEFAULT_MIN)          // hub size in walking minutes; 0 turns hubs off
  const [hubsVisible, setHubsVisible] = useState(true)           // the eye: hide the circles, keep change-line transmission
  const [multiOrigin, setMultiOrigin] = useState(false)           // flagged saved pins are the origins instead of the origin pin
  const [originPinIds, setOriginPinIds] = useState(() => new Set())
  const [selectedHub, setSelectedHub] = useState(null)           // { id, lngLat }; drives HubPopup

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

  // ── Metrics and notices ───────────────────────────────────────────────────
  const [breakdownKey, setBreakdownKey] = useState(null)         // Breakdown Metric: null = pin color
  const [metricsNotif, setMetricsNotif] = useState(null)         // slow or failed recalculation
  const [saveNotif, setSaveNotif] = useState(null)               // saved pins that are filtered out
  const [importNotif, setImportNotif] = useState(null)
  const [summaryNotif, setSummaryNotif] = useState(null)       // Export Summary progress / ready notice
  const [exporting, setExporting] = useState(false)
  const [importing, setImporting] = useState(false)
  const importRef = useRef(null)                                 // the import in progress, if any
  const shownMarkersRef = useRef(new Set())                      // saved pin markers now on the map

  // ── Modals ────────────────────────────────────────────────────────────────
  const [lightbox, setLightbox] = useState(null)                 // { mode, ... }; see LightboxRouter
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

  // ════════════════════════════════════════════════════════════════════════════
  // METRICS
  //
  // Every count, the saved pin markers and the pin list come from one calculation
  // (metrics/engine.js), run in the background. Add new figures there, not here.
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
  const toggleOriginPin = id => setOriginPinIds(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  // Hubs exist only while shown: off, or outside Transmission mode, there are none
  const hubsShown = hubsOn && mapMode === MAP_MODES.TRANSMISSION
  const hubs = useMemo(() => hubsShown
    ? computeHubs({ lineData: rawData?.lineData, stopData: rawData?.stopData, hubMin, disabledLines })
    : [], [hubsShown, rawData, hubMin, disabledLines])
  // With hubs on, transmission continues down other lines from each hub within the time budget
  // Per origin: its routes, continued through hubs when Transit Hubs is on. routeResults is the
  // nearest-origin combination of them, which is what the map and the totals use.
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
      el.innerHTML = `<svg viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C7.58 0 4 3.58 4 8c0 5.25 8 16 8 16s8-10.75 8-16c0-4.42-3.58-8-8-8z" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/><circle cx="12" cy="8" r="3" fill="white"/></svg>`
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

  // Finished-update and save notices clear themselves
  useEffect(() => {
    if (metricsNotif?.type !== 'success') return
    const t = setTimeout(() => setMetricsNotif(null), NOTICE_MS)
    return () => clearTimeout(t)
  }, [metricsNotif])
  useEffect(() => {
    if (importNotif?.type !== 'success') return
    const t = setTimeout(() => setImportNotif(null), NOTICE_MS)
    return () => clearTimeout(t)
  }, [importNotif])
  useEffect(() => {
    if (!saveNotif) return
    const t = setTimeout(() => setSaveNotif(null), 2 * NOTICE_MS)
    return () => clearTimeout(t)
  }, [saveNotif])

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
  const toggleHubs = () => {
    if (!hubsOn && hubMin === 0) setHubMin(HUB_DEFAULT_MIN)
    setHubsOn(v => !v)
  }
  const changeHubMin = value => {
    setHubMin(value)
    if (value === 0) setHubsOn(false)
  }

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
    setOriginRoutes(originCoords.map(o => computeStopRoutes(rawData.stopData, rawData.lineData, o)))
  }, [rawData, originCoords])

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
  // Walking circles and stop nodes. The reach and the pin counts behind them come
  // from the same calculation as the sidebar figures.
  const isStopHeat = heatmapOn && savedPins.length > 0
  const transportHeat = isStopHeat && mapMode === MAP_MODES.TRANSPORTATION
  const transmissionHeat = isStopHeat && mapMode === MAP_MODES.TRANSMISSION

  // Transportation: one circle per stop, shown while the walk slider is dragged
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const { stopRadius, stopCounts, maxPerStop } = result.transportation
    const features = Object.entries(stopRadius).map(([id, radiusM]) => circleAt(rawData.stopData[id].coords, radiusM, {
      color: transportHeat ? heatmapColor(heatNorm(stopCounts[id], maxPerStop)) : WALK_COLOR,
    }))
    map.current.getSource('stop-circles')?.setData({ type:'FeatureCollection', features })
  }, [mapReady, rawData, result, transportHeat])

  useEffect(() => {
    if (!mapReady) return
    try {
      map.current.setPaintProperty('stop-circles-fill', 'fill-color', ['get', 'color'])
      map.current.setPaintProperty('stop-circles-border', 'line-color', ['get', 'color'])
      map.current.setPaintProperty('stop-circles-fill', 'fill-opacity', transportHeat ? heatmapOpacity : 0.06)
      map.current.setPaintProperty('stop-circles-border', 'line-opacity', transportHeat ? Math.min(1, heatmapOpacity * 2.5) : 0.3)
    } catch { /* layers not added yet */ }
  }, [mapReady, transportHeat, heatmapOpacity])

  // Transmission: one circle per reachable stop, sized by the walking time left
  useEffect(() => {
    if (!mapReady || !rawData?.stopData) return
    const { stopRadius, stopCounts, maxPerStop } = result.transmission
    const features = Object.entries(stopRadius).map(([id, radiusM]) => {
      const count = stopCounts[id]
      const heat = count === 0 ? EMPTY_CIRCLE_COLOR : heatmapColor(heatNorm(count, maxPerStop))
      return circleAt(rawData.stopData[id].coords, radiusM, { count, color: transmissionHeat ? heat : WALK_COLOR })
    })
    // Later features draw on top: ascending order layers the highest pin counts highest
    if (transmissionHeat) features.sort((a, b) => a.properties.count - b.properties.count)
    map.current.getSource('walking-circles')?.setData({ type:'FeatureCollection', features })
  }, [mapReady, rawData, result, transmissionHeat])

  useEffect(() => {
    if (!mapReady) return
    const opacity = transmissionHeat ? TRANSMISSION_HEATMAP_OPACITY : 0.06
    try {
      map.current.setPaintProperty('walking-circles-fill', 'fill-color', ['get', 'color'])
      map.current.setPaintProperty('walking-circles-border', 'line-color', ['get', 'color'])
      map.current.setPaintProperty('walking-circles-fill', 'fill-opacity', opacity)
      map.current.setPaintProperty('walking-circles-border', 'line-opacity', transmissionHeat ? Math.min(1, opacity * 2.5) : 0.3)
    } catch { /* layers not added yet */ }
  }, [mapReady, transmissionHeat])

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
    if (transportHeat) {
      const { stopCounts, maxPerStop } = result.transportation
      const norm = heatNorm(stopCounts[clickedStop.osmId], maxPerStop)
      color = heatmapColor(norm)
      border = norm === 0 ? '#94a3b8' : color   // keep empty circles visible
    }
    map.current.setPaintProperty('clicked-stop-circle-fill', 'fill-color', color)
    map.current.setPaintProperty('clicked-stop-circle-border', 'line-color', border)
  }, [mapReady, clickedStop, mapMode, rawData, result, transportHeat])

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

  // A saved pin's marker. It is not added to the map here: the marker effect does
  // that once the pin has been counted.
  const createPinMarker = (colorId, id, coords) => {
    const c = PIN_COLORS.find(x => x.id === colorId) || PIN_COLORS[0]
    const el = makePinEl(c.fill, c.stroke, 'saved-pin')
    el.addEventListener('click', () => setScrollToPinId(id))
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

  // Parse an exported session. Throws before anything changes if it is unusable.
  const parseSession = (jsonText) => {
    const data = JSON.parse(jsonText)
    const validCoords = pin => Array.isArray(pin?.coords) && pin.coords.length >= 2 &&
      Number.isFinite(pin.coords[0]) && Number.isFinite(pin.coords[1]) && Math.abs(pin.coords[1]) <= 90
    if (Array.isArray(data.savedPins) && !data.savedPins.every(validCoords)) throw new Error('A pin has no valid coords')
    return data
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
    const toPoly = (num) => districtPolyString(
      districtFeaturesRef.current.find(f => String(f.properties.districtNum) === String(num)))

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
    const counted = mode ? Object.entries(mode.stopCounts).filter(([, count]) => count > 0) : []
    const heat = counted.length > 0
    const color = heat
      ? ['match', ['get', '@id'],
          ...counted.flatMap(([id, count]) => [id, heatmapColor(count / mode.maxPerStop)]), '#fff']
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
  }, [mapReady, result, transportHeat, transmissionHeat])

  // ════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════════════════════════
  const pct = ((timeBudget - 5) / (MAX_RANGE_MIN - 5) * 100).toFixed(1)
  const inRange = mapMode === MAP_MODES.TRANSMISSION ? result.transmission : result.transportation

  // Chart for the line chosen in the Lines section, from the same calculation
  const chartRequest = lightbox?.mode === 'chart' && snapshot ? lightbox : null
  let chart = null
  if (chartRequest?.kind === 'line' && rawData) {
    chart = lineChartData({ ref: chartRequest.ref, lineData: rawData.lineData, stopData: rawData.stopData, stopLines,
      lineRadius: inRange.lineRadius, places: resultPlaces, visibleSaved: result.visibleSaved, metric: breakdownKey })
  } else if (chartRequest?.kind === 'districts') {
    const { sentiment: marks, legend } = snapshot.inputs.settings
    const hiddenDistricts = new Set(Object.keys(DISTRICT_NAMES).filter(num => {
      const mark = marks[num] ?? 0
      return !(mark === 1 ? legend.pos : mark === -1 ? legend.neg : legend.neu)
    }))
    chart = districtChartData({ districtPins: result.districts, hiddenDistricts, places: resultPlaces, metric: breakdownKey })
  } else if (chartRequest?.kind === 'maxStop') {
    chart = stopTotalsChartData(inRange.stopCounts)
  } else if (chartRequest?.kind === 'maxCell') {
    chart = cellTotalsChartData(result.grid.cells)
  } else if (chartRequest?.kind === 'lines' && rawData) {
    chart = linesChartData({ lineData: rawData.lineData, linePins: inRange.lines, disabledLines,
      places: resultPlaces, metric: breakdownKey })
  }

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
                      .sort(([a],[b]) => compareLines(a, b))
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
                  .sort(([a],[b]) => compareLines(a, b))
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

            <div className="sp-label" style={{marginTop:'6px'}}>
              Breakdown Metric
              <InfoTip text={TOOLTIPS.breakdown} />
            </div>
            <select className="mode-select breakdown-select" aria-label="Breakdown Metric"
              value={breakdownKey === null ? 'color' : `key:${breakdownKey}`}
              onChange={e => setBreakdownKey(e.target.value === 'color' ? null : e.target.value.slice(4))}>
              <option value="color">COLOR</option>
              {breakdownKeys.map(k => <option key={k} value={`key:${k}`}>{k}</option>)}
            </select>
            <CountStat count={result.visibleSaved.length} label="total pins" rows={rowsFor(result.visibleSaved)} />
          </div>

          {heatmapOn && (
          <div className="sp-section collapsible-section">
            <div className="collapsible-header" onClick={() => setHeatmapOpen(o => !o)} style={{marginBottom: heatmapOpen ? '6px' : 0}}>
              <span className="collapsible-chevron">{heatmapOpen ? '▾' : '▸'}</span>
              <span className="collapsible-title">Heatmap Settings</span>
              <span style={{flex:1}}/>
              {(mapMode === MAP_MODES.MAP ? result.grid.max : inRange.maxPerStop) > 0 && (
                <button className="dp-chart-btn dp-chart-btn--header"
                  title={`Distribution of pins per ${mapMode === MAP_MODES.MAP ? 'cell' : 'stop'}`}
                  aria-label={`Distribution of pins per ${mapMode === MAP_MODES.MAP ? 'cell' : 'stop'}`}
                  onClick={e => {
                    e.stopPropagation()
                    setLightbox({ mode: 'chart', kind: mapMode === MAP_MODES.MAP ? 'maxCell' : 'maxStop', histogramOnly: true })
                  }}>
                  <DistributionIcon size={13} />
                </button>
              )}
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
            {mapMode === MAP_MODES.MAP
              ? <CountStat count={result.grid.max} label="max pins per cell" />
              : <CountStat count={inRange.maxPerStop} label="max pins per stop" />}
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
              <input type="range" min={1} max={MAX_RANGE_MIN} step={1} value={transWalkMin}
                style={{'--pct':`${((transWalkMin - 1) / (MAX_RANGE_MIN - 1) * 100).toFixed(1)}%`}}
                className="slider"
                onChange={e => setTransWalkMin(Number(e.target.value))}
                // Stop circles are visible only while this slider is being dragged
                onPointerDown={() => {
                  if (map.current) {
                    try { map.current.setLayoutProperty('stop-circles-fill','visibility','visible') } catch {}
                    try { map.current.setLayoutProperty('stop-circles-border','visibility','visible') } catch {}
                  }
                }}
                onPointerUp={() => {
                  if (map.current) {
                    try { map.current.setLayoutProperty('stop-circles-fill','visibility','none') } catch {}
                    try { map.current.setLayoutProperty('stop-circles-border','visibility','none') } catch {}
                  }
                }}
              />
              <span className="slider-val">{transWalkMin} min · {formatMetricDist(walkMetres(transWalkMin))}</span>
            </div>
            <CountStat count={result.transportation.pins.length} label="pins in range"
              rows={rowsFor(result.transportation.pins)} />
            {osmStat}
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
            <TransmissionToggles multiOn={multiOrigin} onMulti={() => setMultiOrigin(v => !v)}
              hubsOn={hubsOn} onHubs={toggleHubs} hubsVisible={hubsVisible} onHubsVisible={setHubsVisible} />
            {multiOrigin
              ? <OriginsStat origins={originPins} metricColorOfPin={metricColorOfPin}
                  pinsByOrigin={result.transmission.byOrigin} rowsFor={rowsFor} metric={breakdownKey}
                  onToggleOrigin={toggleOriginPin}
                  onGoTo={pin => { map.current?.flyTo({ center: pin.coords, zoom: 15, duration: 500 }); setScrollToPinId(pin.id) }} />
              : <>
                  <div className="sp-label" style={{marginTop:'8px'}}>
                    <span style={{"fontSize":"14px"}}>&#9873;</span> Origin
                    <InfoTip text={TOOLTIPS.destination} />
                  </div>
                  <GeoSearch placeholder="Set origin..." icon="&#128205;" iconColor="#6366f1"
                    onSelect={setDest} initialLabel={DEFAULT_DEST.label} label={dest.label} />
                </>}

            <div className="sp-label" style={{marginTop:'8px'}}>
              <span style={{"fontSize":"14px"}}>⏱</span> Time budget
              <InfoTip text={TOOLTIPS.timeBudget} />
            </div>
            <div className="slider-row">
              <input type="range" min={5} max={MAX_RANGE_MIN} step={1} value={timeBudget}
                style={{'--pct':`${pct}%`}} onChange={e => setTimeBudget(Number(e.target.value))}
                className="slider" />
              <span className="slider-val">{timeBudget} min</span>
            </div>
            {hubsOn && <HubsControl hubMin={hubMin} onChange={changeHubMin} hubCount={hubs.length} />}
            <CountStat count={Object.keys(result.transmission.stopRadius).length} label="stops in range" />
            <CountStat count={result.transmission.pins.length} label="pins in range"
              rows={rowsFor(result.transmission.pins)} />
            {osmStat}
            </>}
          </div>
          )} {/* end TRANSMISSION only */}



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
              multiOrigin={multiOrigin}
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

          <div className="sp-section mobile-full collapsible-section">
            <div className="collapsible-header" onClick={() => setShowDistricts(v => !v)} style={{marginBottom: showDistricts ? '4px' : 0}}>
              <span className="collapsible-chevron">{showDistricts ? '▾' : '▸'}</span>
              <span className="collapsible-title">Districts</span>
              <span onClick={e => e.stopPropagation()}><InfoTip text={TOOLTIPS.districts} /></span>
              <span style={{flex:1}}/>
              {result.visibleSaved.length > 0 && (
                <button className="dp-chart-btn dp-chart-btn--header" title="Chart pins per district" aria-label="Chart districts"
                  onClick={e => { e.stopPropagation(); setLightbox({ mode: 'chart', kind: 'districts' }) }}>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z"/></svg>
                </button>
              )}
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
                districtPins={result.districts}
                places={resultPlaces}
                metric={breakdownKey}
                colors={metricColors}
              />
            )}
          </div>

          {mapMode !== MAP_MODES.MAP && rawData && (
          <div className="sp-section mobile-full collapsible-section">
            <div className="collapsible-header" onClick={() => setShowLines(v => !v)} style={{marginBottom: showLines ? '4px' : 0}}>
              <span className="collapsible-chevron">{showLines ? '▾' : '▸'}</span>
              <span className="collapsible-title">Lines</span>
              <span onClick={e => e.stopPropagation()}><InfoTip text={TOOLTIPS.lines} /></span>
              <span style={{flex:1}}/>
              {inRange.pins.length > 0 && (
                <button className="dp-chart-btn dp-chart-btn--header" title="Chart pins per line" aria-label="Chart lines"
                  onClick={e => { e.stopPropagation(); setLightbox({ mode: 'chart', kind: 'lines' }) }}>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z"/></svg>
                </button>
              )}
            </div>
            {showLines && (
              <LinePanel
                lineData={rawData.lineData}
                linePins={inRange.lines}
                places={resultPlaces}
                metric={breakdownKey}
                colors={metricColors}
                disabledLines={disabledLines}
                onChart={ref => setLightbox({ mode: 'chart', kind: 'line', ref })}
              />
            )}
          </div>
          )}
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
          stopResults={routeResults}
          rawData={rawData}
          timeBudget={timeBudget}
          transWalkMin={transWalkMin}
          disabledLines={disabledLines}
          snapshot={snapshot}
          metric={breakdownKey}
          colors={metricColors}
          onSelectStop={setClickedStop}
          onClose={() => setClickedStop(null)}
        />
      )}

      {mapReady && hubsVisible && selectedHub && hubs.find(h => h.id === selectedHub.id) && (
        <HubPopup
          map={map}
          hub={hubs.find(h => h.id === selectedHub.id)}
          lngLat={selectedHub.lngLat}
          hubMin={hubMin}
          rawData={rawData}
          stopResults={routeResults}
          timeBudget={timeBudget}
          disabledLines={disabledLines}
          onSelectStop={setClickedStop}
          onClose={() => setSelectedHub(null)}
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
        summaryContext={{ ready: snapshot !== null, mapMode, heatmapOn }}
        onExportSummary={handleExportSummary}
      />

      <div className="toast-stack">
        <Toast notif={overpassNotif} onClose={() => setOverpassNotif(null)} />
        <Toast notif={importNotif} onClose={() => setImportNotif(null)} />
        <Toast notif={saveNotif} onClose={() => setSaveNotif(null)} />
        <Toast notif={metricsNotif} onClose={() => setMetricsNotif(null)} />
        <Toast notif={summaryNotif} onClose={() => setSummaryNotif(null)} />
      </div>
    </div>
  )
}