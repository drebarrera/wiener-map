// ── RobustnessChart ───────────────────────────────────────────────────────
// The result of a set of robustness tests, drawn over the bottom of the network diagram in the style of
// the app's charts. Two views, as in the app's bar charts:
//   - the curve (default): the share counted (y) as more stations are taken out (x), the median of the
//     tests as a dashed line, the band from the 10th to the 90th percentile behind it, and the threshold;
//   - Distribution: how many tests needed each number of stations taken out before the share fell under
//     the threshold, from the fewest to the most any test needed, with a dashed line at the median.
//
// ks: the numbers of stations taken out each test was measured at; curves: one list of shares per test

import { useEffect, useRef, useState } from 'react'
import { axisTicks } from '../../utils/charts/axisTicks.js'
import { distribution, BINS, BIN_OPTIONS } from '../../metrics/analysis/distribution.js'
import { crossing } from '../../metrics/transit/robustness.js'
import DistributionIcon from '../shared/DistributionIcon.jsx'
import { ReplayIcon, MetricSelect } from './RemovalChart.jsx'
import { saveSvgImage } from '../../utils/charts/saveSvgImage.js'

const H = 300
const M = { left: 44, right: 16, top: 34, bottom: 48 }
const FILL = '#a5b4fc'     // light purple
const MEDIAN = '#6366f1'   // primary purple

const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo)
}

export default function RobustnessChart({ ks, curves, running, label, metricPick, threshold, step, onThreshold, onAdd, onRedo, onClose }) {
  const box = useRef(null)
  const svgNode = useRef(null)
  const [width, setWidth] = useState(800)
  const [bins, setBins] = useState(BINS)
  const [histogram, setHistogram] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    setWidth(el.clientWidth || 800)
    const watch = new ResizeObserver(() => setWidth(el.clientWidth || 800))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const plotW = Math.max(40, width - M.left - M.right), plotH = H - M.top - M.bottom
  const lower = label.toLowerCase()
  const commit = e => {   // a new threshold moves the line and redraws the distribution
    const v = Math.min(100, Math.max(1, Math.round(Number(e.currentTarget.value))))
    if (Number.isFinite(v) && v !== threshold) onThreshold(v); else e.currentTarget.value = String(threshold)
  }

  // The curve view
  const maxK = Math.max(1, ks.at(-1) || 1)
  const xs = k => M.left + (k / maxK) * plotW
  const ys = v => M.top + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH
  const columns = ks.map((_, j) => curves.map(c => c[j]).sort((a, b) => a - b))
  const mid = columns.map(c => (c.length ? quantile(c, 0.5) : 0))
  const lo = columns.map(c => (c.length ? quantile(c, 0.1) : 0))
  const hi = columns.map(c => (c.length ? quantile(c, 0.9) : 0))
  const xTicks = axisTicks(maxK)
  const medianCross = curves.length ? crossing(ks, mid, threshold) : null   // where the median curve meets the threshold

  // The distribution view: the stations each test needed to take out for the share to fall under the
  // threshold, binned from the fewest to the most (the axis covers just the range of the tests)
  const needed = curves.map(c => crossing(ks, c, threshold))
  const low = needed.length ? Math.min(...needed) : 0
  const dist = distribution(needed.map(v => v - low), bins)
  const used = Math.max(1, dist.bins.filter((b, k) => b.count > 0 || k * dist.width <= Math.max(0, ...needed) - low).length)
  const shownBins = dist.bins.slice(0, used)
  const yTicks = axisTicks(Math.max(1, ...shownBins.map(b => b.count)))
  const top = yTicks.at(-1)
  const span = shownBins.length * dist.width
  const xd = c => M.left + ((c - low + 0.5) / span) * plotW
  const yd = v => M.top + plotH - (v / top) * plotH
  const labelOf = b => b.from === b.to ? `${b.from + low}` : `${b.from + low}-${b.to + low}`
  const medianX = xd(dist.median + low)
  const nearRight = medianX > width - 130
  const title = histogram ? `Stations removed until ${lower} falls under ${threshold}%` : `${label} as stations are removed at random`

  return (
    <div className="network-sweep">
      <div className="network-sweep-head">
        <div className="network-sweep-title">
          <b>{title}</b>
          <span>{curves.length} Robustness Tests{running ? ' (running...)' : ''}
            <button className="network-sweep-plus" title={`Add ${step} more tests`} aria-label={`Add ${step} more tests`} disabled={running} onClick={onAdd}>+100</button>
          </span>
        </div>
        <MetricSelect pick={metricPick} />
        <label className="network-sweep-under" title="The share the tests are measured against">
          Under
          <input key={threshold} className="network-sweep-threshold" type="number" min="1" max="100" defaultValue={threshold} aria-label="Threshold in percent"
            onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />%
        </label>
        {histogram && (
          <select className="mode-select line-chart-select line-chart-bins" aria-label="Number of bins" value={bins} onChange={e => setBins(Number(e.target.value))}>
            {BIN_OPTIONS.map(n => <option key={n} value={n}>{n} bins</option>)}
          </select>
        )}
        <button className={`lightbox-btn line-chart-dist${histogram ? ' primary' : ''}`} aria-pressed={histogram}
          title={histogram ? 'Back to the curve' : 'Show how many tests needed each number of stations removed to fall under the threshold'} onClick={() => setHistogram(v => !v)}>
          <DistributionIcon />
          Distribution
        </button>
        <button className="pins-range-toggle network-sweep-btn" title={`Redo the first ${step} tests with new random orders`} aria-label="Redo" disabled={running} onClick={onRedo}><ReplayIcon /></button>
        <button className="lightbox-btn primary network-sweep-save" title="Save the graph as an image" onClick={() => svgNode.current && saveSvgImage(svgNode.current, title, 'wiener-network-robustness.png', M.left)}>Save image</button>
        <button className="lightbox-close" aria-label="Close" onClick={onClose}>&#10005;</button>
      </div>
      <div ref={box} className="network-sweep-body">
        <svg ref={svgNode} width="100%" height={H} fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">
          {!histogram ? (
            <>
              {[0, 25, 50, 75, 100].map(v => (
                <g key={v}>
                  <line x1={M.left} x2={width - M.right} y1={ys(v)} y2={ys(v)} stroke="#e2e8f0" />
                  <text x={M.left - 6} y={ys(v) + 3} fontSize="10" textAnchor="end" fill="#64748b">{v}%</text>
                </g>
              ))}
              {xTicks.map(v => <text key={v} x={xs(v)} y={ys(0) + 14} fontSize="10" textAnchor="middle" fill="#475569">{v}</text>)}
              {curves.length > 0 && (
                <>
                  <polygon fill={FILL} opacity="0.55"
                    points={[...ks.map((k, j) => `${xs(k)},${ys(hi[j])}`), ...ks.map((k, j) => `${xs(ks[ks.length - 1 - j])},${ys(lo[ks.length - 1 - j])}`)].join(' ')} />
                  <polyline fill="none" stroke={MEDIAN} strokeWidth="2.5" strokeDasharray="6 3" strokeLinejoin="round"
                    points={ks.map((k, j) => `${xs(k)},${ys(mid[j])}`).join(' ')} />
                </>
              )}
              <line x1={M.left} x2={width - M.right} y1={ys(threshold)} y2={ys(threshold)} stroke="#64748b" strokeWidth="1.5" strokeDasharray="2 3" />
              {medianCross != null && (
                <>
                  <line x1={xs(medianCross)} x2={xs(medianCross)} y1={M.top} y2={ys(0)} stroke="#64748b" strokeWidth="1.5" strokeDasharray="2 3" />
                  <text x={xs(medianCross) + (xs(medianCross) > width - 60 ? -4 : 4)} y={ys(0) - 6} fontSize="10" fontWeight="700" fill="#64748b"
                    textAnchor={xs(medianCross) > width - 60 ? 'end' : 'start'}>{Math.round(medianCross * 10) / 10}</text>
                </>
              )}
              <text x={width - M.right - 4} y={ys(threshold) - 4} fontSize="10" fontWeight="700" fill="#64748b" textAnchor="end">{`${threshold}%`}</text>
              <line x1={M.left} x2={width - M.right} y1={ys(0)} y2={ys(0)} stroke="#94a3b8" />
              <g fontSize="10" fill="#475569">
                <line x1={M.left + 8} x2={M.left + 30} y1={M.top - 14} y2={M.top - 14} stroke={MEDIAN} strokeWidth="2.5" strokeDasharray="6 3" />
                <text x={M.left + 36} y={M.top - 11}>median</text>
                <rect x={M.left + 86} y={M.top - 19} width="22" height="10" fill={FILL} opacity="0.55" />
                <text x={M.left + 114} y={M.top - 11}>10th to 90th percentile</text>
              </g>
              <text x={M.left + plotW / 2} y={ys(0) + 36} fontSize="10" fill="#64748b" textAnchor="middle">
                {`stations removed (${curves.length} test${curves.length === 1 ? '' : 's'})`}
              </text>
              <text x={12} y={M.top + plotH / 2} fontSize="10" fill="#64748b" textAnchor="middle" transform={`rotate(-90 12 ${M.top + plotH / 2})`}>{label} (%)</text>
            </>
          ) : (
            <>
              {yTicks.map(v => (
                <g key={v}>
                  <line x1={M.left} x2={width - M.right} y1={yd(v)} y2={yd(v)} stroke="#e2e8f0" />
                  <text x={M.left - 6} y={yd(v) + 3} fontSize="10" textAnchor="end" fill="#64748b">{v}</text>
                </g>
              ))}
              {shownBins.map(b => {
                const edge = M.left + (b.from / span) * plotW
                const w = (dist.width / span) * plotW
                return (
                  <g key={b.from}>
                    {b.count > 0 && (
                      <rect x={edge + 1} y={yd(b.count)} width={Math.max(1, w - 2)} height={yd(0) - yd(b.count)} fill={FILL}>
                        <title>{`${labelOf(b)} stations: ${b.count} test${b.count === 1 ? '' : 's'}`}</title>
                      </rect>
                    )}
                    <text x={edge + w / 2} y={yd(0) + 14} fontSize="10" textAnchor="middle" fill="#475569">{labelOf(b)}</text>
                  </g>
                )
              })}
              <line x1={M.left} x2={width - M.right} y1={yd(0)} y2={yd(0)} stroke="#94a3b8" />
              {needed.length > 0 && (
                <>
                  <line x1={medianX} x2={medianX} y1={M.top - 6} y2={yd(0)} stroke={MEDIAN} strokeWidth="2.5" strokeDasharray="6 3" />
                  <text x={medianX + (nearRight ? -6 : 6)} y={M.top + 4} fontSize="11" fontWeight="700" fill={MEDIAN} textAnchor={nearRight ? 'end' : 'start'}>{`median ${dist.median + low}`}</text>
                </>
              )}
              <text x={M.left + plotW / 2} y={yd(0) + 36} fontSize="10" fill="#64748b" textAnchor="middle">
                {`stations removed until under ${threshold}% (${needed.length} test${needed.length === 1 ? '' : 's'})`}
              </text>
              <text x={12} y={M.top + plotH / 2} fontSize="10" fill="#64748b" textAnchor="middle" transform={`rotate(-90 12 ${M.top + plotH / 2})`}>number of tests</text>
            </>
          )}
        </svg>
      </div>
    </div>
  )
}
