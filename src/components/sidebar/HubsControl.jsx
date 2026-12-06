// ── HubsControl ───────────────────────────────────────────────────────────────
// The Transit Hub Size slider with the hub count. Shown while Transit Hubs is on
// (the toggle itself lives in TransmissionToggles). The slider's walk time and
// distance sit to the right of it, like the time budget slider.

import InfoTip from '../shared/InfoTip.jsx'
import { CountStat } from '../shared/Breakdown.jsx'
import { HUB_MAX_MIN, walkMetres } from '../../config/constants.js'
import { TOOLTIPS } from '../../config/tooltips.js'
import { formatMetricDist } from '../../utils/data/format.js'

// onAdjust(true|false), optional: told while the slider is being used, so a view can show the hubs
export default function HubsControl({ hubMin, onChange, hubCount, onAdjust }) {
  return (
    <>
      <div className="sp-label" style={{ marginTop: '8px' }}>
        Transit Hub Size
        <InfoTip text={TOOLTIPS.hubs} />
      </div>
      <div className="slider-row">
        <input type="range" min={0} max={HUB_MAX_MIN} step={1} value={hubMin}
          style={{ '--pct': `${(hubMin / HUB_MAX_MIN * 100).toFixed(1)}%` }}
          onChange={e => onChange(Number(e.target.value))}
          onPointerDown={() => onAdjust?.(true)} onPointerUp={() => onAdjust?.(false)} onPointerCancel={() => onAdjust?.(false)}
          onKeyDown={() => onAdjust?.(true)} onKeyUp={() => onAdjust?.(false)} onBlur={() => onAdjust?.(false)}
          className="slider" />
        <span className="slider-val" style={{ minWidth: '84px' }}>
          {hubMin} min &middot; {formatMetricDist(walkMetres(hubMin))}
        </span>
      </div>
      <CountStat count={hubCount} label="hubs" />
    </>
  )
}
