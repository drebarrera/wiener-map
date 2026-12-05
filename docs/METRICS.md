# Wien Social Data Map: metrics, graphs, exports and how they are calculated

A reference for analysing where different kinds of places sit in Vienna relative to the Wiener Linien U-Bahn and tram network. It covers every figure, chart and export in the app, when each appears, what data it comes from, and which filters and aggregations produce it. The last sections list the assumptions and limits you need to know before drawing conclusions.

Everything here describes the code in `src/metrics/` and the components that display it. The counting engine is `src/metrics/engine.js`, the Transmission trip times come from `src/metrics/routes.js` (one line) and `src/metrics/transmission.js` (changing lines at hubs, found by `src/metrics/hubs.js`), and station logic is in `src/metrics/stations.js`. All counts come from one calculation, so figures on screen, charts and the Export Summary always agree with each other.

---

## 1. Data sources

| Source | What it is | Notes |
|---|---|---|
| **Saved pins** | Places you saved: dropped by address search, saved from OSM results, or imported from an export file | Carry a colour (6 palette colours), a name, an optional link and, for OSM-sourced pins, the OSM tags as metadata |
| **OSM results** | Raw results of an Overpass query, shown in the Query Results list until saved or cleared | Not pins yet. No colour. Metadata is the OSM tags. A result returned by several queries counts once (matched on OSM type + id) |
| **Stops** | 1,098 Wiener Linien stop nodes in `public/stop_data.json` | A stop is one platform node, so the two directions of a station are two stops. (The stop layer on the map has one more node than `stop_data.json`; it has no stop data and plays no part in any count) |
| **Lines** | 34 lines in `public/line_data.json`: U1, U2, U3, U4, U6 and the trams | Buses and regional rail are not included. Each line lists its stops per direction, in order along the track |
| **Districts** | 23 Vienna district polygons | A place is assigned to the first district polygon that contains it. Places outside every polygon count as Neutral and belong to no district row |

**Metadata handling.** Keys are lower-cased. Values are trimmed. An empty value is treated as missing. Missing values appear as **No Value** everywhere (breakdowns, the Filter by value list, exports). Values that differ only in capital letters are merged and shown with their most common spelling. Multi-valued tags such as `turkish;kebab` stay one value and are never split.

**Stop-to-line membership.** Normally from the stop's route list in `stop_data.json`. For the 19 stops with no route list, a stop belongs to every line whose track passes within 2 m of it (23 stop-line pairs in all). These stops are not in the lines' direction lists, so any code that builds stations from the direction lists alone would miss them. The station logic in section 2.5 adds them.

**Station names.** Names in the data files are plain text. A narrow no-break space (U+202F) that used to sit inside three names (`Südtiroler Platz-Hauptbahnhof`, `Ober St. Veit`, `Unter St. Veit, Hummelgasse`) has been replaced with a normal space in `stop_data.json` and `wiener_linien_stops.geojson`. Station names in charts and exports are also normalised on output (NFKC, runs of whitespace collapsed to one space, trimmed), so hand-typed names match.

---

## 2. The shared rules every metric uses

### 2.1 Visibility (Legend, district sentiment, Filter by)

Each district is marked Positive (+), Negative (-) or Neutral. The **Legend** has three toggles, one per sentiment. Switching one off hides the places in districts of that kind. Places outside every district count as Neutral.

| | Saved pins | OSM results |
|---|---|---|
| Legend | Hidden from map, list, every count, every chart and both exports | Stay on the map and in the list. Left out of the "OSM results in range" counts only |
| Filter by | Applies | Never applies |

Stops are never hidden by the Legend. Only toggling off every line serving a stop hides that stop.

**Filter by** rows match on the whole value, ignoring capitals, so `turkish` does not match `turkish;kebab`. An empty value means "the key has any value". **No Value** means the key is missing. The key **COLOR** matches the pin's color (Yellow, Red, Green, Blue, Purple or Pink). Combinators:

| Combinator | Meaning |
|---|---|
| `&` | the pin must match this row (all `&` rows must match) |
| `&!` | the pin must not match this row |
| `\|` | at least one of the `\|` rows must match |
| `\|!` | none of the `\|!` rows may match |

Each Filter by row has an eye button. A row switched off (dimmed) is ignored exactly as if it had been removed, but stays in the panel so it can be switched back on. This lets you apply a group of filters and compare their effect. Switched-off rows play no part in any count, chart or export.

A saved pin must pass both the Legend and Filter by to be **visible**. "Visible saved pins" is the base population for every saved-pin count, chart and export below. A pin that is filtered out is omitted wherever a count would include it.

### 2.2 Distance rule

One rule for every "within range" test: the **great-circle (straight-line) distance** between the place and the stop, using the mean earth radius of 6,371,008.8 m, and a place is in range when that distance is **less than or equal to** the stop's radius. Circles drawn on the map are 32-sided polygons for display only. Counts use the exact distance, not the polygon.

Walking speed is a constant: `4.5 / 1.2 / 1.2` = **3.125 km/h (52.08 m per minute)**. The walk radius slider covers 1 to 60 minutes (52 m to 3.125 km).

### 2.3 Reach: which stops count and how far

| | Transportation mode | Transmission mode |
|---|---|---|
| Stop counts if | it serves at least one line that is toggled on | at least one enabled line leaves 50 m or more of walking time (see 2.4) |
| Radius | the Walk radius slider, the same for every stop | the walking time left at that stop, converted to metres |
| Per-line radius | same as the stop | each line's own remaining time |

A stop whose lines are all toggled off has no reach in either mode.

### 2.4 Transmission mode travel time (the model behind the radii)

You choose an **origin** (default: CEU) and a **time budget** (5 to 60 min). For each stop and each line serving it, the app builds one trip option (`computeStopRoutes` in `src/metrics/routes.js`, which uses the distance rule and walking speed of 2.2):

1. Board at that stop. Alight at the stop on the same line that is **closest in a straight line to the origin** (among stops snapped to the line track within 20 m).
2. The straight-line walk from the alighting stop to the origin must be **25 minutes or less**, otherwise the option is dropped.
3. The board stop must come before the alighting stop in that direction (with a 10 m tolerance). Otherwise it is a wrong-direction platform and is dropped.
4. Ride time = track distance between the two stops / (line speed / 1.2) x 60. U-Bahn lines are 35 km/h in the data, so about 29.2 km/h effective.
5. Total = ride + final walk to the origin. Times are rounded to 0.1 min.
6. **Walking time left at the stop = time budget - total.** Converted at the walking speed, that is the radius around the stop. A line with less than 50 m left gives no circle.

If a stop has options in both directions for a line, the faster one is used. A stop's circle, and its count, use the **largest** radius among its enabled lines. A line's own radius is used when counting pins per line and per station (sections 4 and 2.5).

#### Transit Hubs (changing lines)

With **Transit Hubs** on, a trip may change line at a hub (`src/metrics/transmission.js`). A hub is a station where lines cross, split or end, or stations that are within the **Transit Hub Size** (0 to 10 min of walking, default 5) of each other. Lines running the same stretch together do not make a hub, and nearby hubs merge into one circle. Size 0 turns hubs off. The eye button hides the circles on the map while hubs keep working in the calculation. Hubs are found only among lines that are switched on.

The rules for a trip with changes:
- A change is possible only at a hub, and the walk between the two platforms counts at the walking speed (2.2).
- A trip only sprawls outwards: every leg ends farther from the origin than it began, so nothing loops back. A line is never used twice in one trip.
- A change is skipped when the line you arrive on goes to the same next station as the line you change to.
- Trip time is the sum of rides and walks and must stay inside the time budget. The walking radius left at a stop comes from its fastest trip.
- To keep the calculation fast, the 4 fastest alternative trips are kept per boarding point. At a few stops this can give a slightly smaller radius than an exhaustive search.

The stop popup lists the legs from the origin to the stop, and the hub popup shows the time to arrive and, for each line, the directions it covers there (click one to open that stop).

#### Multiple Origins

With **Multiple Origins** on, the origin search is replaced by saved pins you flag as origins. Each stop uses its nearest origin, per line and direction, so F counts pins in range of **any** flagged origin. Each origin is also counted on its own, with the same Legend, district and Filter by rules, in the origins list (a count with the Breakdown Metric split, sharing its space with the pin's OSM data).

**What "in range" means in Transmission mode:** a pin is in range if you could walk from the pin to a boarding stop, ride, and walk to the origin within the budget. It is a catchment *toward* the origin (an accessibility measure of the origin), assuming travel time is the same in both directions.

### 2.5 Stations (per-line, per-station analysis)

The two platforms of a station are separate stops, so any per-stop count along a line would count a pin near both platforms twice. Everything that lists the stops of a line (the per-line chart and the Export Summary's per-station lists) therefore works on **stations**, not stops.

- **Definition.** For the line being evaluated, all platforms that share a name are one station. A line never has two geographically separate stops with the same name, so no distance rule is needed.
- **Which stops belong to the line.** Those in the line's direction lists, plus the stops that only the 2 m track-proximity fallback assigns to it (section 1). A fallback stop joins the station with the same name on that line. If no station has that name, it becomes a station of its own.
- **Count.** A station's count for a line is the number of visible saved pins within that line's radius of **any** platform of the station, each pin counted once. In Transportation the radius is the walk radius. In Transmission it is the line's own remaining-time radius at that platform. Only platforms with walk left on the line take part. A station with none is **unmeasured**: its count is 0 and it is left out of statistics and distributions.
- **Why this matches the line total.** Every pin credited to a line is within range of some stop of that line, and every such stop is in some station of the line, so no pin is dropped. The per-station counts add up to **more** than the line's count, because a pin near two stations counts for both. That is overlap, not an error. The line's own count (metric I) is the unique number.
- **Running order.** The two direction lists are merged so that a station that appears in only one direction sits next to its neighbours instead of at the end. Stations that are in no direction list go where they add the least walking to the line. The direction data is also a little off near some line ends (a stop a few places out of order). A correction then moves a stop a few places, or reverses a short stretch, whenever that shortens the path through the stations by 30 m or more. Which end of the line comes first is not meaningful, and the result is a distance-based reconstruction, so check a line against the real order before you rely on it for a run-of-consecutive-stations test.
- **Names** are normalised as described in section 1, so platforms whose names differ only by a no-break space count as one station.

---

## 3. Controls that change the numbers

| # | Control | Changes |
|---|---|---|
| 1 | Legend toggles and district +/- marks | which places are visible (and so almost everything) |
| 2 | Line toggles (Legend lines, Transportation and Transmission modes) | which stops and lines have reach |
| 3 | Walk radius slider (Transportation) | radius at every stop |
| 4 | Origin (or the flagged origin pins with Multiple Origins) and time budget (Transmission) | radius at every stop |
| 4b | Transit Hubs and Transit Hub Size (Transmission) | radius at stops reached by changing lines |
| 5 | Filter by (saved pins), including each row's eye button | which saved pins are visible |
| 6 | Breakdown Metric | how counts are split on screen and in charts. It never changes a total |
| 7 | Heatmap cell size and X/Y translation (Map mode) | the grid, so metric B |
| 8 | Mode selector and heatmap on/off | which metrics are shown, charts available, and exportable metrics |

Saved pins added, imported, deleted, recoloured, or whose metadata changes, and OSM results searched, saved or cleared, also change the figures. Renaming a pin or editing its link does not.

---

## 4. Metrics

"Visible saved pins" is defined in 2.1. The letters are used by the charts and the export below.

### Breakdown Metric (applies to the on-screen breakdowns and the charts)

A dropdown under the Legend in the first sidebar section. **COLOR** (default) splits by pin colour. Otherwise it lists every metadata key, alphabetically, including keys found only on OSM results. A breakdown's rows always add up to the count above them. Rows are sorted by count (colours in palette order), then alphabetically. Keys with many values show the top 10 plus **No Value**, with an **Expand (N)** button, where N is the number of values. OSM results have no colour, so OSM counts can be split only by a metadata key.

**Colours follow the Breakdown Metric.** Under a metadata key, each value has one colour (the same one the charts use, see section 5). Breakdown row dots, saved pins on the map and the dots in the Saved Pins list all take the colour of their value. A value that exists only on OSM results has no colour and shows grey. Each pin's own colour choice is not changed by this, and shows again when the Breakdown Metric is set back to COLOR. The Export Summary does not use the Breakdown Metric; it has its own key selection (section 6.2).

### A. Total pins
- **Where / when:** MODE & LEGEND section, below the Breakdown Metric. Every mode.
- **What:** unique visible saved pins.
- **Breakdown:** yes.

### B. Max pins per cell
- **Where / when:** Heatmap Settings, Map mode, with the heatmap switched on.
- **What:** the largest number of visible saved pins in one heatmap cell.
- **Grid:** cells are squares of the chosen size (250 to 2,500 m, step 50 m) measured at latitude 48.22. The grid starts at 16.17 E, 48.10 N, and the X and Y sliders shift it by 0 to 100% of a cell. Pins west or south of the origin still get a cell. Pins outside Vienna are included.
- **Breakdown:** none.

### C. Pins in range (Transportation)
- **Where / when:** Transportation Settings, Transportation mode.
- **What:** unique visible saved pins within the walk radius of at least one stop with an enabled line.
- **Breakdown:** yes.

### D. Max pins per stop
- **Where / when:** Heatmap Settings, Transportation and Transmission modes, with the heatmap on.
- **What:** the highest number of visible saved pins within one stop's radius (the stop's own radius from 2.3). Counted over all stops in range. **This is per stop (each platform separately), not per station.**
- **Breakdown:** none.

### E1. OSM results in range (Transportation)
- **Where / when:** Transportation Settings, once there are OSM results.
- **What:** unique OSM results within the walk radius of an enabled stop, after the Legend. Filter by does not apply.
- **Breakdown:** only when the Breakdown Metric is a metadata key.

### E2. Stops in range (Transmission)
- **Where / when:** Transmission Settings, Transmission mode.
- **What:** stops with at least 50 m of walking left on an enabled line (2.4). The Legend does not affect it. Counts platforms, not stations.
- **Breakdown:** none.

### F. Pins in range (Transmission)
- **Where / when:** Transmission Settings.
- **What:** unique visible saved pins within the radius of at least one stop in range. With Multiple Origins, pins in range of any flagged origin; the origins list shows the same count for each origin on its own.
- **Breakdown:** yes.

### G. OSM results in range (Transmission)
- **Where / when:** Transmission Settings, once there are OSM results.
- **What:** as E1, using the Transmission radii.
- **Breakdown:** only for a metadata key.

### H. Counts per district
- **Where / when:** Districts section, every mode. A badge appears on districts that have visible pins.
- **What:** unique visible saved pins in that district.
- **Breakdown:** yes, in the expanded row. Pins outside every district are in A but in no district row.

### I. Counts per line
- **Where / when:** Lines section, Transportation and Transmission modes. Lines you have toggled off are dimmed and show no count.
- **What:** visible saved pins credited to a line, meaning pins within the line's radius of at least one stop on that line. In Transportation that is the walk radius. In Transmission it is that line's own remaining-time radius at the stop.
- **Overlap:** one pin near several lines counts for each, so the rows add up to more than C or F. The **union** of all lines equals C or F exactly.
- **Breakdown:** yes.

### J. Counts per station on a line
- **Where / when:** the per-line chart (section 5) and the Export Summary's per-station lists, Transportation and Transmission modes.
- **What:** per station (2.5) of a line, the unique visible saved pins within range of any of its platforms for that line.
- **Breakdown:** yes, in the chart (Breakdown Metric) and in the export (selected metadata keys).

### Stop popups
Click a stop. The popup shows its lines and the visible saved pins within that **stop's** radius (Transportation: the walk radius; Transmission: the stop's largest remaining radius), with an expandable breakdown by the Breakdown Metric. In Transmission it also shows travel time, split into walk and ride. A popup describes one platform, so it can differ from the station count for the same place.

---

## 5. Graphs

All bar charts share one lightbox, and the histogram views share another layout. Every chart reads the same calculation as the sidebar, and all have a **Save image** button (PNG) and a close button.

| Chart | Opened from | Appears when | One bar per | Bar height |
|---|---|---|---|---|
| **Pins per station on a line** | bar-chart button next to a line's count in Lines | the line has counted pins | station on that line (2.5), in running order | J: pins within that line's radius of any platform of the station |
| **Pins per district** | button in the Districts header | there are visible saved pins | district (all 23) | H |
| **Pins per line** | button in the Lines header | there are pins in range | line (U-Bahn, then numbered trams, then lettered) | I |
| **Max pins per stop or cell** | Distribution button in the Heatmap Settings header | the max is above 0 | stop in range (Transportation, Transmission) or occupied cell (Map) | pins in that stop's radius or that cell |

**Title** (bar charts): "<Breakdown Metric> Breakdown by Station / District / Line".

**Per-line chart:** both directions are merged into one list of stations, as described in 2.5. A station with no walk left for the line shows an empty bar and is left out of the distribution. The bars overlap (a pin near two stations is in both), so they add up to more than the line's count.

**Stacking and colours.** The dropdown on the right chooses **TOTAL** (stacked bars, one segment per value in alphabetical order, "No Value" last) or a single value. Under COLOR, segments use the pin colours. Under a metadata key, each value gets one colour taken from an alphabetical list of all values among *all saved pins* (filters ignored), so a value keeps its colour in every chart. The first 12 values use a fixed palette, further values use evenly spread hues. Adding a pin with a new value can shift the colours of values after it alphabetically.

### 5.1 Distribution (histogram) view

The **Distribution** button turns a bar chart into a histogram of the bar heights.

- **Title:** "Pin Counts per Station / District / Line". With a single value chosen it reads, for example, "Red Pin Counts per District".
- **x axis:** the pin count (grouped into ranges). **y axis:** how many stations, districts or lines have a count in that range.
- **Bins:** exactly 5, 10 (default), 15 or 20 equal-width bins starting at 0. The width is whole numbers: the highest count plus one, divided by the number of bins, rounded up. When counts do not reach far, the trailing bins are empty.
- **Median:** a dashed vertical line labelled with the median of the counts. For an even number of units it is the average of the two middle counts, so it can end in .5.
- **Included units:** only units that were measured. Stations with no walk for the line, districts hidden by the Legend, and lines toggled off are left out, because their zero reflects exclusion, not an absence of pins. Measured units with zero pins are included.
- **Dropdown:** TOTAL gives the distribution of totals. A single value gives the distribution of that value's counts.
- **Max histogram:** for the heatmap max metrics there is no bar view or value dropdown. It is the histogram of totals only. Per stop it includes every stop (platform) in range, including those with 0 pins. Per cell it includes **occupied cells only**, because the grid has no natural edge to define empty cells.

### 5.2 Heatmaps on the map

The Heatmap toggle colours places by count, normalised to the maximum with a white, yellow, orange, red, dark red ramp.

| Mode | What is coloured |
|---|---|
| Map | grid cells, by visible saved pins per cell (opacity slider 5 to 80%) |
| Transportation | each stop's walk circle and node, by pins within the walk radius |
| Transmission | each reachable stop's circle (sized by remaining walk), by pins within it. Empty circles are grey and the highest counts are drawn on top |

---

## 6. Exporting

Open **Export** in the navbar. The lightbox has two views, chosen by a toggle above the callouts. **Export Session** is the default.

### 6.1 Export Session

Copy the JSON of your pins (`savedPins`) and district marks (`sentiment`), to restore later with Import.

- Pins hidden by the Legend or Filter by are omitted, and a note says "N pins filtered out". Importing the file cannot bring them back.
- The **Metadata export** callout narrows which metadata keys are written onto each pin. Empty means all keys. Tick **Export no metadata** to write pins without any metadata (the OSM type and id are left out too).
- Lists of plain values, such as coordinates, are written on one line (`"coords": [16.38, 48.17]`). The JSON is otherwise laid out as usual and is valid JSON.

### 6.2 Export Summary

The app's metrics as one JSON object, for analysis outside the app (a notebook, for example).

**How it runs.** Choose what to include, then press **Export**. The lightbox closes, a notice "Preparing the summary export…" appears, and a spinner shows next to the navbar Export button, which is disabled until the export finishes. When it is ready, a notice "Summary export is ready" appears with an **Inspect data** button. That button opens a lightbox with the data in a text area, **Copy to clipboard** and **Close**. If the build fails, a notice says so and the app keeps running. The data is built from the counts as they were when you pressed Export, so changing settings afterwards does not alter an export in progress. Export is disabled until counts are ready or while no metric is ticked.

**What you choose**

- **Metrics callout.** One checkbox per metric available in the current mode, all ticked by default:

| Metric key | Shown in | Notes |
|---|---|---|
| `totalPins` | every mode | A |
| `perDistrict` | every mode | H |
| `maxPerCell` | Map mode, heatmap on | B |
| `pinsInRange` | Transportation, Transmission | C or F |
| `stopsInRange` | Transmission | E2 |
| `maxPerStop` | Transportation, Transmission, heatmap on | D |
| `perLine` | Transportation, Transmission | I |
| `perLineStation` | Transportation, Transmission | J |
| `hubCount` | Transmission | number of hubs (2.4) |
| `networkModel` | Transmission (off by default, as it is large) | the network as numbered station nodes and weighted edges |

  OSM results and every statistic derived from them are never exported.
- **Metadata export callout.** Which metadata keys to break the counts down by. Empty (the default) means all keys that occur on saved pins, plus **COLOR**, which breaks counts down by pin colour (Yellow, Red, Green, Blue, Purple, Pink; not offered if a metadata key is already called color). Tick **Export no metadata** to export no breakdowns at all, so the lists hold names and totals only and `metadataKeys` is empty. The callout has its own selection, separate from the Export Session one.

**Shape of the JSON**

A top-level `settings` object, then one key per exported metric.

`settings` records the app state the numbers came from:

| Property | Present | Meaning |
|---|---|---|
| `mode` | always | `MAP`, `TRANSPORTATION` or `TRANSMISSION` |
| `walkRadiusMin` | Transportation | walk radius in minutes |
| `origin` | Transmission, one origin | `{ label, coords }` of the origin |
| `multipleOrigins`, `origins` | Transmission, Multiple Origins on | `true` and the flagged pins as `[{ label, coords }]`, instead of `origin` |
| `timeBudgetMin` | Transmission | time budget in minutes |
| `metadataKeys` | always | the metadata keys used for the breakdowns |
| `metrics` | always | the metric keys included |
| `linesOff` | always | lines toggled off |
| `legend` | always | Legend toggles `{ pos, neg, neu }` |
| `districtSentiment` | always | district marks |
| `filters` | always | the Filter by rows in use (rows switched off with the eye button are left out) |
| `heatmap` | always | `{ on, opacity }`, plus `cellSizeM`, `offsetX`, `offsetY` in Map mode |
| `pinsFilteredOut` | always | saved pins left out by the Legend and Filter by |

Single-number metrics (`totalPins`, `pinsInRange`, `stopsInRange`) are `{ "total": n }`, plus, for each metadata key, `{ "<key>": { "<value>": count, ... } }`. `stopsInRange` has the total only. `hubCount` is `{ total, hubSizeMin }`: hubs are found with the current Transit Hub Size, or the default of 5 min when Transit Hubs is off, among lines that are on.

`networkModel` (`src/metrics/network.js`) writes the network as a graph whose nodes are stations only: `idToStops` maps each numerical id to the stop nodes (`{ id, name }`, the names used in the per-line station lists) of one station, meaning the same-named platforms standing together, whatever lines they serve. `edges` lists `[idA, idB, minutes, method]`. Method 1 is by transit: stations that follow each other on a line, each pair once, weighted with the ride time (at the line's effective speed, 2.4; the fastest where several lines or directions connect them). Method 0 is on foot: every two stations in the same hub, even if they share no line (a tram stop and the U-Bahn station next to it), weighted with the walking time between them. Hubs get no nodes of their own. `nodeCount` and `hubSizeMin` are included. With Multiple Origins, `pinsInRange` also has `perOrigin`: one entry per flagged origin with its `origin` label, `coords`, `total` and the same metadata breakdown. The top-level total is for all origins together.

`maxPerCell` is `{ occupiedCells, mean, median, max, min }` over the occupied cells. `maxPerStop` is `{ stopsInRange, basis, mean, median, max, min }` over the stops in range, where `basis` states that it is per platform. Neither has a breakdown.

**List metrics** (`perDistrict`, `perLine`, and each line inside `perLineStation`) are parallel lists, all in the same order:

| Property | Meaning |
|---|---|
| `names` | district (`"1 Innere Stadt"`), line, or station names |
| `total` | pins for each item |
| `<key>` | for each metadata key, `{ "<value>": [count per item] }`, one list per value; the list index matches `names` |
| `measured` | `true` for items that were measured; `false` for a district hidden by the Legend, a line toggled off, or a station with no walk left on the line |
| `mean`, `median`, `max`, `min` | statistics of `total` over the measured items only (`null` if there are none). The mean is rounded to 3 decimals. The median can end in .5 |

- `perDistrict` lists all 23 districts. `perLine` lists every line (U-Bahn first, then numbered trams, then lettered), with toggled-off lines at 0 and `measured: false`. Pins outside every district are in `totalPins` but in no district.
- `perLineStation` is an object keyed by line, for the lines that are toggled on. Each entry is a list metric over that line's stations (2.5), in running order, with all platforms of a station merged.
- The values of a metadata key are those among the visible saved pins, alphabetical with "No Value" last, and the same for every metric, so lists line up across metrics. A list holds 0 where a value does not occur.
- Statistics and totals are not broken down. Breakdowns appear only inside the `<key>` entries.

**Rules it follows**
- Same visibility and filtering as the on-screen counts (2.1): a pin that is filtered out is omitted everywhere.
- Same distance and reach rules (2.2 to 2.4), under the mode and settings recorded in `settings`.
- Lists of plain values are written on one line, as in Export Session.

### 6.3 Saving, clearing and importing

- **Save All** (OSM results) saves every result in the active list, whatever the filters. The filters then decide which saved pins are shown, and a notice says how many are filtered out.
- **Clear All** (OSM) removes every result in the list. **Clear All** (saved pins) deletes only the pins currently listed, never the filtered-out ones. It also clears the Filter by rows, so the filtered-out pins reappear. The Breakdown Metric is left as it is.
- **Import** either replaces the session (`"integration": "set"`, the default) or merges it (`"update"`). A merge skips imported pins at coordinates already present and merges the district marks over the current ones. A replace sets both outright.
- Calculations run in a background worker. If one takes longer than about 0.3 s, a notice appears and is replaced when it finishes. Import shows a spinner. New pins show on the map only once the counts include them.

---

## 7. Assumptions and limits for statistical use

**Distances and travel time**
- Walking is a **straight line at 3.125 km/h**, not a street route. Rivers, rail lines, parks and barriers are ignored. Radii are therefore optimistic where the street network is indirect.
- Transmission has **no waiting time**. Without Transit Hubs a trip is one line from the boarding stop to the alighting stop; with them it may change lines at hubs only, and the platform walk counts. Ride speed is the line speed divided by 1.2.
- Only U-Bahn and tram stops exist in the model. Buses, S-Bahn and regional rail are absent, so areas served mainly by them look unserved.
- Transmission is symmetric: it assumes travel from the pin to the origin takes as long as from the origin to the pin.
- Travel times are rounded to 0.1 min, and a circle needs at least 50 m of walking left.

**Counts and overlap**
- All figures are **raw counts, not rates**. Nothing is divided by district area, population or number of stops. Compare districts of different size with care, and normalise outside the app if you need densities.
- Station counts, line counts and stop popups overlap. A pin within reach of several stations or lines counts for each, so per-station counts do **not** sum to the number of unique pins on the line, and per-line counts do not sum to C or F. Only A, C and F, and a line's own count (I), are unique counts.
- Per-station analysis merges platforms, so it does not double count a station's two platforms. Max pins per stop (D) and the max-per-stop histogram, and stop popups, are still per platform.
- Pins outside every district count as Neutral for the Legend and appear in no district row.

**Station order and names**
- Station order is reconstructed from the direction lists and corrected by distance (2.5). It is right for the lines checked (U1, U2, U6, tram 2) but is a heuristic: confirm it for any line where the exact order of consecutive stations matters, and note that a few tram lines with loops or tight terminals are the most likely to be wrong.
- A station is "all platforms with the same name on that line". Two stations with identical names on one line would be merged, which the data does not currently contain.

**Grid sensitivity (Map mode)**
- The grid is an arbitrary partition. Cell size and the X/Y offset change the maximum and its histogram (the modifiable areal unit problem). To test robustness, vary both and check the result is stable.
- The max-per-cell histogram and statistics cover occupied cells only, so they say nothing about empty areas.

**Histograms and summary statistics**
- Districts give only 23 values and lines about 34, so a histogram has few observations per bin, and the median moves a lot when one unit changes. Treat shapes as indicative.
- Counts are whole numbers. With few pins, most bins stay empty regardless of bin count.
- A median of 0 is correct when most units are empty, but it says little. Read the right tail as well.
- The export's statistics skip unmeasured units, as the histograms do, so a mean over `total` is not the mean over every item in the list.

**Metadata and sampling**
- A pin's **No Value** means the tag is absent or empty, not that the property is false.
- OSM tagging is uneven across places and mappers. Missing tags bias value-level counts. Case variants are merged, but spelling variants and multi-valued tags (`a;b`) remain separate values, so clean those beforehand if you need them grouped.
- The saved pins are whatever you collected, not a random sample. OSM queries run, in this order of priority, over the districts marked green, else over the map view or `{{bbox}}` while avoiding districts marked red, so the results depend on your query area.
- Filter by never applies to OSM results, and the Legend only drops them from the in-range counts.

**Reproducibility.** The figures depend on the controls in section 3. The Export Summary records them in `settings`. For anything else you want to repeat, note the mode, walk radius or origin and time budget, which lines were on, the Legend and district marks, the Filter by rows that were switched on, and (Map mode) cell size and offset. The calculations are covered by automated tests (`npm test`), including checks against a direct calculation on the real stop network and a check that stations cover every pin credited to a line.

---

## 8. Recipes

- **How are one type of place spread across districts?** Set Filter by to the key and value (for example `shop` = `bakery`), read H (and the Districts chart), then press Distribution to see how evenly counts are spread. In the export, read `perDistrict`.
- **Which transit lines serve a type of place best?** In Transportation mode set the walk radius, filter to the type, read I and open the Lines chart. The union is C, so compare lines against it.
- **Hubs versus corridors along a line.** Export Summary with `perLineStation`: each line's stations in running order, with all platforms merged, so you can test runs of consecutive stations or compare busy interchanges with the rest of the line.
- **How does the mix inside a catchment look?** Pick a metadata key as Breakdown Metric and open the breakdown under C or F, or choose the keys in the Export Summary. The stacked charts show which stations and lines carry which value.
- **Where does the origin draw from?** In Transmission mode set the origin and budget. F and the stop popups show which stops feed it and how many pins sit within walking reach of each.
- **Is a hotspot real or an artefact of the grid?** In Map mode, vary cell size and translation and see whether B and the max histogram keep their shape.
