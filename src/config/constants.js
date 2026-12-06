// ── Shared constants ───────────────────────────────────────────────────────────
// Plain values only (no JSX), so the metrics code and the worker can import this.

export const DEFAULT_DEST = { coords: [16.387847, 48.173449], label: 'CEU, Quellenstraße 51, 1100 Wien' }
export { WALK_SPEED_KMH, MAX_RANGE_MIN, MAX_ALIGHT_WALK_MIN, HOME_SNAP_M, walkMetres } from '../metrics/analysis/units.js'

export const PIN_COLORS = [
  { id:'yellow', fill:'#eab308', stroke:'#fcd34d', label:'Yellow' },
  { id:'red',    fill:'#ef4444', stroke:'#fca5a5', label:'Red'    },
  { id:'green',  fill:'#22c55e', stroke:'#86efac', label:'Green'  },
  { id:'blue',   fill:'#3b82f6', stroke:'#93c5fd', label:'Blue'   },
  { id:'purple', fill:'#a855f7', stroke:'#d8b4fe', label:'Purple' },
  { id:'pink',   fill:'#ec4899', stroke:'#f9a8d4', label:'Pink'   },
]

export const DISTRICT_NAMES = {
  '1':'Innere Stadt','2':'Leopoldstadt','3':'Landstraße','4':'Wieden',
  '5':'Margareten','6':'Mariahilf','7':'Neubau','8':'Josefstadt',
  '9':'Alsergrund','10':'Favoriten','11':'Simmering','12':'Meidling',
  '13':'Hietzing','14':'Penzing','15':'Rudolfsheim','16':'Ottakring',
  '17':'Hernals','18':'Währing','19':'Döbling','20':'Brigittenau',
  '21':'Floridsdorf','22':'Donaustadt','23':'Liesing',
}

// Map modes shown in the mode selector.
export const MAP_MODES = {
  MAP: 'MAP',
  TRANSPORTATION: 'TRANSPORTATION',
  TRANSMISSION: 'TRANSMISSION',
}

// Fixed fill opacity for the heatmap-coloured walking circles in Transmission mode.
export const TRANSMISSION_HEATMAP_OPACITY = 0.30

// Transmission heatmap: fill for reachable walking circles that contain no pins.
export const EMPTY_CIRCLE_COLOR = '#bdbdbd'

export const DEFAULT_SENTIMENT = {
  '1':0,'2':0,'3':0,'4':0,'5':0,'6':0,'7':0,'8':0,'9':0,
  '10':0,'11':0,'12':0,'13':0,'14':0,'15':0,'16':0,
  '17':0,'18':0,'19':0,'20':0,'21':0,'22':0,'23':0,
}

export const LINE_COLORS = {
  U1:'#E3000F', U2:'#A862A4', U3:'#EF7C00', U4:'#319F49', U6:'#9D6830', tram:'#C8102E',
}

// Overpass results are grey until saved as pins.
export const QUERY_RESULT_COLOR = '#94a3b8'

// Hubs (Transmission mode): where a rider can change course
export const HUB_DEFAULT_MIN = 5
export const HUB_MAX_MIN = 10
export const HUB_COLOR = '#fdba74'

// Walking circles and stop nodes
export const WALK_COLOR = '#6366f1'

// Color of a line on the map: its own, else the tram red, else grey
export function getLineColor(ref, routeType) {
  if (LINE_COLORS[ref]) return LINE_COLORS[ref]
  if (routeType === 'tram') return LINE_COLORS.tram
  return '#888'
}
