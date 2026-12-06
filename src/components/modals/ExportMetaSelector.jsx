// ── ExportMetaSelector ────────────────────────────────────────────────────────
// Collapsible callout in the Export modal for choosing which metadata keys are
// written to the JSON. Selection and open state live in App so they persist
// across modal open/close cycles.

import { ChevronExpand, ChevronCollapse } from '../shared/Chevrons.jsx'

// footer: optional content kept inside the callout, below the header row and the key list (so it stays when collapsed)
export default function ExportMetaSelector({ allKeys, selectedKeys, setSelectedKeys, open, setOpen, none, setNone, footer = null }) {
  if (allKeys.length === 0) return footer ? <div className="op-district-callout" style={{marginBottom:'10px', padding:'8px 10px'}}>{footer}</div> : null
  const activeCount = selectedKeys.filter(k => k !== '').length

  return (
    <div className="op-district-callout" style={{marginBottom:'10px'}}>
      <button className="op-callout-toggle" onClick={() => setOpen(v => !v)}>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="13px" width="13px" fill="currentColor" style={{flexShrink:0}}>
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
        </svg>
        <span>Metadata export{none ? ' · none' : activeCount > 0 ? ` · ${activeCount} key${activeCount > 1 ? 's' : ''}` : ' · all keys'}</span>
        {open
          ? <ChevronCollapse style={{marginLeft:'auto',flexShrink:0}} />
          : <ChevronExpand style={{marginLeft:'auto',flexShrink:0}} />
        }
      </button>
      {open && (
        <div className="op-callout-body">
          <label className="export-check" style={{paddingTop:'10px'}}>
            <input type="checkbox" checked={none} onChange={e => setNone(e.target.checked)} />
            Export no metadata
          </label>
          <div className="op-callout-panel-label" style={{paddingTop:'10px', opacity: none ? 0.5 : 1}}>
            {none ? 'No metadata will be exported. Untick the box above to choose keys.' : activeCount === 0
              ? 'All metadata keys will be exported. Add keys below to export a subset.'
              : 'Only the selected metadata keys will be exported.'}
          </div>
          {!none && selectedKeys.map((k, i) => (
            <div key={i} className="pin-filter-row" style={{marginTop:'6px'}}>
              <select
                className="pin-filter-select"
                value={k}
                onChange={e => setSelectedKeys(prev => prev.map((x, j) => j === i ? e.target.value : x))}
              >
                <option value="">— select key —</option>
                {allKeys.map(mk => <option key={mk} value={mk}>{mk}</option>)}
              </select>
              <button className="pin-filter-remove" onClick={() => setSelectedKeys(prev => prev.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          {!none && <button className="pin-filter-add" style={{marginTop:'6px'}} onClick={() => setSelectedKeys(prev => [...prev, ''])}>+ Add metadata key</button>}
        </div>
      )}
      {footer && <div style={{ padding: '8px 10px 10px' }}>{footer}</div>}
    </div>
  )
}
