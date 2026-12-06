// Help text shown in the (i) tooltips next to each sidebar section.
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
  networkLayout: 'Geographic puts stations where they are on the map. Force-directed pulls linked stations together, so clusters show.',
  networkLines: 'Turn lines off to remove them from this view only. The app does not change.',
  networkSettings: 'Colors the stations. Heatmap: pins in range. Max-Map: the most common Breakdown Metric value in range. Node Betweenness: how many shortest routes pass through a station. Transmission: walking time left.',
  networkLinkSettings: 'Colors the links. Link Weights: minutes. Edge Betweenness: how many shortest routes use a link.',
  networkStats: 'Stations are the dots, links join them. Click a station or a link on the graph to take it out of service and see what breaks. Click again to restore it.',
  networkCommunities: 'A community is a group of stations that links still join. Take links out (Next Girvan-Newman does it by highest betweenness) to split the network into communities.',
  networkOrigins: 'The origins set in the app. Hover one to see its closest station.',
}
