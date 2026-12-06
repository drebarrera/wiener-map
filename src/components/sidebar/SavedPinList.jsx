// ── SavedPinList ──────────────────────────────────────────────────────────────
// Left-panel section showing the list of saved pins with:
//   - header with collapse toggle and Clear All
//   - metadata filter controls (key/value dropdowns, combinators)
//   - per-pin rows: label, OSM data tooltip, link icon, expand toggle
//   - expanded pin editor: rename, link, color picker, delete
//
// Stateless: all state lives in App. Scroll-to and highlight are driven by the
// effect in App that watches scrollToPinId; pinListRef is attached here so that
// effect can querySelector into this list.
//
//   listedPins : the saved pins that pass the Legend and "Filter by"
//   places     : every saved pin as a metrics "place", for the filter options

import InfoTip from '../shared/InfoTip.jsx'
import { ChevronExpand, ChevronCollapse } from '../shared/Chevrons.jsx'
import { PIN_COLORS } from '../../config/constants.js'
import { TOOLTIPS } from '../../config/tooltips.js'
import { listKeys, listValues } from '../../metrics/analysis/places.js'
import { NO_VALUE, COLOR_KEY } from '../../utils/data/pinFilters.js'

// Always shown, so a filter can be changed even when it hides every pin
function PinFilters({ places, pinFilters, setPinFilters, open, setOpen }) {
  const metaKeys = listKeys(places)
  // A selected key or value stays listed after its last pin is gone
  const withSelected = (options, selected) =>
    selected && selected !== NO_VALUE && !options.includes(selected) ? [...options, selected] : options

  const updateFilter = (index, next) => setPinFilters(prev => prev.map((x, i) => i === index ? next(x) : x))

  return (
    <div className="pin-filter-section">
      <div className="pin-filter-header" onClick={() => setOpen(o => !o)} style={{cursor:'pointer'}}>
        <span className="pin-filter-title">
          <span className="pin-filter-chevron">{open ? <ChevronCollapse size="11px" /> : <ChevronExpand size="11px" />}</span> Filter by
        </span>
        {pinFilters.length > 0 && (
          <button className="pin-filter-clear-all" onClick={e => { e.stopPropagation(); setPinFilters([]) }}>clear all</button>
        )}
      </div>
      {open && <>
        {pinFilters.map((f, fi) => (
          <div key={fi} className={`pin-filter-row${f.hidden ? ' pin-filter-row--off' : ''}`}>
            <select className="pin-filter-combinator" value={f.combinator || '&'}
              onChange={e => updateFilter(fi, x => ({ ...x, combinator: e.target.value }))}>
              <option value="&">&</option>
              <option value="|">|</option>
              <option value="&!">&!</option>
              <option value="|!">|!</option>
            </select>
            <select className="pin-filter-select" value={f.key}
              onChange={e => updateFilter(fi, x => ({ ...x, combinator: x.combinator || '&', key: e.target.value, value: '' }))}>
              <option value="">— key —</option>
              <option value={COLOR_KEY}>COLOR</option>
              {withSelected(metaKeys, f.key === COLOR_KEY ? '' : f.key).map(k => <option key={k} value={k}>{k}</option>)}
            </select>
            {f.key && (
              <select className="pin-filter-select" value={f.value}
                onChange={e => updateFilter(fi, x => ({ ...x, value: e.target.value }))}>
                <option value="">— any —</option>
                {f.key === COLOR_KEY
                  ? PIN_COLORS.filter(c => places.some(p => p.colorId === c.id) || c.label === f.value)
                      .map(c => <option key={c.id} value={c.label}>{c.label}</option>)
                  : <>
                      {withSelected(listValues(places, f.key), f.value).map(v => <option key={v} value={v}>{v}</option>)}
                      <option value={NO_VALUE}>No Value</option>
                    </>}
              </select>
            )}
            <button className={`pin-filter-toggle${f.hidden ? ' off' : ''}`}
              title={f.hidden ? 'Show this filter' : 'Hide this filter'} aria-pressed={!f.hidden}
              onClick={() => updateFilter(fi, x => ({ ...x, hidden: !x.hidden }))}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="14px" width="14px" fill="currentColor"><path d="M15.19,14.69q1.31-1.31 1.31-3.19T15.19,8.31T12,7T8.81,8.31T7.5,11.5t1.31,3.19T12,16t3.19-1.31ZM10.3,13.2q-0.7-0.7-0.7-1.7t0.7-1.7T12,9.1t1.7,0.7t0.7,1.7t-0.7,1.7T12,13.9t-1.7-0.7ZM5.07,17.26Q1.97,15.08 0.56,11.5Q1.97,7.92 5.07,5.74T12,3.56t6.93,2.18t4.51,5.76q-1.41,3.58-4.51,5.76T12,19.44T5.07,17.26ZM12,11.5Zm5.16,4.01q2.35-1.49 3.6-4.01q-1.25-2.51-3.6-4.01T12,6T6.84,7.49T3.24,11.5q1.25,2.51 3.6,4.01T12,17t5.16-1.49Z"/></svg>
            </button>
            <button className="pin-filter-remove" onClick={() => setPinFilters(prev => prev.filter((_, i) => i !== fi))}>✕</button>
          </div>
        ))}
        <button className="pin-filter-add" onClick={() => setPinFilters(prev => [...prev, {combinator: '&', key: '', value: ''}])}>+ Add filter</button>
      </>}
    </div>
  )
}

// compact: the row only (dot, name, OSM data, link, origin flag), without the editor; used for the origins list
export function SavedPinEntry({
  compact, badge, below, pin, dotColor, highlighted, isExpanded, setExpandedPinId, isOsmOpen, setSavedOsmTooltipId,
  multiOrigin, isOrigin, onToggleOrigin,
  onFlyTo, onRename, onLink, onColor, onDelete,
}) {
  const c = PIN_COLORS.find(x => x.id === pin.colorId) || PIN_COLORS[0]

  return (
    <div data-pin-id={pin.id} className={`saved-pin-entry${highlighted ? ' pin-highlight' : ''}`}>
      <div className="saved-pin-row">
        <span className="saved-pin-dot" style={{ color: dotColor || c.fill }}>&#9679;</span>
        <span className="saved-pin-label" onClick={() => onFlyTo(pin)}>
          {pin.name || pin.label.split(',')[0]}
        </span>
        {badge}
        {pin.metadata && (
          <button className="pin-data-btn" title="View OSM data"
            onClick={() => setSavedOsmTooltipId(isOsmOpen ? null : pin.id)}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor"><path d="M6,13.86h8v-2H6v2Zm0-3H18v-2H6v2Zm0-3H18v-2H6v2Zm6,14.62L9.11,18.21H4.17q-1.11,0-1.88-0.77T1.52,15.56V4.17q0-1.11 0.77-1.88T4.17,1.52H19.83q1.11,0 1.88,0.77t0.77,1.88V15.56q0,1.11-0.77,1.88t-1.88,0.77H14.87L12,22.48Zm0-4.74l1.47-2.16h6.37V4.16H4.16V15.58h6.37L12,17.74Zm0-7.88Z"/></svg>
          </button>
        )}
        {pin.link && (
          <a href={pin.link.startsWith('http') ? pin.link : 'https://' + pin.link}
            target="_blank" rel="noopener noreferrer"
            className="pin-link-icon" title={pin.link}
            onClick={e => e.stopPropagation()}>&#8599;</a>
        )}
        {multiOrigin && (
          <button className="pin-toggle-btn" aria-pressed={isOrigin}
            style={{ fontSize: '13px', color: isOrigin ? '#6366f1' : '#94a3b8' }}
            title={isOrigin ? 'Remove from origins' : 'Use as an origin'}
            onClick={() => onToggleOrigin(pin.id)}>&#9873;</button>
        )}
        {!compact && <button
          className={`pin-toggle-btn${isExpanded ? ' open' : ''}`}
          onClick={() => setExpandedPinId(isExpanded ? null : pin.id)}
          title={isExpanded ? 'Collapse' : 'Edit pin'}>
          {isExpanded ? '▼' : '▶'}
        </button>}
      </div>

      {/* OSM tag data */}
      {isOsmOpen && pin.metadata && (
        <div className="overpass-data-box">
          <div className="overpass-data-title">OSM {pin.osmType} · <a href={`https://www.openstreetmap.org/${pin.osmType}/${pin.osmId}`} target="_blank" rel="noopener noreferrer" style={{color:'#6366f1',fontSize:'10px'}}>view &#8599;</a></div>
          {Object.entries(pin.metadata).length === 0
            ? <div style={{color:'#64748b',fontSize:'10px'}}>No tags</div>
            : Object.entries(pin.metadata).map(([k,v]) => (
                <div key={k} className="overpass-tag-row">
                  <span className="overpass-tag-key">{k}</span>
                  <span className="overpass-tag-val">{v}</span>
                </div>
              ))
          }
        </div>
      )}

      {below}

      {/* Expanded editor */}
      {!compact && isExpanded && (
        <div className="pin-editor">
          <input className="pin-name-input" value={pin.name || ''}
            placeholder="Rename pin..." autoFocus
            onChange={e => onRename(pin.id, e.target.value)} />
          <input className="pin-name-input" value={pin.link || ''}
            placeholder="Add a link (optional)..."
            onChange={e => onLink(pin.id, e.target.value)} />
          <div className="pin-editor-footer">
            <div className="pin-color-row">
              {PIN_COLORS.map(col => (
                <button key={col.id}
                  className={`color-swatch${pin.colorId === col.id ? ' selected' : ''}`}
                  style={{ background: col.fill, borderColor: pin.colorId === col.id ? '#fff' : col.fill }}
                  title={col.label} onClick={() => onColor(pin.id, col.id)} />
              ))}
            </div>
            <button className="pin-delete-btn" onClick={() => onDelete(pin.id)} title="Delete pin">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="24px" width="24px" fill="currentColor"><path d="M7,21q-0.82,0-1.41-0.59T5,19V6H4V4H9V3h6V4h5V6H19V19q0,0.82-0.59,1.41T17,21H7ZM17,6H7V19H17V6ZM9,17h2V8H9v9Zm4,0h2V8H13v9ZM7,6V19V6Z"/></svg>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function SavedPinList({
  listedPins,
  metricColorOfPin,
  places,
  pinFilters,
  setPinFilters,
  pinFilterOpen,
  setPinFilterOpen,
  pinListRef,
  highlightPinId,
  expandedPinId,
  setExpandedPinId,
  savedOsmTooltipId,
  setSavedOsmTooltipId,
  savedPinsOpen,
  setSavedPinsOpen,
  multiOrigin,
  originPinIds,
  onToggleOrigin,
  onFlyTo,
  onRename,
  onLink,
  onColor,
  onDelete,
  onClearAll,
}) {
  return (
    <div className="sp-section mobile-full">
      <div className="collapsible-header sp-label" onClick={() => setSavedPinsOpen(o => !o)} style={{cursor:'pointer',marginBottom:'4px',justifyContent:'space-between'}}>
        <span className="collapsible-chevron">{savedPinsOpen ? '▾' : '▸'}</span>
        <span>&#128205; Saved pins</span>
        <InfoTip text={TOOLTIPS.savedPins} />
        <button
          className="pin-visibility-btn pin-clear-all-btn"
          onClick={e => { e.stopPropagation(); onClearAll(listedPins.map(pin => pin.id)) }}
          disabled={listedPins.length === 0}
          title="Delete the saved pins listed below"
        >Clear All</button>
      </div>

      {savedPinsOpen && <>
        <PinFilters
          places={places}
          pinFilters={pinFilters}
          setPinFilters={setPinFilters}
          open={pinFilterOpen}
          setOpen={setPinFilterOpen}
        />
        <div className="saved-pins-list" ref={pinListRef}>
          {listedPins.map(pin => (
            <SavedPinEntry
              key={pin.id}
              pin={pin}
              dotColor={metricColorOfPin?.get(pin.id)}
              highlighted={highlightPinId === pin.id}
              isExpanded={expandedPinId === pin.id}
              setExpandedPinId={setExpandedPinId}
              isOsmOpen={savedOsmTooltipId === pin.id}
              setSavedOsmTooltipId={setSavedOsmTooltipId}
              multiOrigin={multiOrigin}
              isOrigin={originPinIds.has(pin.id)}
              onToggleOrigin={onToggleOrigin}
              onFlyTo={onFlyTo}
              onRename={onRename}
              onLink={onLink}
              onColor={onColor}
              onDelete={onDelete}
            />
          ))}
        </div>
      </>}
    </div>
  )
}
