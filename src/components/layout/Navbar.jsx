// ── Navbar ────────────────────────────────────────────────────────────────────
// Top navigation bar: app title/logo, POI address search + Save button,
// and the OSM / Import / Export / Capture / Help action buttons.

import GeoSearch from '../map/GeoSearch.jsx'
import WienLogo from '../shared/WienLogo.jsx'

const GITHUB_URL = 'https://github.com/drebarrera/wiener-map'

export default function Navbar({
  poiGeoSearchRef,
  onPoiSelect,
  onPoiClear,
  pendingPoi,
  onSavePin,
  onHelp,
  onExport,
  onImport,
  onOverpass,
  onScreenshot,
  overpassSearching,
  importing,
  exporting,
}) {
  return (
    <nav className="navbar">
      <div className="welcome-title-row nav-title-main" style={{display:'flex', flexDirection:'row', alignItems:'center', justifyContent:'center'}}>
        <WienLogo />
        <span>Wien Social Data Map</span>
      </div>

      <div className="poi-search-wrap" ref={poiGeoSearchRef}>
        <GeoSearch
          placeholder="Drop a pin anywhere..."
          icon="&#128205;"
          iconColor="#6366f1"
          onSelect={onPoiSelect}
          onClear={onPoiClear}
          onRegisterClear={fn => { poiGeoSearchRef.current = { _clear: fn } }}
        />
        <button
          className={`save-pin-btn${pendingPoi ? ' active' : ''}`}
          onClick={onSavePin}
          disabled={!pendingPoi}
          title="Save this pin"
        >
          Save
        </button>
      </div>

      <div className="nav-actions nav-actions-btns">
        <button className="nav-btn overpass-btn" title="Overpass Query" onClick={onOverpass}>
          <span style={{fontSize:'11px', fontWeight:600, letterSpacing:'0.03em', color: overpassSearching ? '#334155' : '#64748b', marginRight:'3px'}}>OSM</span>
          {overpassSearching
            ? <span className="overpass-spinner" />
            : <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="#94a3b8">
                <path d="M19.57,21.54l-6.4-6.4q-0.74,0.54-1.7,0.87T9.39,16.33q-2.85,0-4.84-1.99T2.56,9.5T4.55,4.66T9.39,2.67t4.84,1.99T16.21,9.5q0,1.13-0.32,2.08t-0.87,1.68l6.41,6.43l-1.87,1.85ZM9.39,13.67q1.75,0 2.96-1.21T13.56,9.5T12.35,6.54T9.39,5.33T6.43,6.54T5.21,9.5t1.21,2.96t2.96,1.21Z"/>
              </svg>
          }
        </button>
        <button className="nav-btn import-btn" onClick={onImport} disabled={importing}>
          Import
          {importing && <span className="overpass-spinner" />}
        </button>
        <button className="nav-btn import-btn" onClick={onExport} disabled={exporting}>
          Export
          {exporting && <span className="overpass-spinner" />}
        </button>
        <button className="nav-btn screenshot-btn" onClick={onScreenshot} title="Capture">
          Capture
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="14px" width="14px" fill="currentColor" style={{display:'block'}}>
            <path d="M12,17.61q1.92,0 3.27-1.34T16.61,13T15.27,9.73T12,8.39T8.73,9.73T7.39,13t1.34,3.27T12,17.61Zm0-2.37q-0.95,0-1.6-0.65T9.75,13t0.65-1.6T12,10.75t1.6,0.65T14.25,13T13.6,14.6T12,15.25ZM4.17,21.48q-1.11,0-1.88-0.77T1.52,18.83V7.17q0-1.11 0.77-1.88T4.17,4.52H6.9l2.05-2h6.11l2.05,2h2.73q1.11,0 1.88,0.77t0.77,1.88V18.83q0,1.11-0.77,1.88t-1.88,0.77H4.17Zm0-2.65H19.83V7.17H15.99l-1.98-2H10.03l-2.07,2H4.17V18.83ZM12,13Z"/>
          </svg>
        </button>
        <button className="nav-btn help-btn" onClick={onHelp}>
          Help <span className="help-btn-icon">?</span>
        </button>
        <a className="nav-github" href={GITHUB_URL} target="_blank" rel="noopener noreferrer" title="View the project on GitHub" aria-label="GitHub">
          <svg viewBox="0 0 73 73" width="26" height="26" aria-hidden="true">
            <rect x="2" y="2" width="69" height="69" rx="14" fill="#6366f1" />
            <path transform="translate(2 2)" fill="#fff" d="M58.307 21.428q-3.617-6.195-9.812-9.812Q42.299 8.001 34.96 8q-7.337 0-13.533 3.616t-9.812 9.812T8 34.961q0 8.812 5.143 15.85 5.143 7.04 13.287 9.742.948.175 1.405-.246.456-.421.456-1.052l-.018-1.896a314 314 0 0 1-.018-3.124l-.807.14q-.772.14-1.949.123a15 15 0 0 1-2.44-.246 5.45 5.45 0 0 1-2.351-1.053 4.45 4.45 0 0 1-1.545-2.158l-.35-.808q-.352-.807-1.107-1.79-.754-.984-1.527-1.334l-.245-.176a2.6 2.6 0 0 1-.457-.422 2 2 0 0 1-.315-.491q-.106-.246.175-.405.281-.157 1.018-.157l.702.105q.702.14 1.738.843a5.7 5.7 0 0 1 1.702 1.825q.808 1.439 1.949 2.194 1.14.755 2.299.755 1.158 0 2-.175a7 7 0 0 0 1.58-.527q.317-2.353 1.72-3.616-2-.211-3.598-.632-1.596-.422-3.3-1.37t-2.826-2.352-1.842-3.686-.72-5.266q0-4.248 2.774-7.232-1.3-3.195.245-7.161 1.019-.316 3.02.473 2 .79 2.93 1.352t1.493.948a25 25 0 0 1 6.74-.912q3.476 0 6.741.912l1.334-.842q1.369-.843 3.23-1.545t2.844-.386q1.58 3.968.28 7.161 2.774 2.984 2.774 7.232 0 2.984-.72 5.283t-1.86 3.687-2.844 2.334q-1.703.948-3.3 1.37-1.597.421-3.598.632 1.825 1.58 1.825 4.985v7.407q0 .631.44 1.052.438.42 1.386.246 8.145-2.703 13.288-9.742 5.142-7.038 5.142-15.85-.001-7.335-3.616-13.532" />
          </svg>
        </a>
      </div>
    </nav>
  )
}
