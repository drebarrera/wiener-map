// ── NetworkModal ─────────────────────────────────────────
// The network of the Export Summary's network model, drawn: one dot per station, one link per
// connection (weighted with its minutes), stations nothing connects left disconnected.
// The side panel holds this lightbox's own settings. They start from the app's (lines, Transit
// Hubs, hub size) and changing them here does not change the app.
//
// rawData: { stopData, lineData }; initial: { disabledLines, hubsOn, hubMin, heatmapOn };
// metrics: { places, districts, stopLines, settings, origins, multiOrigin } - what the counts are worked out from,
// again for this view's lines, hubs and stations out of service (heat, the app's own counts, is the fallback);
// mode: 'transportation' | 'transmission', the mode the lightbox was opened from;
// transmission: { origins: [{ id, label, coords }], timeBudget }, the app's Transmission settings, for the notice

import { useState, useMemo, useRef, useEffect } from 'react'
import { forceSimulation, forceManyBody, forceLink, forceCollide, forceX, forceY } from 'd3-force'
import { buildNetworkModel, stationPositions } from '../../metrics/transit/network.js'
import { computeHubs } from '../../metrics/transit/hubs.js'
import { hopsOf } from '../../metrics/transit/outages.js'
import { HUB_DEFAULT_MIN, getLineColor } from '../../config/constants.js'
import { compareLines } from '../../metrics/transit/lineOrder.js'
import InfoTip from '../shared/InfoTip.jsx'
import HeatScale from '../shared/HeatScale.jsx'
import { ChevronExpand, ChevronCollapse } from '../shared/Chevrons.jsx'
import { TOOLTIPS } from '../../config/tooltips.js'
import { networkMetrics } from '../../metrics/transit/networkMetrics.js'
import { leadingValues } from '../../metrics/analysis/leading.js'
import { placesAtStop } from '../../metrics/runtime/engine.js'
import { breakdownRows } from '../../metrics/analysis/breakdown.js'
import { BreakdownRows } from '../shared/Breakdown.jsx'
import { betweennessScores } from '../../metrics/analysis/betweenness.js'
import { flowDegrees } from '../../metrics/analysis/flow.js'
import { walkMinutes } from '../../metrics/analysis/units.js'
import { distanceM, createDistrictLookup } from '../../metrics/analysis/geo.js'
import { formatMetricDist } from '../../utils/data/format.js'
import { heatmapColor, heatNorm } from '../../utils/charts/heatmapColor.js'
import LineToggles from '../sidebar/LineToggles.jsx'
import HubsControl from '../sidebar/HubsControl.jsx'

const W = 1000, H = 720, PAD = 30
// Transmission: the more walking time left at a station, the deeper the purple
const purple = t => `rgb(${lerp([237, 233, 254], [91, 33, 182], Math.min(1, Math.max(0, t))).join(',')})`
// Betweenness: white to deep blue
const blue = t => `rgb(${lerp([239, 246, 255], [8, 47, 112], Math.min(1, Math.max(0, t))).join(',')})`
// Link betweenness: pale grey-blue, through blue, to a hot red for the busiest links, so those stand out
const linkBlue = t => {
  const x = Math.min(1, Math.max(0, t))
  return `rgb(${(x < 0.5 ? lerp([186, 205, 228], [37, 99, 235], x * 2) : lerp([37, 99, 235], [220, 20, 60], (x - 0.5) * 2)).join(',')})`
}
const linkShare = (v, max) => Math.pow(Math.max(0, v) / max, 0.8)   // nearly linear, so the top stays apart from the rest
const linkKey = ([a, b, , method]) => `${a}-${b}-${method}`
// Numbers with thousands separators, rounded to the digits given
const num = (v, digits = 0) => (Math.round(v * 10 ** digits) / 10 ** digits).toLocaleString('en-US', { maximumFractionDigits: digits })
const COMMUNITY_COLORS = ['#e11d48', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569']
// Convex hull of points (monotone chain), as an array of [x, y]
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = list => { const h = []; for (const q of list) { while (h.length >= 2 && cross(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q) } h.pop(); return h }
  return [...half(p), ...half([...p].reverse())]
}
function CameraIcon() {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" style={{ verticalAlign: '-3px', marginRight: '4px' }}><path d="M12,17.61q1.92,0 3.27-1.34T16.61,13T15.27,9.73T12,8.39T8.73,9.73T7.39,13t1.34,3.27T12,17.61Zm0-2.37q-0.95,0-1.6-0.65T9.75,13t0.65-1.6T12,10.75t1.6,0.65T14.25,13T13.6,14.6T12,15.25ZM4.17,21.48q-1.11,0-1.88-0.77T1.52,18.83V7.17q0-1.11 0.77-1.88T4.17,4.52H6.9l2.05-2h6.11l2.05,2h2.73q1.11,0 1.88,0.77t0.77,1.88V18.83q0,1.11-0.77,1.88t-1.88,0.77H4.17Zm0-2.65H19.83V7.17H15.99l-1.98-2H10.03l-2.07,2H4.17V18.83ZM12,13Z"/></svg>
}
// Communities are lettered A, B, ... Z, AA, AB, ... (districts keep their numbers)
const letters = n => { let s = ''; for (let k = n; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + (k - 1) % 26) + s; return s }

const PLAIN_LINK = '#94a3b8', WALK_LINK = '#475569', NODE_STROKE = '#111'

// Force-directed layout, after the NetworkGraph model: nodes push apart, links pull together,
// a weak pull to the middle keeps the pieces in view. Distances are scaled to this drawing.
const FORCE = { charge: -32.5, distance: 22, linkStrength: 0.5, collide: 7.7, center: 0.035 }   // lengths 15% shorter than before, charge scaled with them

// Short rides green, long ones red
const lerp = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t))
function weightColor(t, grey = false) {
  if (grey) return `rgb(${lerp([212, 216, 222], [38, 45, 56], t).join(',')})`
  const c = t < 0.5 ? lerp([34, 197, 94], [234, 179, 8], t * 2) : lerp([234, 179, 8], [239, 68, 68], (t - 0.5) * 2)
  return `rgb(${c.join(',')})`
}

// Stations at their map positions, scaled to fit the drawing
function project(positions) {
  const ids = Object.keys(positions)
  if (!ids.length) return { points: {}, scale: 1 }
  const lats = ids.map(id => positions[id][1]), lngs = ids.map(id => positions[id][0])
  const latMin = Math.min(...lats), latMax = Math.max(...lats), lngMin = Math.min(...lngs), lngMax = Math.max(...lngs)
  const stretch = Math.cos(((latMin + latMax) / 2) * Math.PI / 180)   // a degree of longitude is shorter than one of latitude
  const spanX = Math.max(1e-9, (lngMax - lngMin) * stretch), spanY = Math.max(1e-9, latMax - latMin)
  const s = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY)
  const offX = (W - spanX * s) / 2, offY = (H - spanY * s) / 2
  return { points: Object.fromEntries(ids.map(id => [id, [offX + (positions[id][0] - lngMin) * stretch * s, offY + (latMax - positions[id][1]) * s]])), scale: s }
}

// What the panel was left as, kept while the page is open: closing the panel to change something in
// the app (or the mode) and opening it again brings it back as it was, with the new figures
let remembered = null
const copy = v => new Set(v)

export default function NetworkModal({ rawData, initial, heat: appHeat, metrics, mode, transmission, onClose }) {
  const { stopData, lineData } = rawData
  const sv = remembered || {}
  const [disabledLines, setDisabledLines] = useState(() => copy(sv.disabledLines ?? initial.disabledLines))
  const [hubsOn, setHubsOn] = useState(sv.hubsOn ?? initial.hubsOn)
  const [hubMin, setHubMin] = useState(sv.hubMin ?? initial.hubMin)
  const [linkWeights, setLinkWeights] = useState(sv.linkWeights ?? true)
  const [transmissionOn, setTransmissionOn] = useState(sv.transmissionOn ?? true)   // transmission mode only: purple by walking reach
  const [betweennessOn, setBetweennessOn] = useState(sv.betweennessOn ?? false)
  const [linkBetweennessOn, setLinkBetweennessOn] = useState(sv.linkBetweennessOn ?? false)
  const [linksOpen, setLinksOpen] = useState(sv.linksOpen ?? false)
  const [degreeListOpen, setDegreeListOpen] = useState(sv.degreeListOpen ?? false)
  const [degreesOpen, setDegreesOpen] = useState(sv.degreesOpen ?? false)
  const [degreeHover, setDegreeHover] = useState(null)   // a degree, while the pointer is over its row
  const [degreeHeld, setDegreeHeld] = useState(null)     // a degree held by a click
  const [originsOpen, setOriginsOpen] = useState(sv.originsOpen ?? false)
  const [originHover, setOriginHover] = useState(null)   // id of the origin the pointer is over
  const [heatmapOn, setHeatmapOn] = useState(sv.heatmapOn ?? !!initial.heatmapOn)
  const [maxMapOn, setMaxMapOn] = useState(sv.maxMapOn ?? !!initial.maxMapOn)   // color the stations by the value with the most pins in range
  const [layout, setLayout] = useState(sv.layout ?? 'geographic')
  const [down, setDown] = useState(() => copy(sv.down ?? []))     // stations taken out of service by a click (station ids)
  const [downOpen, setDownOpen] = useState(sv.downOpen ?? false)
  const [downHover, setDownHover] = useState(null)       // a station of the list of stations down, while the pointer is over it
  const [downLinks, setDownLinks] = useState(() => copy(sv.downLinks ?? []))   // links taken out by a click: "a-b-1" transit, "a-b-0" walking (station ids)
  const [linksDownOpen, setLinksDownOpen] = useState(sv.linksDownOpen ?? false)
  const [communitiesOpen, setCommunitiesOpen] = useState(sv.communitiesOpen ?? false)       // the list of communities
  const [communityPinsOpen, setCommunityPinsOpen] = useState(sv.communityPinsOpen ?? null)     // the community whose pin breakdown is open
  const [heldCommunities, setHeldCommunities] = useState(sv.heldCommunities ?? null)   // communities kept as they were when links were put back
  const [communitiesShown, setCommunitiesShown] = useState(sv.communitiesShown ?? false)   // outline the communities on the graph
  const [downLinkHover, setDownLinkHover] = useState(null)       // a link of the list of links down, while the pointer is over it
  const [hovered, setHovered] = useState(null)        // shown while the pointer is over a station
  const [hoverLink, setHoverLink] = useState(null)
  const [fitK, setFitK] = useState(sv.fitK ?? 1)                        // the zoom the force layout was fitted at
  const [forceFitted, setForceFitted] = useState(sv.forceFitted ?? false)    // the force layout has been placed in view
  const [forcePos, setForcePos] = useState(sv.forcePos ?? {})        // { id: [x, y] } while the force layout runs
  const [view, setView] = useState(sv.view ?? { tx: 0, ty: 0, k: 1 })
  const svgRef = useRef(null)
  const panelRef = useRef(null)
  const drag = useRef(null)
  const sim = useRef(null)
  const simNodes = useRef(new Map(Object.entries(sv.forcePos ?? {}).map(([id, [x, y]]) => [id, { id, x, y }])))   // id -> d3 node; kept across rebuilds so toggles do not jolt the layout
  const fitted = useRef(!!sv.forceFitted)
  const restored = useRef(!!sv.forceFitted && sv.layout === 'force')   // the force layout comes back where it was: settle gently

  // Station ids do not change with the lines or the outages (every station stays a node), so the
  // stop nodes of a station can be read off the full network
  const allStops = useMemo(() => buildNetworkModel({ lineData, stopData }).stops, [lineData, stopData])
  const downStops = useMemo(() => new Set([...down].flatMap(id => (allStops[id] || []).map(s => s.id))), [down, allStops])

  // Links that are down: a transit link cuts every line between its two stations; a walking link
  // is a pair of stations no hub may join
  const downHops = useMemo(() => hopsOf(lineData, allStops, new Set([...downLinks].filter(k => k.endsWith('-1')))), [lineData, allStops, downLinks])
  const downWalks = useMemo(() => new Set([...downLinks].filter(k => k.endsWith('-0')).map(k => k.slice(0, -2))), [downLinks])
  const unlinked = useMemo(() => [...downWalks].flatMap(k => {
    const [a, b] = k.split('-')
    return (allStops[a] || []).flatMap(x => (allStops[b] || []).map(y => [x.id, y.id]))
  }), [downWalks, allStops])

  const hubs = useMemo(
    () => hubsOn ? computeHubs({ lineData, stopData, hubMin, disabledLines, downStops, downHops, unlinked }) : [],
    [hubsOn, lineData, stopData, hubMin, disabledLines, downStops, downHops, unlinked])
  const model = useMemo(
    () => buildNetworkModel({ lineData, stopData, hubs, disabledLines, downStops, downHops, downWalks }),
    [lineData, stopData, hubs, disabledLines, downStops, downHops, downWalks])
  // The pin counts and the walking reach, for this view's own lines, hubs and outages
  const heat = useMemo(() => {
    const result = networkMetrics({ rawData, inputs: metrics, view: { disabledLines, downStops, downHops, unlinked, hubsOn, hubMin } })
    const own = result?.[mode === 'transmission' ? 'transmission' : 'transportation']
    if (!own) return appHeat
    // The value of the Breakdown Metric with the most pins in range of each stop
    const top = leadingValues(result, mode === 'transmission' ? 'transmission' : 'transportation', metrics.places, stopData, metrics.breakdown?.key ?? null, metrics.breakdown?.colors ?? null)
    // The pins in range of each stop, for the pins of a community
    const stopPins = {}
    for (const stopId of Object.keys(own.stopRadius || {})) {
      stopPins[stopId] = placesAtStop(result, mode === 'transmission' ? 'transmission' : 'transportation', metrics.places, stopId, stopData[stopId]?.coords)
    }
    return { stopCounts: own.stopCounts, maxPerStop: own.maxPerStop, stopRadius: own.stopRadius, top, stopPins }
  }, [rawData, stopData, metrics, disabledLines, downStops, downHops, unlinked, hubsOn, hubMin, mode, appHeat])
  const lngLat = useMemo(() => stationPositions(model.stops, stopData), [model.stops, stopData])
  const projected = useMemo(() => project(lngLat), [lngLat])
  const points = projected.points
  const [hubAdjusting, setHubAdjusting] = useState(false)   // the hub size slider is in use: show the hubs

  // Remember the panel as it is, for when it is opened again
  useEffect(() => {
    remembered = {
      disabledLines, hubsOn, hubMin, linkWeights, transmissionOn, betweennessOn, linkBetweennessOn, linksOpen, degreeListOpen,
      degreesOpen, originsOpen, downOpen, linksDownOpen, communitiesOpen, communityPinsOpen, communitiesShown, heatmapOn, maxMapOn,
      heldCommunities, layout, down, downLinks, fitK, forceFitted, forcePos, view,
    }
  }, [disabledLines, hubsOn, hubMin, linkWeights, transmissionOn, betweennessOn, linkBetweennessOn, linksOpen, degreeListOpen,
    degreesOpen, originsOpen, downOpen, linksDownOpen, communitiesOpen, communityPinsOpen, communitiesShown, heatmapOn, maxMapOn,
    heldCommunities, layout, down, downLinks, fitK, forceFitted, forcePos, view])

  const { degree, maxMin } = useMemo(() => {
    const degree = {}
    const minutes = []
    for (const [a, b, m, method] of model.links) {
      degree[a] = (degree[a] || 0) + 1; degree[b] = (degree[b] || 0) + 1
      if (method === 1) minutes.push(m)
    }
    minutes.sort((x, y) => x - y)
    return { degree, maxMin: Math.max(1, minutes[Math.floor(minutes.length * 0.95)] || 1) }
  }, [model.links])
  // The pairs of stations whose link has been taken out, and whether a walk now stands in for the ride
  const downPairs = useMemo(() => {
    const walking = new Set(model.links.filter(l => l[3] === 0).map(l => `${l[0]}-${l[1]}`))
    const pairs = new Map()
    for (const key of downLinks) {
      const [a, b] = key.split('-')
      if (!pairs.has(`${a}-${b}`)) pairs.set(`${a}-${b}`, { pair: `${a}-${b}`, a, b, walking: walking.has(`${a}-${b}`) })
    }
    return [...pairs.values()]
  }, [downLinks, model.links])
  const inService = useMemo(() => Object.keys(model.stops).filter(id => !down.has(id)), [model.stops, down])
  const disconnected = inService.filter(id => !degree[id]).length
  // Communities: the groups of stations that links still join, two stations or more, largest first
  // (a station nothing joins is counted as disconnected instead)
  const communities = useMemo(() => {
    const parent = new Map(inService.map(id => [id, id]))
    const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x) } return x }
    for (const [a, b] of model.links) {
      const ra = parent.has(String(a)) && parent.has(String(b)) ? find(String(a)) : null
      if (ra !== null) { const rb = find(String(b)); if (ra !== rb) parent.set(ra, rb) }
    }
    const groups = new Map()
    for (const id of inService) { if (!degree[id]) continue; const r = find(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id) }
    return [...groups.values()].filter(g => g.length > 1).sort((x, y) => y.length - x.length || Number(x[0]) - Number(y[0]))
  }, [inService, model.links, degree])
  const averageDegree = inService.length ? inService.reduce((sum, id) => sum + (degree[id] || 0), 0) / inService.length : 0
  // Betweenness of every station and every link, once asked for: by travel time, over the lines switched on
  const scores = useMemo(() => betweennessOn || linkBetweennessOn
    ? betweennessScores(Object.keys(model.stops).map(Number), model.links.map(e => [e[0], e[1], Math.max(e[2], 1e-6)]))
    : null, [betweennessOn, linkBetweennessOn, model])
  const between = betweennessOn ? scores?.nodes : null
  const linkBetween = useMemo(() => linkBetweennessOn && scores
    ? Object.fromEntries(model.links.map((e, i) => [`${e[0]}-${e[1]}-${e[3]}`, scores.links[i]]))
    : null, [linkBetweennessOn, scores, model.links])
  const linkBetweenMax = linkBetween ? Math.max(1e-9, ...Object.values(linkBetween)) : 1
  const betweenMax = between ? Math.max(1e-9, ...Object.values(between)) : 1
  // How many stations have each degree (number of links), lowest first
  const degreeRows = useMemo(() => {
    const counts = new Map()
    for (const id of inService) counts.set(degree[id] || 0, (counts.get(degree[id] || 0) || 0) + 1)
    return [...counts.entries()].sort((a, b) => a[0] - b[0])
  }, [inService, degree])

  // Lines serving each station, from every line in the data (a line switched off here still serves it)
  const linesOf = useMemo(() => {
    const byStop = {}
    for (const [ref, line] of Object.entries(lineData || {})) {
      for (const entries of Object.values(line.directions || {})) for (const { id } of entries) (byStop[id] ||= new Set()).add(ref)
    }
    return Object.fromEntries(Object.entries(model.stops).map(([sid, list]) =>
      [sid, [...new Set(list.flatMap(s => [...(byStop[s.id] || [])]))].sort(compareLines)]))
  }, [lineData, model.stops])

  // Pins in range per station: the busiest of its platforms (the platforms' circles overlap, so
  // adding them up would count a pin twice)
  const pinsOf = useMemo(() => Object.fromEntries(Object.entries(model.stops).map(([sid, list]) => {
    const per = list.map(s => heat?.stopCounts?.[s.id] || 0)
    return [sid, { best: Math.max(0, ...per), per }]
  })), [model.stops, heat])
  const heatMax = Math.max(1, heat?.maxPerStop || 0)
  // Max-Map: each station takes the leading value at its busiest platform (the platforms' circles overlap)
  const maxOf = useMemo(() => Object.fromEntries(Object.entries(model.stops).map(([sid, list]) => {
    let best = null
    for (const s of list) { const t = heat?.top?.[s.id]; if (t && (!best || t.total > best.total)) best = t }
    return [sid, best]
  })), [model.stops, heat])
  // Walking reach of a station: the largest of its platforms' circles
  const reachOf = useMemo(() => Object.fromEntries(Object.entries(model.stops).map(([sid, list]) =>
    [sid, Math.max(0, ...list.map(s => heat?.stopRadius?.[s.id] || 0))])), [model.stops, heat])
  const reachMax = Math.max(1, ...Object.values(reachOf))

  // Force layout: a simulation that starts from the geographic positions, so switching
  // layouts and toggling lines move the stations from where they are, not from scratch
  useEffect(() => {
    if (layout !== 'force') return
    const nodes = Object.keys(model.stops).map(id => {
      let n = simNodes.current.get(id)
      if (!n) { const [x, y] = points[id] || [W / 2, H / 2]; n = { id, x, y }; simNodes.current.set(id, n) }
      n.fx = n.fy = null
      return n
    })
    const byId = new Map(nodes.map(n => [n.id, n]))
    const links = model.links.map(([a, b]) => ({ source: byId.get(String(a)) ?? byId.get(a), target: byId.get(String(b)) ?? byId.get(b) }))
    const s = forceSimulation(nodes)
      .force('charge', forceManyBody().strength(FORCE.charge))
      .force('link', forceLink(links).distance(FORCE.distance).strength(FORCE.linkStrength))
      .force('collide', forceCollide(FORCE.collide))
      .force('x', forceX(W / 2).strength(FORCE.center))
      .force('y', forceY(H / 2).strength(FORCE.center))
      .alpha(restored.current ? 0.02 : 1).alphaDecay(0.02)
    s.stop(); if (!restored.current) s.tick(150)
    restored.current = false                       // settle most of the way before anything is drawn
    sim.current = s
    let frame = 0
    const publish = () => {
      frame = 0
      setForcePos(Object.fromEntries(nodes.map(n => [n.id, [n.x, n.y]])))
      if (!fitted.current) {
        fitted.current = true
        const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y)
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
        const k = Math.min(60, Math.max(0.05, Math.min((W - 2 * PAD) / Math.max(1, x1 - x0), (H - 2 * PAD) / Math.max(1, y1 - y0))))
        setView({ k, tx: W / 2 - k * (x0 + x1) / 2, ty: H / 2 - k * (y0 + y1) / 2 })
        setFitK(k)
        setForceFitted(true)
      }
    }
    s.on('tick', () => { if (!frame) frame = requestAnimationFrame(publish) })
    s.alpha(0.6).restart()
    return () => { s.stop(); if (frame) cancelAnimationFrame(frame); sim.current = null }
  }, [layout, model, points])

  const pos = useMemo(() => layout === 'force' ? { ...points, ...forcePos } : points, [layout, points, forcePos])

  // With Communities off the graph groups the stations by district instead
  const districtGroups = useMemo(() => {
    if (communitiesShown) return []
    const districtOf = createDistrictLookup(metrics?.districts || [])
    const names = Object.fromEntries((metrics?.districts || []).map(f => [f.properties.districtNum, f.properties.districtName]))
    const byDistrict = {}
    for (const [id, c] of Object.entries(lngLat)) {
      const d = districtOf(c)
      if (d) (byDistrict[d] ||= []).push(id)
    }
    return Object.entries(byDistrict).sort((a, b) => Number(a[0]) - Number(b[0])).map(([n, ids]) => ({ n: Number(n), ids, name: names[n] || '' }))
  }, [communitiesShown, lngLat, metrics])
  // The groups listed and outlined: the communities, or with Communities off the districts
  const groupList = useMemo(() => communitiesShown ? (heldCommunities ?? communities).map((ids, i) => ({ n: i + 1, ids, name: '' })) : districtGroups, [communitiesShown, communities, heldCommunities, districtGroups])

  // Each community with its color and the pins in range of any of its stations, split by the Breakdown Metric
  // With Transmission on, the stations of a group are counted as those with access: reached by the walk from
  // the origin, or (with Heatmap or Max-Map on) with at least one pin in range
  const accessKind = mode === 'transmission' && transmissionOn ? (heatmapOn || maxMapOn ? 'pin' : 'reach') : null
  const communityRows = useMemo(() => !communitiesOpen ? [] : groupList.map(g => {
    const { ids } = g
    const pinSet = new Set()
    for (const id of ids) for (const s of model.stops[id] || []) for (const p of heat?.stopPins?.[s.id] || []) pinSet.add(p)
    const pins = [...pinSet]
    const inside = new Set(ids.map(Number))
    const own = model.links.filter(e => inside.has(e[0]) && inside.has(e[1]))
    const weight = own.length ? own.reduce((a, e) => a + e[2], 0) / own.length : 0
    const stationCount = accessKind === 'pin' ? ids.filter(id => (pinsOf[id]?.best || 0) > 0).length
      : accessKind === 'reach' ? ids.filter(id => (reachOf[id] || 0) > 0).length : ids.length
    return { n: g.n, tag: communitiesShown ? letters(g.n) : String(g.n), ids, stationCount, name: g.name, weight, color: COMMUNITY_COLORS[(g.n - 1) % COMMUNITY_COLORS.length], pins,
      rows: communityPinsOpen === g.n ? breakdownRows(metrics?.places || [], pins, metrics?.breakdown?.key ?? null, metrics?.breakdown?.colors ?? null) : [] }
  }), [communitiesOpen, communitiesShown, groupList, model.stops, model.links, heat, communityPinsOpen, metrics, accessKind, pinsOf, reachOf])

  const communityShapes = useMemo(() => {
    return groupList.map(g => {
      const pts = g.ids.filter(id => pos[id]).map(id => pos[id])
      if (!pts.length) return null
      const h = hull(pts)
      const d = h.length === 1 ? `M${h[0][0]} ${h[0][1]}L${h[0][0]} ${h[0][1]}` : `M${h.map(q => q.join(' ')).join('L')}Z`
      return { n: g.n, tag: communitiesShown ? letters(g.n) : String(g.n), color: COMMUNITY_COLORS[(g.n - 1) % COMMUNITY_COLORS.length], d, top: h.reduce((a, q) => q[1] < a[1] ? q : a, h[0]) }
    }).filter(Boolean)
  }, [groupList, communitiesShown, pos])

  // The hubs as circles, while the hub size is being set: at the map size in the geographic
  // layout (a degree of latitude is 111,320 m), around the member stations in the force layout
  const hubCircles = useMemo(() => {
    if (!hubAdjusting || !hubsOn) return []
    const stationOfStop = new Map(Object.entries(allStops).flatMap(([sid, list]) => list.map(s => [s.id, sid])))
    return hubs.map(h => {
      const ids = [...new Set(h.nodeIds.map(id => stationOfStop.get(id)).filter(id => id && pos[id]))]
      if (!ids.length) return null
      const cx = ids.reduce((a, id) => a + pos[id][0], 0) / ids.length, cy = ids.reduce((a, id) => a + pos[id][1], 0) / ids.length
      const r = layout === 'force'
        ? Math.max(12, ...ids.map(id => Math.hypot(pos[id][0] - cx, pos[id][1] - cy))) + 8
        : h.radiusM * projected.scale / 111320
      return { id: h.id, cx, cy, r }
    }).filter(Boolean)
  }, [hubAdjusting, hubsOn, hubs, allStops, pos, layout, projected.scale])

  // Wheel zooms around the pointer. It needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = e => {
      e.preventDefault()
      const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
      setView(v => {
        const k = Math.min(60, Math.max(0.05, v.k * Math.exp(-e.deltaY * 0.0015)))
        return { k, tx: at.x - (at.x - v.tx) * (k / v.k), ty: at.y - (at.y - v.ty) * (k / v.k) }
      })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [])

  // The svg captures the pointer so a drag keeps working outside it, and a captured pointer sends
  // its click to the svg, not the station under it. So the station is read here, on pointer down,
  // and a press that barely moved counts as a click on it.
  const onPointerDown = e => {
    const id = e.target.dataset?.nid || null
    const eid = id ? null : e.target.dataset?.eid || null
    drag.current = { x: e.clientX, y: e.clientY, moved: 0, id, eid, grab: layout === 'force' && id }
    if (drag.current.grab) sim.current?.alphaTarget(0.3).restart()
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = e => {
    const d = drag.current
    if (!d) return
    d.moved += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y)
    d.x = e.clientX; d.y = e.clientY
    if (d.grab) {
      // A station dragged in the force layout follows the pointer; the rest relax around it
      const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(svgRef.current.getScreenCTM().inverse())
      const n = simNodes.current.get(d.grab)
      if (n) { n.fx = (at.x - view.tx) / view.k; n.fy = (at.y - view.ty) / view.k }
      return
    }
    const s = svgRef.current.getScreenCTM().a
    const dx = e.movementX / s, dy = e.movementY / s
    setView(v => ({ ...v, tx: v.tx + dx, ty: v.ty + dy }))
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.grab) {
      sim.current?.alphaTarget(0)
      const n = simNodes.current.get(d.grab)
      if (n) { n.fx = null; n.fy = null }
    }
    if (d.moved < 5 && d.id) setDown(set => { const next = new Set(set); if (next.has(d.id)) next.delete(d.id); else next.add(d.id); return next })
    if (d.moved < 5 && d.eid) cycleLink(d.eid)
  }
  // A click on a link steps it along: ride, then the walk that replaces it (when Transit Hubs puts
  // one there), then removed, then the ride again. A live link takes the next step down; a removed
  // one is restored whole.
  const cycleLink = key => {
    const [a, b] = key.split('-')
    const live = model.links.some(l => linkKey(l) === key)
    setDownLinks(set => {
      const next = new Set(set)
      if (live) next.add(key)
      else { next.delete(`${a}-${b}-1`); next.delete(`${a}-${b}-0`) }
      return next
    })
  }
  const chooseLayout = next => { if (next !== layout) { fitted.current = false; setForceFitted(false); setFitK(1); setView({ tx: 0, ty: 0, k: 1 }); setLayout(next) } }

  // Save an svg or html image as a png download, on a white background, at 2x
  const savePng = (src, width, height, name) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = width * 2; canvas.height = height * 2
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(blob => {
        if (!blob) return
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url; a.download = name; a.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }, 'image/png')
    }
    img.src = src
  }
  const svgUrl = markup => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup)

  // The graph as it is drawn now: the svg, with its inline styles
  const captureGraph = () => {
    const svg = svgRef.current
    if (!svg) return
    const copy = svg.cloneNode(true)
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.setAttribute('width', W); copy.setAttribute('height', H)
    savePng(svgUrl(new XMLSerializer().serializeToString(copy)), W, H, 'wiener-network-graph.png')
  }

  // The whole panel, not just the part in view: settings, legend and origins (when open).
  // A page cannot be photographed, so the panel is copied with every computed style written
  // into it and drawn as an svg picture.
  const capturePanel = () => {
    const el = panelRef.current
    if (!el) return
    const width = el.clientWidth, height = el.scrollHeight
    const clone = el.cloneNode(true)
    const from = [el, ...el.querySelectorAll('*')], to = [clone, ...clone.querySelectorAll('*')]
    from.forEach((node, i) => {
      const cs = getComputedStyle(node)
      to[i].setAttribute('style', Array.from(cs).map(prop => `${prop}:${cs.getPropertyValue(prop)}`).join(';'))
    })
    clone.querySelectorAll('.network-capture-row, .info-tip-box').forEach(n => n.remove())
    clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
    clone.style.overflow = 'visible'; clone.style.height = `${height}px`; clone.style.maxHeight = 'none'
    clone.style.width = `${width}px`; clone.style.background = '#fff'
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`
    savePng(svgUrl(markup), width, height, 'wiener-network-panel.png')
  }

  const toggleHubs = () => {
    if (!hubsOn && hubMin === 0) setHubMin(HUB_DEFAULT_MIN)
    setHubsOn(v => !v)
  }
  const changeHubMin = value => { setHubMin(value); if (value === 0) setHubsOn(false) }

  const { k, tx, ty } = view
  const inView = ([x, y]) => x * k + tx > -20 && x * k + tx < W + 20 && y * k + ty > -20 && y * k + ty < H + 20
  // Nodes keep a steady size on screen as the drawing is zoomed. The force layout is fitted
  // zoomed out, so its size is measured from that fitted view, not from zoom 1, and drawn 20% larger.
  const unit = (layout === 'force' ? 1.2 : 1) / Math.sqrt(k * (layout === 'force' ? fitK : 1))
  const showLinkLabels = (linkWeights || linkBetween) && k >= 3
  const nameOf = id => model.stops[id]?.[0]?.name
  const shown = hovered && pos[hovered] ? hovered : null      // the station the pointer is over
  // In transmission mode the transmission toggle gates both the purple and the heatmap
  const heatOn = heatmapOn && (mode !== 'transmission' || transmissionOn) && !betweennessOn
  const maxOn = maxMapOn && (mode !== 'transmission' || transmissionOn) && !betweennessOn
  const greyLinks = heatOn || maxOn      // the nodes carry the heatmap color then
  // The station closest to each origin, and how far
  const closest = useMemo(() => {
    const at = stationPositions(model.stops, stopData)
    return Object.fromEntries((transmission?.origins || []).map(o => {
      let best = null, bestD = Infinity
      for (const [sid, p] of Object.entries(at)) { if (down.has(sid)) continue; const d = distanceM(o.coords, p); if (d < bestD) { bestD = d; best = sid } }
      return [o.id, best && { id: best, metres: bestD }]
    }))
  }, [model.stops, stopData, transmission, down])
  // In- and out-degree of each station: which way the transmission spreads from the origin(s)
  const flow = useMemo(() => {
    const sources = Object.values(closest).filter(Boolean).map(c => ({ id: Number(c.id), minutes: walkMinutes(c.metres) }))
    return flowDegrees(Object.keys(model.stops).map(Number), model.links, sources)
  }, [closest, model])
  // Links in drawing order: the busiest last, so they stay on top
  const drawnLinks = useMemo(() => linkBetween
    ? [...model.links].sort((x, y) => (linkBetween[linkKey(x)] || 0) - (linkBetween[linkKey(y)] || 0))
    : model.links, [model.links, linkBetween])
  const activeDegree = degreeHover ?? degreeHeld   // hovering previews; a click holds
  const ringed = originHover && closest[originHover]?.id

  const purpleOn = mode === 'transmission' && transmissionOn && !heatOn && !maxOn && !betweennessOn
  const nodeFill = id => betweennessOn ? blue(Math.sqrt((between?.[id] || 0) / betweenMax)) : heatOn ? heatmapColor(heatNorm(pinsOf[id]?.best || 0, heatMax))
    : maxOn ? (maxOf[id]?.color || '#fff')
    : purpleOn ? (reachOf[id] > 0 ? purple(0.15 + 0.85 * reachOf[id] / reachMax) : '#fff') : '#fff'

  // The summary of a station: lines, pins in range, neighbours
  const summary = shown && (() => {
    const near = model.links.filter(e => e[0] === +shown || e[1] === +shown)
      .map(([a, b, m, method]) => ({ id: String(a) === shown ? b : a, m, method }))
      .sort((x, y) => x.m - y.m || String(nameOf(x.id)).localeCompare(String(nameOf(y.id))))
    return { near, lines: linesOf[shown] || [], pins: pinsOf[shown] || { best: 0, per: [] }, platforms: model.stops[shown].length }
  })()

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox network-lightbox">
        <div className="network-canvas">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" className="network-svg"
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
            <g transform={`translate(${tx},${ty}) scale(${k})`} opacity={layout === 'force' && !forceFitted ? 0 : 1}>
              {communityShapes.map(c => (
                <g key={`community-${c.n}`} style={{ pointerEvents: 'none' }} strokeLinejoin="round" strokeLinecap="round">
                  <path d={c.d} fill={c.color} stroke={c.color} strokeWidth={26 * unit + 3 / k} />
                  <path d={c.d} fill="#fff" stroke="#fff" strokeWidth={26 * unit} />
                  <path d={c.d} fill={c.color} fillOpacity={0.12} stroke={c.color} strokeOpacity={0.12} strokeWidth={26 * unit} />
                </g>
              ))}
              {hubCircles.map(c => (
                <circle key={`hub-${c.id}`} cx={c.cx} cy={c.cy} r={c.r} fill="rgba(99,102,241,0.12)" stroke="#6366f1"
                  strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
              ))}
              {/* Links taken out: drawn faint, and still there to click and restore. One per pair of
                  stations, and none where a link (a walk in place of the ride) now joins them. */}
              {downPairs.filter(d => !d.walking && !model.links.some(l => l[0] === Number(d.a) && l[1] === Number(d.b))).map(d => {
                const p = pos[d.a], q = pos[d.b]
                if (!p || !q) return null
                const marked = downLinkHover === d.pair
                const key = downLinks.has(`${d.pair}-0`) ? `${d.pair}-0` : `${d.pair}-1`
                return (
                  <g key={`down-${d.pair}`}>
                    <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} vectorEffect="non-scaling-stroke"
                      stroke="#ef4444" strokeWidth={marked ? 4 : 3} strokeDasharray="1 6" strokeLinecap="round"
                      opacity={marked ? 1 : 0.75} style={{ pointerEvents: 'none' }} />
                    <line data-eid={key} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} vectorEffect="non-scaling-stroke"
                      stroke="transparent" strokeWidth={10} style={{ cursor: 'pointer' }}
                      onPointerEnter={() => setHoverLink([Number(d.a), Number(d.b), null, Number(key.slice(-1))])}
                      onPointerLeave={() => setHoverLink(e => e && e[0] === Number(d.a) && e[1] === Number(d.b) ? null : e)} />
                  </g>
                )
              })}
              {drawnLinks.map(link => {
                const [a, b, m, method] = link
                const p = pos[a], q = pos[b]
                const hot = shown && (String(a) === shown || String(b) === shown)
                const listed = downLinkHover === `${a}-${b}`
                const share = linkBetween ? linkShare(linkBetween[linkKey(link)] || 0, linkBetweenMax) : 0
                return (
                  <g key={linkKey(link)}>
                    <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} vectorEffect="non-scaling-stroke"
                      stroke={listed ? '#dc2626' : hot ? '#1e293b' : linkBetween ? linkBlue(share) : linkWeights ? weightColor(Math.min(1, m / maxMin), greyLinks) : method === 0 ? WALK_LINK : PLAIN_LINK}
                      strokeWidth={hot || listed ? 3.6 : linkBetween ? 1.8 + 4.2 * share : 2.4} strokeDasharray={method === 0 ? '5 4' : undefined} opacity={shown && !hot ? 0.35 : 0.9}
                      style={{ pointerEvents: 'none' }} />
                    {/* A wider invisible line to hover and click: the drawn one is too thin to hit */}
                    <line data-eid={linkKey(link)} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} vectorEffect="non-scaling-stroke"
                      stroke="transparent" strokeWidth={10} style={{ cursor: 'pointer' }}
                      onPointerEnter={() => setHoverLink(link)} onPointerLeave={() => setHoverLink(e => e && linkKey(e) === linkKey(link) ? null : e)} />
                    {showLinkLabels && inView([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) && (
                      <text x={(p[0] + q[0]) / 2} y={(p[1] + q[1]) / 2} fontSize={10 / k} textAnchor="middle" fill="#334155"
                        style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 2.5 / k, pointerEvents: 'none' }}>{linkBetween ? num(linkBetween[linkKey(link)] || 0) : m}</text>
                    )}
                  </g>
                )
              })}
              {Object.keys(model.stops).map(id => {
                const [x, y] = pos[id]
                const on = id === shown
                const isDown = down.has(id)
                const r = (on ? 6 : 4) * unit
                const marked = activeDegree !== null && !isDown && (degree[id] || 0) === activeDegree
                return (
                  <g key={id}>
                    <circle cx={x} cy={y} r={r}
                      fill={isDown ? '#fee2e2' : nodeFill(id)}
                      stroke={isDown ? '#dc2626' : marked ? '#6366f1' : NODE_STROKE}
                      strokeWidth={((on ? 2.2 : 1.5) + (marked ? 1.5 : 0)) / k}
                      opacity={activeDegree !== null && !marked ? 0.15 : isDown || degree[id] ? 1 : 0.6}
                      style={{ pointerEvents: 'none' }} />
                    {isDown && (
                      <path d={`M${x - r * 0.55} ${y - r * 0.55}L${x + r * 0.55} ${y + r * 0.55}M${x + r * 0.55} ${y - r * 0.55}L${x - r * 0.55} ${y + r * 0.55}`}
                        stroke="#dc2626" strokeWidth={2 / k} strokeLinecap="round" style={{ pointerEvents: 'none' }} />
                    )}
                    {/* A larger invisible circle to hover and click: the drawn one is small */}
                    <circle data-nid={id} cx={x} cy={y} r={9 * unit} fill="transparent"
                      style={{ cursor: layout === 'force' ? 'grab' : 'pointer' }}
                      onPointerEnter={() => setHovered(id)} onPointerLeave={() => setHovered(h => h === id ? null : h)} />
                  </g>
                )
              })}
              {communityShapes.map(c => (
                <g key={`community-label-${c.n}`} style={{ pointerEvents: 'none' }}>
                  <circle cx={c.top[0]} cy={c.top[1] - 13 * unit} r={7 * unit} fill={c.color} stroke="#fff" strokeWidth={1.5 / k} />
                  <text x={c.top[0]} y={c.top[1] - 13 * unit + 3.5 * unit} fontSize={10 * unit} fontWeight="700" textAnchor="middle" fill="#fff">{c.tag}</text>
                </g>
              ))}
              {downHover && pos[downHover] && (
                <g style={{ pointerEvents: 'none' }}>
                  <circle cx={pos[downHover][0]} cy={pos[downHover][1]} r={13 * unit} fill="none" stroke="#dc2626" strokeWidth={3 / k} />
                  <text x={pos[downHover][0] + 14 / k} y={pos[downHover][1] + 4 / k} fontSize={13 / k} fontWeight="700" fill="#b91c1c"
                    style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4 / k }}>{nameOf(downHover)}</text>
                </g>
              )}
              {ringed && pos[ringed] && (
                <g style={{ pointerEvents: 'none' }}>
                  <circle cx={pos[ringed][0]} cy={pos[ringed][1]} r={13 * unit} fill="none" stroke="#6366f1" strokeWidth={3 / k} />
                  <text x={pos[ringed][0] + 14 / k} y={pos[ringed][1] + 4 / k} fontSize={13 / k} fontWeight="700" fill="#4338ca"
                    style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4 / k }}>{nameOf(ringed)}</text>
                </g>
              )}
              {shown && (
                <text x={pos[shown][0] + 11 / k} y={pos[shown][1] - 11 / k} fontSize={14 / k} fontWeight="700" fill="#0f172a"
                  style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4 / k, pointerEvents: 'none' }}>{nameOf(shown)}</text>
              )}
              {hoverLink && pos[hoverLink[0]] && pos[hoverLink[1]] && (() => {
                const mx = (pos[hoverLink[0]][0] + pos[hoverLink[1]][0]) / 2, my = (pos[hoverLink[0]][1] + pos[hoverLink[1]][1]) / 2
                const label = hoverLink[2] === null ? 'Removed: click to restore' : linkBetween ? `Betweenness ${num(linkBetween[linkKey(hoverLink)] || 0, 1)}` : `${hoverLink[2]} min`
                const w = (label.length * 6.5 + 12) / k, h = 20 / k
                return (
                  <g style={{ pointerEvents: 'none' }}>
                    <rect x={mx - w / 2} y={my - h - 6 / k} width={w} height={h} rx={4 / k} fill="#fff" stroke="#1e293b" strokeWidth={1 / k} />
                    <text x={mx} y={my - h / 2 - 6 / k + 4 / k} fontSize={12 / k} fontWeight="600" textAnchor="middle" fill="#0f172a">{label}</text>
                  </g>
                )
              })()}
            </g>
          </svg>
          <div className="network-hint">Scroll to zoom, drag to move{layout === 'force' ? ' (drag a station to pull it)' : ''}, hover a station or link, click one to take it out of service</div>
          {summary && (
            <div className="network-hovercard">
              <div className="network-hovercard-title">
                <b>{nameOf(shown)}</b>
                {down.has(shown) && <span className="network-down-tag">out of service</span>}
              </div>
              <div className="network-picked-lines">
                {summary.lines.map(ref => (
                  <span key={ref} className="lbadge" style={{ background: getLineColor(ref, lineData[ref]?.route_type), opacity: disabledLines.has(ref) ? 0.35 : 1 }}>{ref}</span>
                ))}
              </div>
              <div className="stats-row"><span className="stat-num">{num(summary.near.length)}</span><span className="stat-lbl"> {summary.near.length === 1 ? 'neighbor' : 'neighbors'} (k={summary.near.length})</span></div>
              {mode === 'transmission' && transmissionOn && (
                <>
                  <div className="stats-row">
                    <span className="stat-num">{down.has(shown) ? 0 : flow.inDegree[shown] || 0}</span><span className="stat-lbl"> in-degree</span>
                    <span className="stat-lbl" style={{ margin: '0 4px' }}>&bull;</span>
                    <span className="stat-num">{down.has(shown) ? 0 : flow.outDegree[shown] || 0}</span><span className="stat-lbl"> out-degree</span>
                  </div>
                </>
              )}
              {between && (
                <div className="stats-row"><span className="stat-num">{num(between[shown] || 0, 2)}</span><span className="stat-lbl"> node betweenness</span></div>
              )}
              <div className="stats-row">
                <span className="stat-num">{num(summary.pins.best)}</span><span className="stat-lbl"> pins in range</span>
              </div>
              {summary.near.length > 0 ? (
                <ul className="network-neighbors">
                  {summary.near.slice(0, 6).map(n => (
                    <li key={`${n.id}-${n.method}`}>
                      <span>{nameOf(n.id)}</span>
                      <span>{n.m} min {n.method === 0 ? 'walk' : 'ride'}</span>
                    </li>
                  ))}
                  {summary.near.length > 6 && <li><span>+{summary.near.length - 6} more</span></li>}
                </ul>
              ) : <div className="network-picked-note">{down.has(shown) ? 'Out of service: no link touches it.' : 'Disconnected: no link reaches it with the lines switched on.'}</div>}
              <div className="network-hovercard-hint">{down.has(shown) ? 'Click to restore this station' : 'Click to take this station out of service'}</div>
            </div>
          )}
        </div>

        <div className="network-panel" ref={panelRef}>
          <div className="lightbox-header">
            <span>{mode === 'transmission' ? 'Network - Transmission' : 'Network - Transportation'}</span>
            <button className="lightbox-close" aria-label="Close" onClick={onClose}>&#10005;</button>
          </div>
          <div className="network-picked-note" style={{ marginTop: 0, marginBottom: '8px' }}>
            All metrics here follow {mode === 'transmission' ? 'Transmission' : 'Transportation'} mode and the breakdown metric settings configured in the app.
          </div>

          <div className="sp-label">Layout<InfoTip text={TOOLTIPS.networkLayout} /></div>
          <div className="heatmap-toggle-row" style={{ marginTop: 0 }}>
            <button className={`heatmap-toggle-btn${layout === 'geographic' ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={layout === 'geographic'} onClick={() => chooseLayout('geographic')}>Geographic</button>
            <button className={`heatmap-toggle-btn${layout === 'force' ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={layout === 'force'} onClick={() => chooseLayout('force')}>Force-directed</button>
          </div>

          <div className="sp-label" style={{ marginTop: '10px' }}>Lines<InfoTip text={TOOLTIPS.networkLines} /></div>
          <LineToggles rawData={rawData} disabledLines={disabledLines} setDisabledLines={setDisabledLines} />

          <div className="heatmap-toggle-row" style={{ marginTop: '8px', flexWrap: 'wrap' }}>
            <button className={`heatmap-toggle-btn${hubsOn ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={hubsOn} onClick={toggleHubs}
              title={hubsOn ? 'Remove the walking links' : 'Add walking links between the stations of a hub'}>Transit Hubs</button>
            <button className={`heatmap-toggle-btn${communitiesShown ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={communitiesShown} onClick={() => { setCommunitiesShown(v => !v); setCommunityPinsOpen(null) }}
              title="Outline and number the communities on the graph (off: outline the districts)">Communities</button>
          </div>
          {hubsOn && <HubsControl hubMin={hubMin} onChange={changeHubMin} hubCount={hubs.length} onAdjust={setHubAdjusting} />}

          <div className="sp-label" style={{ marginTop: '10px' }}>Node Settings<InfoTip text={TOOLTIPS.networkSettings} /></div>
          <div className="heatmap-toggle-row" style={{ marginTop: 0, flexWrap: 'wrap' }}>
            {mode === 'transmission' && (
              <button className={`heatmap-toggle-btn${transmissionOn ? ' heatmap-on' : ' heatmap-off'}`}
                aria-pressed={transmissionOn} onClick={() => { setBetweennessOn(false); setTransmissionOn(v => !v) }}
                title="Shade the stations by the walking time left from the origin">Transmission</button>
            )}
            {(mode !== 'transmission' || transmissionOn) && (
              <>
                <button className={`heatmap-toggle-btn${heatmapOn ? ' heatmap-on' : ' heatmap-off'}`}
                  aria-pressed={heatmapOn} onClick={() => { setBetweennessOn(false); setMaxMapOn(false); setHeatmapOn(v => !v) }}
                  title="Color the stations by the pins in range of them, as in the app">Heatmap</button>
                <button className={`heatmap-toggle-btn${maxMapOn ? ' heatmap-on' : ' heatmap-off'}`}
                  aria-pressed={maxMapOn} onClick={() => { setBetweennessOn(false); setHeatmapOn(false); setMaxMapOn(v => !v) }}
                  title="Color the stations by the Breakdown Metric value with the most pins in range">Max-Map</button>
              </>
            )}
            <button className={`heatmap-toggle-btn${betweennessOn ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={betweennessOn}
              onClick={() => {
                if (!betweennessOn) { setTransmissionOn(false); setHeatmapOn(false); setMaxMapOn(false) }
                setBetweennessOn(v => !v)
              }}
              title="Color the stations by how many of the shortest routes between other stations run through them">Node Betweenness</button>
          </div>
          {mode === 'transmission' && (
            <>
              {transmissionOn && (
                <>
                  <div className="network-notice">Uses the app's Transmission Settings ({transmission?.timeBudget} min budget). Change them in the app's side panel, then reopen this view.</div>
                  <div className="sp-label" style={{ marginTop: '6px' }}>Origins<InfoTip text={TOOLTIPS.networkOrigins} /></div>
                  <div className="stats-row pins-in-range-row">
                    <span className="stat-num">{num(transmission?.origins?.length || 0)}</span>
                    <span className="stat-lbl"> {transmission?.origins?.length === 1 ? 'origin' : 'origins'}</span>
                    {(transmission?.origins?.length || 0) > 0 && (
                      <button className="pins-range-toggle" onClick={() => setOriginsOpen(v => !v)} title={originsOpen ? 'Collapse' : 'Expand'}>
                        {originsOpen ? <ChevronCollapse /> : <ChevronExpand />}
                      </button>
                    )}
                  </div>
                  {originsOpen && (
                    <div className="pins-range-breakdown">
                      {transmission.origins.map(o => (
                        <div key={o.id} onPointerLeave={() => setOriginHover(h => h === o.id ? null : h)}>
                          <div className="network-origin" onPointerEnter={() => setOriginHover(o.id)}>
                            <span className="saved-pin-dot" style={{ color: o.color || '#6366f1' }}>&#9679;</span><span>{o.label}</span>
                          </div>
                          {originHover === o.id && closest[o.id] && (
                            <div className="network-origin-note">
                              Closest station: {nameOf(closest[o.id].id)}, {formatMetricDist(closest[o.id].metres)} away
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <div className="sp-label" style={{ marginTop: '10px' }}>Link Settings<InfoTip text={TOOLTIPS.networkLinkSettings} /></div>
          <div className="heatmap-toggle-row" style={{ marginTop: 0, flexWrap: 'wrap' }}>
            <button className={`heatmap-toggle-btn${linkWeights ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={linkWeights} onClick={() => { setLinkBetweennessOn(false); setLinkWeights(v => !v) }}
              title="Color the links by minutes and label them when zoomed in">Link Weights</button>
            <button className={`heatmap-toggle-btn${linkBetweennessOn ? ' heatmap-on' : ' heatmap-off'}`}
              aria-pressed={linkBetweennessOn}
              onClick={() => { if (!linkBetweennessOn) setLinkWeights(false); setLinkBetweennessOn(v => !v) }}
              title="Color the links by how many of the shortest routes between stations run along them">Edge Betweenness</button>
          </div>
          {(hubsOn || downPairs.length > 0) && (
            <div className="network-picked-note">Solid: ride. Dashed: walk. Red dots: removed. Click a link to step it: ride, walk (with Transit Hubs), removed, ride.</div>
          )}

          {linkWeights && (
            <div className="network-scale">
              <div className="network-scale-title">Link weights (minutes)</div>
              <div className="network-scale-bar" style={{ background: `linear-gradient(90deg, ${weightColor(0, greyLinks)}, ${weightColor(0.5, greyLinks)}, ${weightColor(1, greyLinks)})` }} />
              <div className="network-scale-labels"><span>0 min</span><span>{Math.round(maxMin)}+ min</span></div>
            </div>
          )}
          {linkBetween && (
            <div className="network-scale">
              <div className="network-scale-title">Link betweenness</div>
              <div className="network-scale-bar network-scale-bar--ramp" style={{ background: `linear-gradient(90deg, ${linkBlue(0)}, ${linkBlue(0.25)}, ${linkBlue(0.5)}, ${linkBlue(0.75)}, ${linkBlue(1)})` }} />
              <div className="network-scale-labels"><span>0</span><span>{num(linkBetweenMax, 1)}</span></div>
            </div>
          )}
          {heatOn && <HeatScale title="Heatmap (pins in range)" max={heatMax} />}
          {betweennessOn && (
            <div className="network-scale">
              <div className="network-scale-title">Betweenness (square-root scale)</div>
              <div className="network-scale-bar network-scale-bar--ramp" style={{ background: `linear-gradient(90deg, ${blue(0)}, ${blue(0.5)}, ${blue(1)})` }} />
              <div className="network-scale-labels"><span>0</span><span>{num(betweenMax, 1)}</span></div>
            </div>
          )}
          {purpleOn && (
            <div className="network-scale">
              <div className="network-scale-title">Transmission (walking left)</div>
              <div className="network-scale-bar network-scale-bar--ramp" style={{ background: `linear-gradient(90deg, ${purple(0.15)}, ${purple(1)})` }} />
              <div className="network-scale-labels"><span>0 m</span><span>{formatMetricDist(reachMax)}</span></div>
            </div>
          )}

          <div className="sp-label" style={{ marginTop: '12px' }}>Network Summary<InfoTip text={TOOLTIPS.networkStats} /></div>
          <div className="stats-row pins-in-range-row">
            <span className="stat-num">{num(Object.keys(model.stops).length)}</span>
            <span className="stat-lbl"> stations</span>
            <button className="pins-range-toggle" onClick={() => setDegreesOpen(v => !v)} title={degreesOpen ? 'Collapse' : 'Expand'}>
              {degreesOpen ? <ChevronCollapse /> : <ChevronExpand />}
            </button>
          </div>
          {degreesOpen && (
            <div className="pins-range-breakdown">
              <div className="stats-row"><span className="stat-num">{num(disconnected)}</span><span className="stat-lbl"> stations disconnected</span></div>
              <div className="stats-row pins-in-range-row">
                <span className="stat-num" style={down.size ? { color: '#dc2626' } : undefined}>{down.size}</span>
                <span className="stat-lbl"> {down.size === 1 ? 'station down' : 'stations down'}</span>
                <button className="pins-range-toggle" onClick={() => setDownOpen(v => !v)} title={downOpen ? 'Collapse' : 'Expand'}>
                  <span className="network-chevron">{downOpen ? '▾' : '▸'}</span>
                </button>
              </div>
              {downOpen && (
                <div className="pins-range-breakdown" onPointerLeave={() => setDownHover(null)}>
                  {down.size === 0 && <div className="network-picked-note">None. Click a station on the graph to take it out of service.</div>}
                  {[...down].map(id => (
                    <div key={id} className="network-origin network-degree" onPointerEnter={() => setDownHover(id)} onClick={() => { setDownHover(null); setDown(set => { const next = new Set(set); next.delete(id); return next }) }} title="Restore this station">
                      <span>{nameOf(id)}</span>
                      <span style={{ marginLeft: 'auto', color: '#64748b' }}>restore</span>
                    </div>
                  ))}
                  {down.size > 0 && (
                    <div className="heatmap-toggle-row" style={{ marginTop: '6px' }}>
                      <button className="heatmap-toggle-btn heatmap-off" onClick={() => { setDownHover(null); setDown(new Set()) }}>Restore all</button>
                    </div>
                  )}
                </div>
              )}

              <div className="stats-row pins-in-range-row">
                <span className="stat-num">{num(averageDegree, 2)}</span>
                <span className="stat-lbl"> average degree</span>
                <button className="pins-range-toggle" onClick={() => setDegreeListOpen(v => !v)} title={degreeListOpen ? 'Collapse' : 'Expand'}>
                  <span className="network-chevron">{degreeListOpen ? '▾' : '▸'}</span>
                </button>
              </div>
              {degreeListOpen && (
                <div onPointerLeave={() => setDegreeHover(null)}>
                  {degreeRows.map(([d, n]) => (
                    <div key={d} className={`network-origin network-degree${degreeHeld === d ? ' network-origin--held' : ''}`}
                      onPointerEnter={() => setDegreeHover(d)}
                      onClick={() => setDegreeHeld(h => h === d ? null : d)}>
                      <span className="stat-num" style={{ fontSize: '13px' }}>{num(n)}</span>
                      <span className="stat-lbl">{n === 1 ? 'station' : 'stations'}</span>
                      <span style={{ marginLeft: 'auto', fontWeight: 600 }}>k={d}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="stats-row pins-in-range-row">
            <span className="stat-num">{num(model.links.length)}</span>
            <span className="stat-lbl"> links</span>
            <button className="pins-range-toggle" onClick={() => setLinksOpen(v => !v)} title={linksOpen ? 'Collapse' : 'Expand'}>
              {linksOpen ? <ChevronCollapse /> : <ChevronExpand />}
            </button>
          </div>
          {linksOpen && (
            <div className="pins-range-breakdown">
              <div className="stats-row"><span className="stat-num">{num(model.links.filter(e => e[3] === 1).length)}</span><span className="stat-lbl"> transit links</span></div>
              <div className="stats-row"><span className="stat-num">{num(model.links.filter(e => e[3] === 0).length)}</span><span className="stat-lbl"> walking links</span></div>
              <div className="stats-row pins-in-range-row">
                <span className="stat-num" style={downPairs.length ? { color: '#dc2626' } : undefined}>{downPairs.length}</span>
                <span className="stat-lbl"> {downPairs.length === 1 ? 'link down' : 'links down'}</span>
                <button className="pins-range-toggle" onClick={() => setLinksDownOpen(v => !v)} title={linksDownOpen ? 'Collapse' : 'Expand'}>
                  <span className="network-chevron">{linksDownOpen ? '▾' : '▸'}</span>
                </button>
              </div>
              {linksDownOpen && (
                <div className="pins-range-breakdown" onPointerLeave={() => setDownLinkHover(null)}>
                  {downPairs.length === 0 && <div className="network-picked-note">None. Click a link on the graph to take it out of service.</div>}
                  {downPairs.map(d => (
                    <div key={d.pair} className="network-origin network-degree" onPointerEnter={() => setDownLinkHover(d.pair)}
                      onClick={() => { setDownLinkHover(null); setDownLinks(set => { const next = new Set(set); next.delete(`${d.pair}-1`); next.delete(`${d.pair}-0`); return next }) }} title="Restore this link">
                      <span>{nameOf(d.a)} - {nameOf(d.b)} ({d.walking ? 'walking instead' : 'removed'})</span>
                      <span style={{ marginLeft: 'auto', color: '#64748b' }}>restore</span>
                    </div>
                  ))}
                  {downPairs.length > 0 && (
                    <div className="heatmap-toggle-row" style={{ marginTop: '6px' }}>
                      <button className="heatmap-toggle-btn heatmap-off" onClick={() => { setDownLinkHover(null); setDownLinks(new Set()) }}>Restore all</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="sp-label" style={{ marginTop: '12px' }}>{communitiesShown ? 'Community Formation' : 'Districts'}<InfoTip text={communitiesShown ? TOOLTIPS.networkCommunities : TOOLTIPS.networkDistricts} /></div>
          <div className="stats-row pins-in-range-row">
            <span className="stat-num">{num(groupList.length)}</span>
            <span className="stat-lbl"> {communitiesShown ? (groupList.length === 1 ? 'community formed' : 'communities formed') : (groupList.length === 1 ? 'district' : 'districts')}</span>
            <button className="pins-range-toggle" onClick={() => setCommunitiesOpen(v => !v)} title={communitiesOpen ? 'Collapse' : 'Expand'}>
              <span className="network-chevron">{communitiesOpen ? '▾' : '▸'}</span>
            </button>
          </div>
            {communitiesOpen && (
              <div className="pins-range-breakdown">
                {groupList.length === 0 && <div className="network-picked-note">{communitiesShown ? 'No communities: no links join any stations.' : 'No stations in a district.'}</div>}
                {communityRows.map(c => (
                  <div key={c.n} className="dp-district-block">
                    <div className="dp-row" style={{ cursor: 'default' }}>
                      <span style={{ width: 18, height: 18, borderRadius: '50%', background: c.color, color: '#fff', fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{c.tag}</span>
                      <span className="dp-name" style={{ whiteSpace: 'normal' }} title={accessKind === 'pin' ? 'Stations with pin access: at least one pin in range. Average weight: the mean minutes of the links inside the group' : accessKind === 'reach' ? 'Stations with access: reached by the walk from the origin. Average weight: the mean minutes of the links inside the group' : 'Average weight: the mean minutes of the links inside the group'}>{c.name ? `${c.name} \u2022 ` : ''}{num(c.stationCount)} {c.stationCount === 1 ? 'station' : 'stations'}{accessKind === 'pin' ? ' with pin access' : accessKind === 'reach' ? ' with access' : ''} &bull; {num(c.weight, 1)} average weight</span>
                      <button className={'dp-pin-count-btn' + (communityPinsOpen === c.n ? ' open' : '')}
                        onClick={() => setCommunityPinsOpen(v => v === c.n ? null : c.n)}
                        title={communityPinsOpen === c.n ? 'Collapse' : `${c.pins.length} pin${c.pins.length !== 1 ? 's' : ''} in range of this ${communitiesShown ? 'community' : 'district'}`}>
                        <span className="dp-pin-count-num">{num(c.pins.length)}</span>
                        <span className="dp-pin-count-chevron">{communityPinsOpen === c.n ? '▾' : '▸'}</span>
                      </button>
                    </div>
                    {communityPinsOpen === c.n && (
                      <div className="dp-pin-breakdown">
                        <div className="dp-pin-breakdown-total">PINS <span style={{ color: '#334155', fontWeight: 700 }}>{num(c.pins.length)}</span></div>
                        <BreakdownRows key={metrics?.breakdown?.key ?? 'color'} variant="panel" rows={c.rows} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          {communitiesShown && linkBetween && (
            <>
              <div className="stats-row"><span className="stat-num">{num(linkBetweenMax, 1)}</span><span className="stat-lbl"> max betweenness</span></div>
              <div className="heatmap-toggle-row" style={{ marginTop: '2px', marginBottom: '6px' }}>
                <button className="heatmap-toggle-btn heatmap-off" disabled={!model.links.length || !!heldCommunities}
                  title={heldCommunities ? 'Release the hold first' : 'Take out the link with the highest betweenness (the first of them, if several are equal)'}
                  onClick={() => {
                    let best = null
                    for (const e of model.links) if (!best || (linkBetween[linkKey(e)] || 0) > (linkBetween[linkKey(best)] || 0)) best = e
                    if (best) setDownLinks(set => new Set(set).add(linkKey(best)))
                  }}>Next Girvan-Newman</button>
              </div>
            </>
          )}
          {communitiesShown && (
            <div className="heatmap-toggle-row" style={{ marginTop: '2px', marginBottom: '6px', alignItems: 'center' }}>
              <button className="heatmap-toggle-btn heatmap-off" disabled={!heldCommunities && downLinks.size === 0}
                onClick={() => {
                  if (heldCommunities) setHeldCommunities(null)
                  else { setHeldCommunities(communities.map(ids => [...ids])); setDownLinks(new Set()) }
                }}>{heldCommunities ? 'Release Hold' : 'Hold and Reset Links'}</button>
              <InfoTip text={TOOLTIPS.networkHold} />
            </div>
          )}
          <div className="heatmap-toggle-row network-capture-row" style={{ flexWrap: 'wrap', marginTop: '12px' }}>
            <button className="heatmap-toggle-btn heatmap-off" onClick={captureGraph} title="Save the graph as an image"><CameraIcon />Capture Graph</button>
            <button className="heatmap-toggle-btn heatmap-off" onClick={capturePanel} title="Save the whole panel as an image"><CameraIcon />Capture Panel</button>
          </div>
        </div>
      </div>
    </div>
  )
}
