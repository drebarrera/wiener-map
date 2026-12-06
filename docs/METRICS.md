# Wien Social Data Map: metrics, graphs, exports and how they are calculated

A reference for analysing where different kinds of places sit in Vienna relative to the Wiener Linien U-Bahn and tram network. It covers every figure, chart and export in the app, when each appears, what data it comes from, and which filters and aggregations produce it. The last sections list the assumptions and limits you need to know before drawing conclusions.

Everything here describes the code in `src/metrics/` and the components that display it. The counting engine is `src/metrics/runtime/engine.js`, the Transmission trip times come from `src/metrics/transit/routes.js` (one line) and `src/metrics/transit/transmission.js` (changing lines at hubs, found by `src/metrics/transit/hubs.js`), and station logic is in `src/metrics/transit/stations.js`. The network diagram (5.3) is built from `src/metrics/transit/network.js`, `outages.js` and `networkMetrics.js`, with its measures in `src/metrics/analysis/betweenness.js` and `flow.js`. All counts come from one calculation, so figures on screen, charts and the Export Summary always agree with each other.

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

You choose an **origin** (default: CEU) and a **time budget** (5 to 60 min). For each stop and each line serving it, the app builds one trip option (`computeStopRoutes` in `src/metrics/transit/routes.js`, which uses the distance rule and walking speed of 2.2):

1. Board at that stop. Alight at the stop on the same line that is **closest in a straight line to the origin** (among stops snapped to the line track within 20 m).
2. The straight-line walk from the alighting stop to the origin must be **25 minutes or less**, otherwise the option is dropped.
3. The board stop must come before the alighting stop in that direction (with a 10 m tolerance). Otherwise it is a wrong-direction platform and is dropped.
4. Ride time = track distance between the two stops / (line speed / 1.2) x 60. U-Bahn lines are 35 km/h in the data, so about 29.2 km/h effective.
5. Total = ride + final walk to the origin. Times are rounded to 0.1 min.
6. **Walking time left at the stop = time budget - total.** Converted at the walking speed, that is the radius around the stop. A line with less than 50 m left gives no circle.

If a stop has options in both directions for a line, the faster one is used. A stop's circle, and its count, use the **largest** radius among its enabled lines. A line's own radius is used when counting pins per line and per station (sections 4 and 2.5).

#### Transit Hubs (changing lines)

With **Transit Hubs** on, a trip may change line at a hub (`src/metrics/transit/transmission.js`). A hub is a station where lines cross, split or end, or stations that are within the **Transit Hub Size** (0 to 10 min of walking, default 5) of each other. Lines running the same stretch together do not make a hub, and nearby hubs merge into one circle. Size 0 turns hubs off. The eye button hides the circles on the map while hubs keep working in the calculation. Hubs are found only among lines that are switched on. A station that is out of service in the network diagram (5.3) is left out, and a line is cut where it stood, so stations on either side of the cut no longer share that line and link if they are within the hub size.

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
| 9 | Network diagram settings (its own lines, Transit Hubs and hub size, stations out of service) | only the diagram and the figures it recalculates for itself (5.3). They start from controls 2 and 4b and never change them |

Saved pins added, imported, deleted, recoloured, or whose metadata changes, and OSM results searched, saved or cleared, also change the figures. Renaming a pin or editing its link does not.

---

## 4. Metrics

"Visible saved pins" is defined in 2.1. The letters are used by the charts and the export below.

### Breakdown Metric (applies to the on-screen breakdowns and the charts)

A dropdown under the Legend in the first sidebar section. **COLOR** (default) splits by pin colour. Otherwise it lists every metadata key, alphabetically, including keys found only on OSM results. A breakdown's rows always add up to the count above them. Rows are sorted by count, most first (equal counts keep the palette order for colours, and go alphabetically for values), with No Value last under a key. This holds for every breakdown, including the total in the side panel and the stop popup. Keys with many values show the top 10 plus **No Value**, with an **Expand (N)** button, where N is the number of values. OSM results have no colour, so OSM counts can be split only by a metadata key.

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
Click a stop. The popup shows its lines and the visible saved pins within that **stop's** radius (Transportation: the walk radius; Transmission: the stop's largest remaining radius), with an expandable breakdown by the Breakdown Metric, listed from the most pins to the fewest (No Value last). In Transmission it also shows travel time, split into walk and ride. A popup describes one platform, so it can differ from the station count for the same place.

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

With the heatmap on, the Legend in the side panel shows the scale from 0 to the highest count: pins per cell in Map mode, pins per stop in the other two. The network diagram (5.3) can colour its stations with the same ramp.

### 5.3 Network diagram

The graph button in the Transportation Settings and Transmission Settings headers opens **Network Discovery** (the Help lightbox describes it too), a drawing of the network model, the same graph the Export Summary writes as `networkModel` (6.2): one dot per station, one link per connection, each link weighted with its minutes. Its settings are its own. They start from the side panel's values and changing them never changes the app.

**Drawing.** Scrolling zooms, dragging moves, and hovering a link shows its weight (or its betweenness, below). Links are solid for rides and dashed for walks between the stations of a hub (darker when Link Weights is off, so they read apart from removed links). A removed link is drawn as red dots. Stations with no link are drawn faint. The two layouts:
- **Geographic:** each station at its map position.
- **Force-directed:** stations push each other apart and links pull their ends together (a d3-force simulation), starting from the geographic positions. Positions carry no map meaning, and a station can be dragged to pull its neighbours with it. The layout is fitted to the view when it opens.

**Hold and Reset Links.** In the Community Formation group (shown while Communities is on and more than one community has formed), this button, with a ? help icon inside it, keeps the communities as they are at that moment (their stations, letters, outlines, lists and counts) and puts back every removed link, so the links return while the community breakdown stays. While held, the communities no longer follow the links and Next Girvan-Newman (in the links dropdown) is off; the button becomes **Release Hold**, which goes back to communities worked out from the links. It is enabled when a link is removed or a hold is in place, and shows only while Communities is on and more than one community has formed. Stations out of service are not put back. The figures in a held community (stations under transmission, pins in range) are worked out from the stations it held, with the links as they are now.

**Stations under transmission.** In the Community Formation and Districts lists, a group's station count normally counts every station in it. In Transmission mode with the Transmission button on, it counts **stations under transmission** instead: those whose walking reach from the origin (within the time budget) is above zero. With Heatmap or Max-Map on (in Transmission or Transportation mode) it shows **pins accessible** instead: the share of all visible saved pins that are in range of the group's stations in service (the pins in range tag gives the count). The figures follow the lines, hubs and outages set in the diagram.

**Memory.** The panel keeps its state while the page is open (`remembered` in `NetworkModal.jsx`): lines, Transit Hubs and hub size, Communities, Node and Link Settings, the layout (the force layout reopens where it was), the zoom and position, the stations and links out of service, and which lists are open. Closing the panel to change the app's settings or its mode, then opening it again, shows the same view with the figures recalculated. Reloading starts it afresh.

**Mode.** A caption under the panel title says every figure follows the mode the diagram was opened from (Transportation or Transmission) and the Breakdown Metric settings in the app. Pins in range mean in walking range in Transportation and reachable within the time budget in Transmission, so the same district can show different counts in the two modes, and neither is the app's per-district total of pins standing in it.

**Settings.** Under Lines sit the Transit Hubs and Communities buttons, then Node Settings (Heatmap, Max-Map, and Transmission in Transmission mode) and Link Settings (Link Weights, Edge Betweenness).
- **Lines:** a line switched off loses its links. Its stations stay, so ids do not change, and a station no other line connects is left with no link.
- **Transit Hubs and hub size:** add or remove the walking links (2.4). While the hub size slider is in use the hubs are drawn on the graph.
- **Communities:** outlines and letters the communities (below, A, B, ... Z, AA, ...) on the graph, whatever the link colours, and shows the Community Formation group. Off by default. While it is off the graph outlines the districts instead: each district's in-service stations are enclosed in a padded convex hull and numbered with the district number (a station is placed in a district by its coordinates, the same lookup the app uses), and the Community Formation group gives way to a **Districts** group with the same layout: the number of districts with stations, and a dropdown listing each district (number in its colour, name, stations, and the pins in range of its stations, with the Breakdown Metric split, counted as for communities). The max betweenness figure and Next Girvan-Newman button belong to communities and are not shown.
- **Link Weights:** colours each link from green (short) to red (long) by its minutes, scaled to the 95th percentile of ride times so a few very long rides do not wash out the rest. Labels appear when zoomed in.
- **Heatmap:** colours stations by the pins in range (2.3, 5.2). A station takes its busiest platform's count, because the platforms' circles overlap and adding them would count a pin twice. The link colours turn grey so the stations carry the colour.
- **Transmission** (opened from Transmission mode): colours stations purple by the walking left at them (2.4), the largest circle among their platforms. Heatmap is offered only while Transmission is on, and replaces the purple. The origins set in the app are listed, and hovering one marks the station closest to it, with the distance.
- **Max-Map:** next to Heatmap, in both modes (each turns the other off; the app has the same button, in Transportation and Transmission, and colours the stop nodes and circles the same way). The network diagram has no Max-Map legend. It colours each station by the value of the Breakdown Metric (pin colour by default) with the most pins in range of its busiest platform, in that value's colour; a station with no pins stays white. Ties go to the first value in the breakdown's order.
- **Node Betweenness** (a Node Settings button) and **Edge Betweenness** (a Link Settings button) switch off the colours above for the stations or the links respectively (Heatmap and Transmission for Node Betweenness, Link Weights for Edge Betweenness).

**Measures.** The Network Summary's Stations and Links dropdowns give these (large numbers are written with thousands separators):
- - **Robustness Testing** (button beside Remove Random): runs 100 robustness tests off screen and charts them over the diagram. A test takes the stations that are in service out in a uniformly random order and follows the share counted (in Transportation mode always pins accessible, as a share of all visible pins; in Transmission mode every measure is worked out for each test and the **measure dropdown** in the chart header picks which is shown, as in the Remove Random chart) at 21 evenly spaced counts of stations removed, from none to all, counting from the network as it is on show. The chart's curve view plots that share (y) against the stations removed (x): the median of the tests as a dashed line, the 10th to 90th percentile as a band behind it, and the threshold as a dotted line. **Distribution** switches to a histogram, in the style of the app's distribution charts, of the number of stations each test had to take out for the share to fall under the threshold (read off the test's curve, taking the share to fall in a straight line between two measured counts): the x axis bins those numbers of stations, covering only the range from the fewest to the most any test needed, and the y axis is the number of tests in each bin. A dashed line marks the median and there is a bins selector. The threshold (75% by default) is an input, **Under __%**, before the bins selector; changing it redraws at once without new tests. The count is **N Robustness Tests**, with a **+100** button that adds 100 more and a **replay** button that redoes the first 100 with new random orders; both wait while tests run, and the chart fills in as results arrive. Pressing the button again hides or shows the same chart. The tests never change the stations down or anything else on show, and they stop when the panel closes. They are repeated if what is counted changes (for example Transportation to Transmission). With no transmission or heatmap the share falls by one station at a time, so every test gives the same curve. Unlike Remove Random, the test order does not skip stations that have lost all their links, so it is an unbiased random failure.
**Stations under transmission (%)**: in Transmission mode with the Transmission button on, a row under the degree list gives the share of all stations that are in service and have access. With Heatmap or Max-Map on, in either mode, it becomes **pins accessible (%)**: the share of all visible saved pins in range of a station in service.
- **Average degree** and **degree k** (average degree is the first row of the stations dropdown): the average is the mean number of links per station in service; k is a station's number of links (only one link joins two stations, so there are no parallel links). Hovering a row of the list highlights the stations with that degree, and clicking holds it. **Stations disconnected** are those with degree 0 (stations out of service are counted apart).
- **Node betweenness** (`src/metrics/analysis/betweenness.js`): b_i = sum over h, j (both different from i) of σ_hj(i) / σ_hj, where σ_hj is the number of shortest paths from h to j and σ_hj(i) the number of those that run through i. Shortest means least total minutes, over the links that are in the diagram. Each pair counts once, so the sum over ordered pairs is halved, and pairs with no path add nothing. The values are not normalised.
- **Link (link) betweenness:** b_e = sum over h, j of σ_hj(e) / σ_hj, the share of the shortest paths between h and j that use link e, on the same terms. Parallel links between the same two stations are separate links, so the shorter one takes the whole share.
- **In-degree and out-degree** (shown for a station while Transmission is on; `src/metrics/analysis/flow.js`): every station is given the least time to reach it from the origins' closest stations (plus the walk to them), over the diagram's links. A link points from the station reached first to the one reached later. In-degree counts the links that bring the spread to a station, out-degree those that carry it on. A link between two stations reached at the same time, or between two that are never reached, points nowhere.
- The colour scales for betweenness are square-root scales, because a few stations and links carry most of the paths.

**Stations out of service.** Clicking a station takes it out of service, and clicking it again restores it (the Stations dropdown lists them, with Restore all). A station that is down is removed and every line is cut where it stood (`src/metrics/transit/outages.js`): no one boards, alights or changes there, and a ride cannot pass through it, so the stations either side lose their link. The station keeps its id and its dot, drawn with a red cross. Stations either side of a cut link by walking if they are within the hub size (2.4). Hovering a station in the list highlights it on the graph.

**Links out of service.** Clicking a link takes it out too, and clicking it again (or its row in the Links dropdown, which counts the links down and has Restore all) restores it. A transit link that is down cuts every line between its two stations (`hopsOf` and `cutLines` in `outages.js`), with both stations still in service. With Transit Hubs on, the stations either side of the cut link by walking when they are within the hub size and share no other stretch of line, so the walking link replaces it. **Click cycle.** Clicking a link steps it ride, then walk, then removed, then ride again (`cycleLink` in `NetworkModal.jsx`). The walk step exists only with Transit Hubs on and when the two stations are within the hub size; otherwise the cycle is ride, removed, ride. A removed link joins its two stations by neither ride nor walk until restored.

The Community Formation group (below Network Summary) has a **communities formed** count (groups of two or more stations that links still join; a station nothing joins counts as disconnected instead), and a dropdown listing each community with its letter in its colour, its stations (counted as in **Stations under transmission** below) and its pins in range of any of those stations (a tag that opens the Breakdown Metric split, most to fewest), and the Hold and Reset Links button. The **max betweenness** figure (the highest link betweenness) and the **Next Girvan-Newman** button sit in the links dropdown of Network Summary, under links down, and show only with Edge Betweenness on; the button takes out the link with that betweenness, the first of them if several are equal, and repeated it splits the network step by step. Like Remove Random it has a nested **play** button (one link every 0.2 s, **pause**, **replay**) and a **chart** button beside it. The chart plots, for each step, the percentage of all stations that are accessible (with Heatmap or Max-Map on, the pins accessible as a share of all visible pins; with no transmission, the stations still joined by a link) as bars against the number of links removed, and, only while Communities is on in Layout, the number of communities formed as a line over them on a right-hand axis. Hovering a bar shows the highest betweenness at that step (the link removed), the percentage and, with Communities on, the letter of the community the link lay in and the number of communities after it (for example `A (3) 123.4`), and the network as it was then. Each press of the button, or step of the run, is recorded; links taken out on the map are not. **Clicking a bar** holds that step: the network stays as it was then and the run pauses, and **Back to live** (or clicking the bar again, or closing the chart) brings back what was there. Playing, or pressing the button, from a held step carries on from it and wipes out the steps after it. This holds for both charts. **Copy** gives a tab-separated table with, per step, the community letter and communities formed (when Communities is on), the number of stations or links removed, the station or link, the count of what is measured (stations in service, stations under transmission, or pins accessible) and its percentage of all stations (of all pins, for pins accessible). If stations (or links) are put back or taken out other than by the run, on the map or with Restore all, the chart shows a note that its results no longer match the network. While a step is held, a **hold** button (stop icon) beside play in the chart makes that step the latest: the steps after it are wiped out and the chart closes, leaving the network as it was at that step. Only one chart shows at a time. Removing a walking link applies to the hub's walk between those two stations only; where a hub joins three or more stations it can still hold them together through the others. A gap wider than the hub size is not bridged. While the Transit Hub Size slider is in use the hubs are drawn as circles (at the map's size in the geographic layout, around their stations in the force-directed one).

A **copy** icon left of the chevron copies the list as two tab-separated columns for pasting into a spreadsheet: a header row (Community or District, then Stations or Stations under transmission; with Heatmap or Max-Map on, Pins accessible and Pins accessible as a percentage of all pins) and one row per community (letter) or district (number) with its station count as counted in the panel. The **Remove Random** button, in the stations dropdown of Network Summary under stations down, takes one random station out of service, chosen among stations in service that still have a link (any station in service if none has), and can be pressed again for the next; Restore all in the Stations list puts them back. Each press of Remove Random is recorded as a step on the chart (stations taken out by clicking the map are not). A **play** button nested inside the Remove Random button removes stations at random, one every 0.2 s, and records after each removal the percentage of all stations that are still in service (or, in Transmission mode, still accessible, or with Heatmap or Max-Map on the pins still accessible, counted as in the Stations under transmission note). The bar graph opens over the network diagram as the run starts and grows with it (a **chart** icon beside the button opens and closes it; **pause** stops the run and **play** resumes it; while paused, a **reset** button in the graph header closes the graph and puts back every station the run took out, leaving the stations that were out of service before the run out, and the run stays stopped): one bar per step (the number of stations removed, starting from the number already out of service when the run began) against the percentage, in secondary indigo and primary indigo under the pointer. Hovering a bar shows the number removed and the station, then the percentage and its metric, and shows the network as it was at that step; the run waits while a bar is hovered, and leaving the graph returns the network to where the run stopped. The graph has the play/pause/replay button, a Save image button (PNG), a copy icon (stations removed, last station removed and percentage per step, tab-separated) and a close button. A run that reaches the end (no station left, or 0%) shows **replay** in place of play (only then), which starts again from the stations that were out of service when the first run began. Changing what the panel counts (Transmission, Heatmap, Max-Map) discards the run.

**Recalculation.** The pin counts and walking reach shown in the diagram are worked out again for its own lines, Transit Hubs and outages (`src/metrics/transit/networkMetrics.js`), by the same routes, hubs and counting engine as the app. With nothing changed they agree with the side panel, and the degrees, betweenness and flow always follow the diagram's links.

**Hovering a station** shows its lines, neighbours, node betweenness when it is on, in- and out-degree while Transmission is on, pins in range, and its nearest neighbours with the minutes to each. **Capture Graph** saves the drawing as an image and **Capture Panel** the whole panel, including the parts out of view.

---

## 6. Exporting

Open **Export** in the navbar. The lightbox has two views, chosen by a toggle above the callouts. **Export Session** is the default.

### 6.1 Export Session

Copy the JSON of your pins (`savedPins`) and district marks (`sentiment`), or press **Save to computer** to download it as `wien-session-<date>.json` (the browser puts it in Downloads, or asks where if it is set to). Restore it later with Import, by pasting it or with **Import from computer**, which reads a chosen `.json` file and imports it at once.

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
| `networkModel` | Transmission (off by default, as it is large) | the network as numbered station nodes and weighted links |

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

`networkModel` (`src/metrics/transit/network.js`) writes the network as a graph whose nodes are stations only: `idToStops` maps each numerical id to the stop nodes (`{ id, name }`, the names used in the per-line station lists) of one station, meaning the same-named platforms standing together, whatever lines they serve. `links` lists `[idA, idB, minutes, method]`. Method 1 is by transit: stations that follow each other on a line, each pair once, weighted with the ride time (at the line's effective speed, 2.4; the fastest where several lines or directions connect them). Method 0 is on foot: every two stations in the same hub, even if they share no line (a tram stop and the U-Bahn station next to it), weighted with the walking time between them. A pair of stations has one link only, by priority: the ride, else the walk, else none. These walking links are written only while Transit Hubs is on (`walkingLinks` says which). Hubs get no nodes of their own. Every station of every line is a node, so the ids do not change when lines are switched: a line that is off loses its links only, and a station that no other line connects stays in the list with no links. `nodeCount`, `hubSizeMin` and `walkingLinks` are included. With Multiple Origins, `pinsInRange` also has `perOrigin`: one entry per flagged origin with its `origin` label, `coords`, `total` and the same metadata breakdown. The top-level total is for all origins together.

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

### 6.4 Export Network Discovery

Under the **Save & Export** heading at the bottom of the network panel, after the Capture buttons, the **Export Network Discovery** button saves the diagram as `wien-network-<mode>-<date>.json` (`src/metrics/export/networkExport.js`). It is laid out like the Export Summary: lists that run in parallel (`names`, then one list per breakdown value, the same order), and the same `networkModel`. The button sits inside the **Metadata export** callout, below its header row, so it stays when the callout is collapsed; opening the callout shows the key list above the button. The callout picks the metadata keys (and pin colour) the pin counts are split by: all keys by default, a chosen subset, or none. The file follows the diagram as it is when you press the button: the lines, Transit Hubs, stations and links out of service and the held communities.

| Block | Contents |
|---|---|
| `settings` | `mode`, `exportedAt`, `transitHubs` (`on`, `sizeMin`, `defaultSizeMin`), `linesEnabled`, `linesOff`, `stationsDown` (id, name), `linksDown` (from, to, names, type), `communitiesHeld`, the time budget (Transmission) or walk radius (Transportation), `breakdownMetric`, `metadataKeys`, `legend`, `districtSentiment`, `filters`, and `view` (layout, link weights, heatmap, Max-Map, node and link betweenness, communities outlined, transmission) |
| `origins` | Transmission only: each origin's label and coordinates, its `closestStation` (the one the transmission starts from), and **all** its `onboardingStations`: the stations a person can get on at, walking from the origin, to take a line in a direction they could not reach sooner by riding on from another one (hubs' walking links included). Each has id, name, coordinates, `distanceM`, `walkMin` and the `routes` (line and direction) it opens, nearest first. A route's candidate is the stop on it nearest the origin; a station whose walk is beaten by riding from another candidate is left out and listed under `onboardingExcluded` with its `directWalkMin` and the `fasterViaMin` |
| `networkStats` | stations, in service, down, disconnected; links, transit and walking links, links down; `averageDegree`; `degreeBreakdown` (`{ degree: stations }`); `averageLinkMinutes`; `nodeBetweenness` and `linkBetweenness` (mean, median, max, min); `communitiesFormed`; and `pinsInRange` with its split |
| `networkModel` | as in the Export Summary (6.2), for the links now in service |
| `stations` | parallel lists: `ids`, `names`, `coords`, `lines`, `inService`, `degree`, `inDegree` and `outDegree` (Transmission), `nodeBetweenness`, `community` (letter), `walkReachM`, and `pinsInRange` (`total`, then `<key>: { value: [count per station] }`) |
| `links` | parallel lists: `from`, `to`, `fromName`, `toName`, `type` (`transit` or `walking`), `minutes`, `linkBetweenness` |
| `communities` | `held`, then parallel lists: `names` (letters), `stations`, `stationsAccessible` (Transmission with the Transmission button on) or, with Heatmap or Max-Map on, `pinsAccessible` and `pinsAccessiblePercent` (as in the panel), `averageWeightMin`, `stationIds`, `stationNames`, and `pinsInRange` with the same split by metadata key |

Nothing is calculated for the file until the button is pressed. Betweenness is worked out then, whether or not the colours are on, over the links in service, by travel time (5.3). Pin counts are the pins in range of a station (the busiest platform is not used here: a pin in range of any platform counts once), after the Legend and Filter by.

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

**Network diagram**
- Only stations on lines in the data are drawn. Stops that no line serves have no dot.
- Betweenness depends on the minutes used as weights (ride time at the line's effective speed, walking time within a hub) and on which lines, hubs and stations are on. It is not normalised, so values from networks of different size are not comparable.
- A station out of service is removed and its line cut. A real closure may instead let trains run through without stopping, which this does not model. Two stations farther apart than the largest hub size (10 min) are never joined by walking across a gap.
- In-degree and out-degree describe the order in which a transmission from the origin reaches the stations. Travel is assumed symmetric (see above), so they say nothing about the direction of service.
- A station's pin count in the diagram is its busiest platform, not the number of different pins near the station, so it can be lower than the true station count.
- The force-directed layout is for reading structure. Distances in it mean nothing on the map.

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
- **How well does the network hold up if a station closes?** Open the network diagram, click the station to take it out of service, and compare the stations disconnected, the betweenness of its neighbours and, in Transmission, the stops in range and pins in range before and after. Raise the Transit Hub Size to see whether walking can bridge the gap.


**Chart measure.** The Remove Random, Next Girvan-Newman and Robustness Testing charts show **pins accessible** (share of all visible saved pins in range of a station in service) in Transportation mode. In Transmission mode every measure is recorded at every step - Pins accessible, Stations under transmission and Stations under transmission with pin access (each as a share of its whole) - and a dropdown in the chart header chooses which the bars, tooltip, copy table and robustness curves show; switching it needs no new run. The earlier "stations in service" fallback is no longer charted.
