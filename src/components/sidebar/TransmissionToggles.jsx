// ── TransmissionToggles ───────────────────────────────────────────────────────
// Top of the Transmission settings: the Multiple Origins and Transit Hubs buttons (with
// an eye that hides the hub circles while change-line transmission stays on), and the
// origin count with a list of the flagged saved pins.

import { useState } from 'react'
import { ChevronExpand, ChevronCollapse } from '../shared/Chevrons.jsx'
import { SavedPinEntry } from './SavedPinList.jsx'
import { BreakdownRows } from '../shared/Breakdown.jsx'

const EYE = 'M15.19,14.69q1.31-1.31 1.31-3.19T15.19,8.31T12,7T8.81,8.31T7.5,11.5t1.31,3.19T12,16t3.19-1.31ZM10.3,13.2q-0.7-0.7-0.7-1.7t0.7-1.7T12,9.1t1.7,0.7t0.7,1.7t-0.7,1.7T12,13.9t-1.7-0.7ZM5.07,17.26Q1.97,15.08 0.56,11.5Q1.97,7.92 5.07,5.74T12,3.56t6.93,2.18t4.51,5.76q-1.41,3.58-4.51,5.76T12,19.44T5.07,17.26ZM12,11.5Zm5.16,4.01q2.35-1.49 3.6-4.01q-1.25-2.51-3.6-4.01T12,6T6.84,7.49T3.24,11.5q1.25,2.51 3.6,4.01T12,17t5.16-1.49Z'

export function TransmissionToggles({ multiOn, onMulti, hubsOn, onHubs, hubsVisible, onHubsVisible }) {
  return (
    <div className="heatmap-toggle-row" style={{ marginTop: 0, alignItems: 'center' }}>
      <button className={`heatmap-toggle-btn${multiOn ? ' heatmap-on' : ' heatmap-off'}`}
        onClick={onMulti} aria-pressed={multiOn}
        title="Use several saved pins as origins">Multiple Origins</button>
      <button className={`heatmap-toggle-btn${hubsOn ? ' heatmap-on' : ' heatmap-off'}`}
        onClick={onHubs} aria-pressed={hubsOn}
        title={hubsOn ? 'Turn transit hubs off' : 'Let transmission change lines at hubs'}>Transit Hubs</button>
      {hubsOn && (
        <button className={`pin-filter-toggle${hubsVisible ? '' : ' off'}`}
          style={{ width: '22px', height: '22px' }}
          title={hubsVisible ? 'Hide hubs on the map' : 'Show hubs on the map'} aria-pressed={hubsVisible}
          onClick={() => onHubsVisible(!hubsVisible)}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" height="16px" width="16px" fill="currentColor"><path d={EYE} /></svg>
        </button>
      )}
    </div>
  )
}

// Number of origins, expandable into the flagged pins, shown like saved pin entries without the
// editor. Each has the count of pins in range of that origin (styled like the district count),
// whose breakdown shares its space with the pin's OSM data: opening one closes the other.
// Clicking a name goes to that pin in Saved pins; the flag removes it from the origins.
export function OriginsStat({ origins, metricColorOfPin, pinsByOrigin, rowsFor, metric, onGoTo, onToggleOrigin }) {
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState(null)   // { id, kind: 'pins' | 'osm' }
  const show = (id, kind) => panel?.id === id && panel.kind === kind
  return (
    <>
      <div className="stats-row pins-in-range-row" style={{ marginTop: '8px' }}>
        <span className="stat-num">{origins.length}</span>
        <span className="stat-lbl"> {origins.length === 1 ? 'origin' : 'origins'}</span>
        {origins.length > 0 && (
          <button className="pins-range-toggle" onClick={() => setOpen(v => !v)} title={open ? 'Collapse' : 'Expand'}>
            {open ? <ChevronCollapse /> : <ChevronExpand />}
          </button>
        )}
      </div>
      {origins.length === 0 && (
        <div style={{ color: '#94a3b8', fontSize: '12px' }}>Flag saved pins below to use them as origins</div>
      )}
      {open && origins.length > 0 && (
        <div className="pins-range-breakdown">
          {origins.map(pin => {
            const own = pinsByOrigin?.[pin.id]?.pins   // indices of the pins in range; unset while recounting
            const isOpen = show(pin.id, 'pins')
            return (
              <SavedPinEntry key={pin.id} compact pin={pin}
                dotColor={metricColorOfPin?.get(pin.id)}
                isOsmOpen={show(pin.id, 'osm')}
                setSavedOsmTooltipId={id => setPanel(id ? { id: pin.id, kind: 'osm' } : null)}
                multiOrigin isOrigin onToggleOrigin={onToggleOrigin}
                onFlyTo={onGoTo}
                badge={own && (
                  <button className={'dp-pin-count-btn' + (isOpen ? ' open' : '')}
                    onClick={() => setPanel(isOpen ? null : { id: pin.id, kind: 'pins' })}
                    title={isOpen ? 'Collapse' : `${own.length} pin${own.length !== 1 ? 's' : ''} in range of this origin`}>
                    <span className="dp-pin-count-num">{own.length}</span>
                    <span className="dp-pin-count-chevron">{isOpen ? '▾' : '▸'}</span>
                  </button>
                )}
                below={own && isOpen && (
                  <div className="dp-pin-breakdown">
                    <div className="dp-pin-breakdown-total">
                      PINS IN RANGE <span style={{ color: '#334155', fontWeight: 700 }}>{own.length}</span>
                    </div>
                    <BreakdownRows key={metric} variant="panel" rows={rowsFor(own)()} />
                  </div>
                )} />
            )
          })}
        </div>
      )}
    </>
  )
}
