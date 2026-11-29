# Vienna Social Data Map

![Example Map](public/example.webp)

This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Switch into Transmission mode to analyze transit reach from any origin: every reachable stop within your time budget shows a walking-radius circle, and the panel counts how many of your saved pins fall within range.

## Use cases

- **Apartment hunting** - find every neighborhood reachable from your workplace within your commute budget; color-code listings by preference
- **15-minute city analysis** - set a residential address as origin and map which destinations fall within a self-sufficient radius by transit and foot
- **Event dispersa**l - approximate the transit corridors attendees use leaving a venue, based on reachable stops at a given time budget
- **Community planning** - overlay OSM points of interest (shops, places of worship, clinics, parks) across selected districts to identify service gaps or clustering

## Modes

### 🗺 Map Mode

The base layer for exploring Vienna. Switch the mode selector to MAP to hide transit overlays and focus on locations and districts.

- **Add pins** - search an address in the top bar and click Save. Pins appear in the left panel where you can rename them, add a link, and color-code by preference. Click a pin name to fly to it; expand the chevron to edit or delete.
- **OSM Overpass** - open the OSM panel from the header, write an Overpass QL query, and results are plotted as markers. Use {{bbox}} for the visible map bounds, or filter by district using the callout. Multiple named queries run in sequence and appear as separate sets in the panel.
- **Import / Export** - Export saves your pins and district preferences as JSON. Import restores a previous session; add "integration": "update" to merge rather than replace.

### 🚊 Transportation Mode

Everything in Map Mode, but with the Wiener Linien U-Bahn and tram network overlaid. Stops appear as markers; clicking one opens a popup with the lines serving that stop and the saved pins within walking range.

- **Walk radius** - use the slider in the left panel to set how far you're willing to walk from a stop. The popup pin count updates live.
- **Station popup** - click any stop to see which lines serve it and how many of your saved pins fall within the walk radius.

### ⭕ Transmission Mode
Everything in Transportation Mode, but with transit distance from your origin at a fixed time budget. The network "transmits" outward from the origin point and shows you exactly how far you can get by taking transit and then walking from the exit stop.

- **Set your origin and time budget** - search an address in the top bar; the nearest stop becomes your departure point. Use the slider to control the total transit + walk time.
- **Reachable circles** - stops within your budget show a walking-radius circle showing how far you can get by transit then walking from the exit stop.

## Using the App

### Legend and Saved Pins

The Legend toggles (Positive / Negative / Neutral) filter which district colorings are visible. The Saved Pins panel has a Filter By control that filters pins by color category or metadata key-value pairs. These two controls work together and affect more than just the display:

- **Pin counts** - district pin tallies, stop popup counts, and the Transmission reachable-pin count all reflect only the pins passing the active Filter By rules.
- **Heatmap** - the density layer is recalculated from the filtered pin set, so toggling a filter reshapes the heatmap in real time.
- **Export** - when Filter By rules are active, only the matching pins are included in the exported JSON. The metadata key selector in the Export modal lets you further narrow which fields are written out.

### Heatmap

Toggle the Heatmap button to overlay a density layer derived from your saved pins. Behavior adapts to the active mode:

- **Map Mode** - shows raw pin density across the city; hotter areas have more saved pins.
- **Transportation Mode** - density is weighted by the pins reachable from each stop within your walk radius, surfacing clusters near well-connected stations.
- **Transmission Mode** - only pins inside a reachable walking circle contribute, so the heatmap reflects what's actually transit-accessible within your time budget.

### Districts
Mark districts as preferred (+) or to avoid (-) from the Districts panel. The map shades them green or red. Each district row tracks the number of saved pins located within it. District preferences export with your session and can be used to scope Overpass queries.


## Setup

To set up the app locally, use the below steps.

### 1. Get a Mapbox token
Sign up at https://mapbox.com (free tier is enough).
Copy your public token (starts with `pk.`).

### 2. Add environment variable
```
echo "VITE_MAPBOX_TOKEN=<your variable here>" > .env
# Replace <your variable here> with your Mapbox token and run the above command in the terminal.
```

### 5. Run locally
```
npm install
npm run dev
```

### 6. Deploy to Vercel
```
npm install -g vercel
vercel
# Add VITE_MAPBOX_TOKEN as environment variable in Vercel dashboard
```
Or connect your GitHub repo at vercel.com and add the env var there.

## Data files in /public

The below data data files provide the regional data to generate the map. To fit this application to other regions, change the data in these files.

- `stop_data.json` - stop metadata (name, coords, routes, opposite platforms) - core routing logic
- `line_data.json` - line route definitions with stop sequences and distances - core routing logic
- `wiener_linien_stops.geojson` - stop point geometries rendered on the Mapbox map layer
- `wiener_linien_lines.geojson` - line path geometries rendered as route overlays on the map
- `vienna_districts.geojson` - 25 district polygons rendered and shaded by sentiment
