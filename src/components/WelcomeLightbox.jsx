// ── WelcomeLightbox ───────────────────────────────────────────────────────────
// Serves dual purpose:
//   - helpOnly=false : onboarding screen (optional import)
//   - helpOnly=true  : help reference (shown when user clicks Help button)

import { useState } from 'react'
import { WIEN_LOGO, DEFAULT_DEST } from '../constants.jsx'

export default function WelcomeLightbox({ onClose, onStart, helpOnly, initialDest, initialBudget }) {
  const [importMode, setImportMode] = useState(false)
  const [importText, setImportText] = useState('')

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox welcome-lightbox">
        <div className="lightbox-header">
          <div className="welcome-title-row nav-title-main" style={{display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center"}}>
            {WIEN_LOGO}
            <span>Wien Social Data Map</span>
          </div>
          <button className="lightbox-close" onClick={onClose}>&#10005;</button>
        </div>

        <p className="lightbox-desc welcome-intro">
          This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Switch into Transmission mode to analyze transit reach from any origin: every reachable stop within your time budget shows a walking-radius circle, and the panel counts how many of your saved pins fall within range.
        </p>
        <strong style={{color:'#1e293b', fontSize: "14px"}}>Use cases:</strong>
        <ul className="welcome-usecases">
          <li><strong style={{color:'#334155'}}>Apartment hunting</strong> - find every neighborhood reachable from your workplace within your commute budget; color-code listings by preference</li>
          <li><strong style={{color:'#334155'}}>15-minute city analysis</strong> - set a residential address as origin and map which destinations fall within a self-sufficient radius by transit and foot</li>
          <li><strong style={{color:'#334155'}}>Event dispersal</strong> - approximate the transit corridors attendees use leaving a venue, based on reachable stops at a given time budget</li>
          <li><strong style={{color:'#334155'}}>Community planning</strong> - overlay OSM points of interest (shops, places of worship, clinics, parks) across selected districts to identify service gaps or clustering</li>
        </ul>

        {!helpOnly && !importMode && (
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

        {!helpOnly && importMode && (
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
                <p>This map visualizes Vienna's urban infrastructure - layering saved locations, district preferences, and OpenStreetMap data over Wiener Linien's U-Bahn and tram network. Switch into Transmission mode to analyze transit reach from any origin: every reachable stop within your time budget shows a walking-radius circle, and the panel counts how many of your saved pins fall within range.</p>
                <p style={{marginTop:'6px'}}><strong>Use cases:</strong> Apartment hunting &middot; 15-minute city analysis &middot; Event dispersal &middot; Community planning</p>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#127758; Map Mode</div>
                <p>The base layer for exploring Vienna. Switch the mode selector to MAP to hide transit overlays and focus on locations and districts.</p>
                <ul style={{margin:'4px 0 0 14px', fontSize:'12px', lineHeight:'1.7'}}>
                  <li><strong>Add pins</strong> - search an address in the top bar and click Save. Pins appear in the left panel where you can rename them, add a link, and color-code by preference. Click a pin name to fly to it; expand the chevron to edit or delete.</li>
                  <li><strong>OSM Overpass</strong> - open the OSM panel from the header, write an <a href="https://overpass-turbo.eu" target="_blank" rel="noopener noreferrer" style={{color:'#6366f1'}}>Overpass QL</a> query, and results are plotted as markers. Use <code style={{fontSize:'10px',background:'rgba(0,0,0,0.06)',padding:'1px 4px',borderRadius:'3px'}}>{'{{bbox}}'}</code> for the visible map bounds, or filter by district using the callout. Multiple named queries run in sequence and appear as separate sets in the panel.</li>
                  <li><strong>Import / Export</strong> - Export saves your pins and district preferences as JSON. Import restores a previous session; add <code style={{fontSize:'10px',background:'rgba(0,0,0,0.06)',padding:'1px 4px',borderRadius:'3px'}}>"integration": "update"</code> to merge rather than replace.</li>
                </ul>
              </div>
              <div className="help-section">
                <div className="help-section-title">&#128506; Districts</div>
                <p>Mark districts as preferred (+) or to avoid (-) from the Districts panel. The map shades them green or red. District preferences export with your session and can be used to scope Overpass queries.</p>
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
