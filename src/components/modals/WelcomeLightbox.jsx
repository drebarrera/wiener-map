// ── WelcomeLightbox ───────────────────────────────────────────────────────────
// Serves dual purpose:
//   - helpOnly=false : onboarding screen (optional import)
//   - helpOnly=true  : help reference (shown when user clicks Help button)
//   - mobile=true    : intro with a "not available on mobile" notice; it cannot
//                      be dismissed and offers no way into the app

import { useState } from 'react'
import { DEFAULT_DEST } from '../../config/constants.js'
import WienLogo from '../shared/WienLogo.jsx'

export default function WelcomeLightbox({ onClose, onStart, helpOnly, mobile, initialDest, initialBudget }) {
  const [importMode, setImportMode] = useState(false)
  const [importText, setImportText] = useState('')

  return (
    <div className="lightbox-overlay" onClick={e => { if (!mobile && e.target === e.currentTarget) onClose() }}>
      <div className="lightbox welcome-lightbox">
        {mobile && (
          <div className="mobile-callout" role="alert">
            <strong>Not available on mobile.</strong> Please open this app on a desktop or laptop computer.
          </div>
        )}
        <div className="lightbox-header">
          <div className="welcome-title-row nav-title-main" style={{display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center"}}>
            <WienLogo />
            <span>Wien Social Data Map</span>
          </div>
          {!mobile && <button className="lightbox-close" onClick={onClose}>&#10005;</button>}
        </div>

        <p className="lightbox-desc welcome-intro">
          This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Explore it in Map, Transportation or Transmission mode to compare, count and analyze your saved pins.
        </p>
        <strong style={{color:'#1e293b', fontSize: "14px", marginTop: "8px"}}>Use cases</strong>
        <ul className="welcome-usecases">
          <li><strong style={{color:'#334155'}}>Apartment hunting</strong> - find every neighborhood reachable from your workplace within your commute budget; color-code listings by preference</li>
          <li><strong style={{color:'#334155'}}>15-minute city analysis</strong> - set a residential address as origin and map which destinations fall within a self-sufficient radius by transit and foot</li>
          <li><strong style={{color:'#334155'}}>Event dispersal</strong> - approximate the transit corridors attendees use leaving a venue, based on reachable stops at a given time budget</li>
          <li><strong style={{color:'#334155'}}>Community planning</strong> - overlay OSM points of interest (shops, places of worship, clinics, parks) across selected districts to identify service gaps or clustering</li>
        </ul>

        {!helpOnly && !mobile && !importMode && (
          <>
            <div className="lightbox-actions welcome-actions">
              <button className="lightbox-btn" onClick={() => setImportMode(true)}>
                Import previous session
              </button>
              <button className="lightbox-btn primary" onClick={() => onStart({ dest: initialDest || DEFAULT_DEST, budget: initialBudget || 30 })}>
                Get started &#8594;
              </button>
            </div>
          </>
        )}

        {!helpOnly && !mobile && importMode && (
          <>
            <div style={{display:'flex', justifyContent:'space-between', gap:'8px'}}>
              <button className="lightbox-btn" onClick={() => setImportMode(false)}>&#8592; Back</button>
              <button className="lightbox-btn" onClick={async () => {
                const r = await fetch('/demo.json'); const txt = await r.text()
                setImportText(txt)
              }}>Load demo data</button>
            </div>
            <p className="lightbox-desc">Paste a previously exported JSON to restore your pins and district preferences.</p>
            <textarea className="lightbox-textarea"
              style={{minHeight: '52px'}}
              value={importText}
              placeholder='{"savedPins": [...], "sentiment": {...}}'
              onChange={e => setImportText(e.target.value)}
              spellCheck={false} />
            <div className="lightbox-actions">
              <button className="lightbox-btn primary" onClick={() => onStart({ dest: initialDest || DEFAULT_DEST, budget: initialBudget || 30, importJson: importText })}>
                Import &amp; start
              </button>
            </div>
          </>
        )}

        {helpOnly && (
          <>
            <div className="help-sections">
              <div className="help-section">
                <strong style={{color:'#1e293b', fontSize: "14px", marginTop: "8px"}}>Modes</strong>
                <div className="help-section-title">&#128506; Map Mode</div>
                <p>The base layer for exploring Vienna. Switch the mode selector to MAP to hide transit overlays and focus on locations and districts.</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Add pins</strong> - search an address in the top bar and click Save. Pins appear in the left panel where you can rename them, add a link, and color-code by preference. Click a pin name to fly to it; expand the chevron to edit or delete.</li>
                  <li><strong>OSM Overpass</strong> - open the OSM panel from the header, write an <a href="https://overpass-turbo.eu" target="_blank" rel="noopener noreferrer" style={{color:'#6366f1'}}>Overpass QL</a> query, and results are plotted as markers. Use <code style={{fontSize:'10px',background:'rgba(0,0,0,0.06)',padding:'1px 4px',borderRadius:'3px'}}>{'{{bbox}}'}</code> for the visible map bounds, or filter by district using the callout. Multiple named queries run in sequence and appear as separate sets in the panel.</li>
                  <li><strong>Import / Export</strong> - Export saves your pins and district preferences as JSON. Import restores a previous session; add <code style={{fontSize:'10px',background:'rgba(0,0,0,0.06)',padding:'1px 4px',borderRadius:'3px'}}>"integration": "update"</code> to merge rather than replace.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#128650; Transportation Mode</div>
                <p>Everything in Map Mode, but with the Wiener Linien U-Bahn and tram network overlaid. Stops appear as markers; clicking one opens a popup with the lines serving that stop and the saved pins within walking range.</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Walk radius</strong> - use the slider in the left panel to set how far you're willing to walk from a stop. The popup pin count updates live.</li>
                  <li><strong>Stop popup</strong> - click any stop to see which lines serve it and how many of your saved pins fall within the walk radius.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#x2B55; Transmission Mode</div>
                <p>Everything in Transportation Mode, but with transit distance from your origin at a fixed time budget. The network "transmits" outward from the origin point and shows you exactly how far you can get by taking transit and then walking from the exit stop.</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Set your origin and time budget</strong> - search an address in the top bar; the nearest stop becomes your departure point. Use the slider to control the total transit + walk time.</li>
                  <li><strong>Reachable circles</strong> - stops within your budget show a walking-radius circle showing how far you can get by transit then walking from the exit stop.</li>
                  <li><strong>Transit Hubs</strong> - let the reach change lines where lines cross, split or end, or stations are a short walk apart (set the Transit Hub Size). Click a hub for its time to arrive and the directions each line covers. The eye button hides the circles.</li>
                  <li><strong>Multiple Origins</strong> - flag saved pins as origins instead of searching one. The origins list counts the pins in range of each, split by the Breakdown Metric.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#128376; Network Discovery</div>
                <p>The graph button in the Transportation or Transmission settings opens Network Discovery: the transit network drawn as a graph, with each station a dot and each ride or walk a link. It starts from your app settings, and changing things there never changes the app.</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Layout</strong> - Geographic puts stations on the map. Force-directed pulls linked stations together so clusters show; drag a station to move it.</li>
                  <li><strong>Lines, Transit Hubs, Communities</strong> - switch lines off, add walking links between nearby stations (the hub size slider shows the hubs while you drag it), and outline the communities (with Communities off, the districts are outlined instead). The Community Formation section becomes a Districts section with the same layout.</li>
                  <li><strong>Node Settings</strong> - color stations by Heatmap, Max-Map (the most common Breakdown Metric value in range), Node Betweenness, or Transmission (walking time left).</li>
                  <li><strong>Link Settings</strong> - color links by Link Weights (minutes) or Edge Betweenness (how many shortest routes use a link).</li>
                  <li><strong>Robustness test</strong> - click a station to take it out of service, like a closure in the snow. Click a link to step it through ride, walk (only with Transit Hubs on, and only if the stations are within the hub size), removed, and back to ride. Removed links show as red dots. Pin counts and transmission update.</li>
                  <li><strong>Community Formation</strong> - the communities are groups of stations that links still join. Each community lists its stations, average link weight and pins in range.</li>
                  <li><strong>Capture and export</strong> - save the graph or the whole panel as an image, or Export Network Discovery as a JSON file with the network, its statistics, the stations, links and communities, and (in Transmission) the origins and their closest stations. Choose the metadata keys to break pin counts down by.</li>
                  <li><strong>It remembers</strong> - close it to change something in the app, or to switch between Transportation and Transmission, and it reopens as you left it, with the figures updated. Reloading the page starts it afresh.</li>
                </ul>
              </div>
              <strong style={{color:'#1e293b', fontSize: "14px", marginTop: "8px"}}>Using the App</strong>
              <div className="help-section">
                <div className="help-section-title">Legend and Saved Pins</div>
                <p>The Legend (Positive / Negative / Neutral) hides saved pins in districts of that kind. The Saved Pins panel has a <strong>Filter by</strong> control that matches whole metadata values, ignoring capitals; <strong>No Value</strong> finds pins without the key. A saved pin has to pass both to be shown:</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Map, list and counts</strong> - filtered-out pins leave the map, the pin list, the heatmap and every count. Clear All deletes only the pins listed, then clears the Filter by rows (the Breakdown Metric stays as it is).</li>
                  <li><strong>OSM results</strong> - results always stay on the map and in their list. The Legend leaves them out of the in-range counts only. Save All saves every result.</li>
                  <li><strong>Export</strong> - filtered-out pins are not exported, and importing the file will not bring them back. The metadata key selector narrows which fields are written out.</li>
                  <li><strong>Breakdown Metric</strong> - choose Color or a metadata key to split the counts, including Districts, Lines and stop popups.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">Heatmap</div>
                <p>Toggle the Heatmap button to overlay a density layer derived from your saved pins. Behavior adapts to the active mode:</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Map Mode</strong> - shows raw pin density across the city; hotter areas have more saved pins.</li>
                  <li><strong>Transportation Mode</strong> - each stop is coloured by the pins within your walk radius of it, surfacing the stops with the most pins nearby.</li>
                  <li><strong>Transmission Mode</strong> - only pins inside a reachable walking circle contribute, so the heatmap reflects what's actually transit-accessible within your time budget.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">Districts</div>
                <p>Mark districts as preferred (+) or to avoid (-) from the Districts panel. The map shades them green or red. Each district row tracks the number of saved pins located within it. District preferences export with your session and can be used to scope Overpass queries.</p>
              </div>
            </div>
            <div className="lightbox-actions">
              <button className="lightbox-btn primary" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
