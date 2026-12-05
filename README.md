# Vienna Social Data Map

![Example Map](public/example.webp)

This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Explore it in Map, Transportation or Transmission mode to compare, count and analyze your saved pins.

## Use cases

- **Apartment hunting** - find every neighborhood reachable from your workplace within your commute budget; color-code listings by preference
- **15-minute city analysis** - set a residential address as origin and map which destinations fall within a self-sufficient radius by transit and foot
- **Event dispersal** - approximate the transit corridors attendees use leaving a venue, based on reachable stops at a given time budget
- **Community planning** - overlay OSM points of interest (shops, places of worship, clinics, parks) across selected districts to identify service gaps or clustering

## Modes

### 🗺 Map Mode

The base layer for exploring Vienna. Switch the mode selector to MAP to hide transit overlays and focus on locations and districts.

- **Add pins** - search an address in the top bar and click Save. Pins appear in the left panel where you can rename them, add a link, and color-code by preference. Click a pin name to fly to it; expand the chevron to edit or delete.
- **OSM Overpass** - open the OSM panel from the header, write an Overpass QL query, and results are plotted as markers. Use {{bbox}} for the visible map bounds, or filter by district using the callout. Multiple named queries run in sequence and appear as separate sets in the panel.
- **Import / Export** - Export Session saves your pins and district preferences as JSON. Import restores a previous session; add "integration": "update" to merge rather than replace. See [Exporting](#exporting) for Export Summary.

### 🚊 Transportation Mode

Everything in Map Mode, but with the Wiener Linien U-Bahn and tram network overlaid. Stops appear as markers; clicking one opens a popup with the lines serving that stop and the saved pins within walking range.

- **Walk radius** - use the slider in the left panel to set how far you're willing to walk from a stop. The popup pin count updates live.
- **Station popup** - click any stop to see which lines serve it and how many of your saved pins fall within the walk radius.

### ⭕ Transmission Mode
Everything in Transportation Mode, but with transit distance from your origin at a fixed time budget. The network "transmits" outward from the origin point and shows you exactly how far you can get by taking transit and then walking from the exit stop.

- **Set your origin and time budget** - search an address in the top bar; the nearest stop becomes your departure point. Use the slider to control the total transit + walk time.
- **Reachable circles** - stops within your budget show a walking-radius circle showing how far you can get by transit then walking from the exit stop.
- **Transit Hubs** - turn this on to let the network change lines where it can: stations where lines cross, split or end, or that are a short walk apart. Set the **Transit Hub Size** (0 to 10 min of walking) and the reach continues down the other lines from each hub, never looping back or reusing a line. Click a hub for the time to arrive and the directions each line covers there. The eye button hides the circles while hubs stay on.
- **Multiple Origins** - replaces the origin search with flags on your saved pins. Stops use their nearest flagged origin, and the origins list shows how many pins are in range of each one, split by the Breakdown Metric.

## Using the App

### Legend and Saved Pins

The Legend toggles (Positive / Negative / Neutral) filter which district colorings are visible. The Saved Pins panel has a Filter By control that filters pins by color category or metadata key-value pairs. Each Filter By row has an eye button: switching a row off ignores it exactly as if it were removed, but keeps it in the panel so you can switch it back on and compare what it does. These two controls work together and affect more than just the display:


- **Map, list and counts** - filtered-out pins leave the map, the pin list, the heatmap and every count. Clear All deletes only the pins listed, then clears the Filter by rows (the Breakdown Metric stays as it is).
- **OSM results** - results always stay on the map and in their list. The Legend leaves them out of the in-range counts only. Save All saves every result.
- **Export** - filtered-out pins are not exported, and importing the file will not bring them back. The metadata key selector narrows which fields are written out.
- **Breakdown Metric** - choose Color or a metadata key to split the counts, including Districts, Lines and stop popups.

### Breakdown Metric

The Breakdown Metric dropdown (left panel, under the Legend) splits counts and charts by pin color or by any metadata key. When a metadata key is chosen, saved pins on the map and their dots in the Saved Pins list take the color of their value, matching the colors in the breakdowns and charts. Each pin's own color choice is unchanged and returns when you switch back to Color.

### Heatmap

Toggle the Heatmap button to overlay a density layer derived from your saved pins. Behavior adapts to the active mode:

- **Map Mode** - shows raw pin density across the city; hotter areas have more saved pins.
- **Transportation Mode** - density is weighted by the pins reachable from each stop within your walk radius, surfacing clusters near well-connected stations.
- **Transmission Mode** - only pins inside a reachable walking circle contribute, so the heatmap reflects what's actually transit-accessible within your time budget.

### Districts
Mark districts as preferred (+) or to avoid (-) from the Districts panel. The map shades them green or red. Each district row tracks the number of saved pins located within it. District preferences export with your session and can be used to scope Overpass queries.

### Charts

The bar-chart buttons next to Districts, Lines, and each line open charts of pin counts, split by the Breakdown Metric. A Distribution button turns a chart into a histogram. Every chart can be saved as an image.

### Exporting

The Export button in the header has two views:

- **Export Session** (default) - your pins and district marks as JSON, to restore later with Import.
- **Export Summary** - the app's metrics as one JSON object for analysis elsewhere (a notebook, for example): totals, per-district, per-line and per-station counts, with breakdowns by the metadata keys you choose. You pick which metrics and which metadata keys to include. It is built in the background, and an Inspect data button opens the result for copying.

Every figure, chart and export, and exactly how it is calculated, is documented in [docs/METRICS.md](docs/METRICS.md).

## Setup

### Requirements

- Node.js 20.19 or newer (22.12 or newer on the 22 line), as required by Vite 8
- A Mapbox account (the free tier is enough)

### 1. Get a Mapbox token

Sign up at https://mapbox.com and copy your public token (starts with `pk.`). In the Mapbox dashboard you can restrict it to the URLs you serve the app from.

### 2. Add environment variables

Create a file named `.env` in the project root:

```
VITE_MAPBOX_TOKEN=<your Mapbox public token>
```

| Variable | Purpose |
|---|---|---|
| `VITE_MAPBOX_TOKEN` | yes | Map tiles and address search. Without it the map does not load |
| `VITE_OVERPASS_CH_TOKEN` | no | Adds a private overpass.ch endpoint as the first one tried for OSM queries. The public endpoints are used without it |

Anything starting with `VITE_` is bundled into the browser code, so treat both values as public and restrict them at the provider.

### 3. Install and run

```
npm install
npm run dev
```

### 4. Check your changes

```
npm test        # unit tests (Vitest)
npm run lint    # ESLint
npm run build   # production build into dist/
```

### 5. Deploy to Vercel

```
npm install -g vercel
vercel
# Add VITE_MAPBOX_TOKEN as an environment variable in the Vercel dashboard
```

Or connect your GitHub repo at vercel.com and add the variable there. The app is a static site and needs no server.

## Project layout

```
src/
  App.jsx          Main component: map setup, state and wiring (still large)
  components/      Panels, lightboxes and popups
  metrics/         The calculation core: one engine runs in a Web Worker and
                   feeds every count, chart and export (see docs/METRICS.md)
  utils/           Pure helpers: colors, geometry, formatting, filters, export
  constants.jsx    Shared constants, colors and tooltip text
public/            Data files served to the app (see below)
docs/METRICS.md    Reference for every metric, chart and export
dnds6014/          Course research: notebook, data exports, figures, and the
                   scripts that build the transit data (not part of the app)
```

## Data files in /public

These files provide the regional data behind the map. To fit the app to another region, replace them.

- `stop_data.json` - stop metadata (name, coords, routes, opposite platforms), used for transit routing
- `line_data.json` - line definitions with stop sequences and distances, used for transit routing
- `wiener_linien_stops.geojson` - stop point geometries drawn on the map
- `wiener_linien_lines.geojson` - line path geometries drawn as route overlays (about 7 MB, the largest startup download)
- `vienna_districts.geojson` - the 23 district polygons, shaded by sentiment
- `demo.json` - the demo session offered in the welcome screen
- `example.webp` - the screenshot at the top of this file

`line_stops.json`, `stop_times.json` and `icons.svg` are not used by the app.

### Rebuilding the transit data

The two GeoJSON files are OpenStreetMap exports (Overpass Turbo); the app does not use the Wiener Linien API or GTFS. `scripts/generate_stop_data.ipynb` turns them into `stop_data.json` and `line_data.json` and checks the result before writing it.

- **Run it:** open the notebook and run all cells (Python 3 with `numpy` and `pandas`). It finds the repo root itself and writes `public/stop_data.json`, `public/line_data.json` and `public/wiener_linien_stops.geojson` (the stop dots on the map: patch nodes added, stops no route uses dropped), but only when there are no ERROR findings. Set `WRITE_OUTPUT = False` for a dry run.
- **How stops are assigned:** a stop belongs to a line direction only if the OSM route relation lists it. Order comes from projecting the stops onto the route's track, and direction comes from the relation's `to` terminal.
- **Inputs:** the two GeoJSON files in `public/`, plus `data/transit/osm_node_patch.geojson` and `data/transit/official_stops.json`.
- **`osm_node_patch.geojson`:** stop nodes that routes use but the stops export is missing (it clips Aspern/Seestadt and a few terminals), copied from the OSM API. Remove entries once a fresh export includes them.
- **`official_stops.json`:** stop lists copied from the Wiener Linien barrier-free line pages, used as an independent check, not as a source for the app.
- **Reports:** written to `data/transit/reports/` (checks, comparison with the official lists, diff against the last committed data, and a readable `line_listing.txt`).
- **After a fresh Overpass export:** replace the two GeoJSON files in `public/`, re-run the notebook, and review any WARN rows.

The data files in `data/transit/` are used only by the notebook; the app never loads them.

## Data and attribution

Map data (stops, lines, places of interest) comes from OpenStreetMap contributors and is available under the Open Database License. Map tiles and address search are provided by Mapbox.
