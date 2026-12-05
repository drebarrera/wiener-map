// ── Shared constants ───────────────────────────────────────────────────────────
// Single source for values used by App.jsx and the components.

export const DEFAULT_DEST = { coords: [16.387847, 48.173449], label: 'CEU, Quellenstraße 51, 1100 Wien' }
export { WALK_SPEED_KMH, MAX_RANGE_MIN, MAX_ALIGHT_WALK_MIN, HOME_SNAP_M, walkMetres } from './metrics/units.js'

export const WIEN_LOGO = (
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

export const TOOLTIPS = {
  destination: 'Your origin point for transit analysis. Walking-radius circles appear around every reachable stop within your time budget. Drag the indigo pin on the map to reposition.',
  timeBudget: 'Maximum total travel time from your origin pin to a stop (walk to the line + transit ride). Stops reachable within this budget show a walking-radius circle.',
  legend: 'District shading reflects your preferences from the Districts panel. Green = preferred, red = avoid, grey = neutral. Click a legend entry to filter out the pins in those districts.',
  savedPins: 'Locations saved for comparison. Click a pin name to fly to it. Expand the chevron to rename, add a link, or change color.',
  mode: 'Choose what the map shows. Select Help in the header for details on each mode.',
  breakdown: 'Choose which metric to show on pin counts and graphs.',
  districts: 'Rate districts to shade the map. Counts show saved pins per district.',
  hubs: 'Places where you can change course: lines that cross, split or end, or stops a short walk apart. Hub size is how far you will walk to transfer. Lines running the same stretch together do not make hubs.',
  lines: 'See pin counts and graphs for each U-Bahn and tram line. Lines can be toggled on and off in the legend.',
}
