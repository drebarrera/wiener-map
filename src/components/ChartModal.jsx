// ── ChartModal ────────────────────────────────────────────────────────────
// Bar chart with one bar per stop, district or line, in order along the x axis and
// the pins counted on the y axis. TOTAL stacks every value (alphabetically);
// the dropdown shows a single value instead.
// "Distribution" swaps the bars for a histogram of those counts (how many bars have
// 0 pins, 1 pin ...) with a vertical line at the median.
// "Save image" downloads a PNG of either view.
//
// data: from metrics/lineChart.js (see barChartData for the shape)

import { useState } from 'react'
import { distribution, BINS, BIN_OPTIONS } from '../metrics/distribution.js'
import DistributionIcon from './DistributionIcon.jsx'

const W = 880, H = 380
const M = { left: 44, right: 16, top: 52, bottom: 130 }
const SINGLE = '#6366f1'
const HISTOGRAM_FILL = '#a5b4fc'   // light purple
const MEDIAN_COLOR = '#6366f1'     // primary purple

// Axis ticks on whole numbers
function ticks(max) {
  const step = Math.max(1, Math.ceil(max / 5))
  const out = []
  for (let v = 0; v <= max + step - 1; v += step) { out.push(v); if (v >= max) break }
  return out
}

function Chart({ data, selected, title, svgRef }) {
  const shown = selected === 'TOTAL' ? data.values : [selected]
  const colorOf = value => data.colors.get(value) || SINGLE
  const heightOf = bar => shown.reduce((n, v) => n + (bar.counts[v] || 0), 0)
  const yMax = Math.max(1, ...data.bars.map(heightOf))
  const yTicks = ticks(yMax)
  const top = yTicks.at(-1)
  const plotW = W - M.left - M.right, plotH = H - M.top - M.bottom
  const slot = plotW / Math.max(1, data.bars.length)
  const barW = Math.min(26, slot * 0.7)
  const y = v => M.top + plotH - (v / top) * plotH

  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width="100%"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">
      <rect width={W} height={H} fill="#fff" />
      <text x={M.left} y={26} fontSize="15" fontWeight="700" fill="#1e293b">{title}</text>
      {yTicks.map(v => (
        <g key={v}>
          <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
          <text x={M.left - 6} y={y(v) + 3} fontSize="10" textAnchor="end" fill="#64748b">{v}</text>
        </g>
      ))}
      {data.bars.map((bar, i) => {
        const cx = M.left + slot * (i + 0.5)
        let base = 0
        return (
          <g key={bar.id}>
            {shown.map(v => {
              const n = bar.counts[v] || 0
              if (!n) return null
              const rect = <rect key={v} x={cx - barW / 2} y={y(base + n)} width={barW} height={y(base) - y(base + n)} fill={colorOf(v)}>
                <title>{`${bar.name} - ${v}: ${n}`}</title>
              </rect>
              base += n
              return rect
            })}
            <text transform={`translate(${cx + 3},${M.top + plotH + 8}) rotate(60)`} fontSize="9" fill="#475569">
              {bar.name.length > 24 ? bar.name.slice(0, 23) + '…' : bar.name}
            </text>
          </g>
        )
      })}
      <line x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
      <text x={12} y={M.top + plotH / 2} fontSize="10" fill="#64748b" textAnchor="middle"
        transform={`rotate(-90 12 ${M.top + plotH / 2})`}>pins counted</text>
    </svg>
  )
}

const countFor = (bar, selected) => selected === 'TOTAL' ? bar.total : bar.counts[selected] || 0

function HistogramChart({ counts, unit: unitName, bins, title, svgRef }) {
  const dist = distribution(counts, bins)
  const unit = unitName.toLowerCase()
  const yMax = Math.max(1, ...dist.bins.map(b => b.count))
  const yTicks = ticks(yMax)
  const top = yTicks.at(-1)
  const plotW = W - M.left - M.right, plotH = 380 - 52 - 70
  const span = dist.bins.length * dist.width   // every count owns a slot of width 1
  // A count is drawn at the middle of its slot, so the median lines up with the bars
  const x = count => M.left + ((count + 0.5) / span) * plotW
  const y = v => 52 + plotH - (v / top) * plotH
  const label = b => b.from === b.to ? `${b.from}` : `${b.from}-${b.to}`
  const medianX = x(dist.median)
  const nearRight = medianX > W - 130

  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width="100%"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">
      <rect width={W} height={H} fill="#fff" />
      <text x={M.left} y={26} fontSize="15" fontWeight="700" fill="#1e293b">{title}</text>
      {yTicks.map(v => (
        <g key={v}>
          <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
          <text x={M.left - 6} y={y(v) + 3} fontSize="10" textAnchor="end" fill="#64748b">{v}</text>
        </g>
      ))}
      {dist.bins.map(b => {
        const edge = M.left + ((b.from) / span) * plotW
        const w = (dist.width / span) * plotW
        return (
          <g key={b.from}>
            {b.count > 0 && (
              <rect x={edge + 1} y={y(b.count)} width={Math.max(1, w - 2)} height={y(0) - y(b.count)} fill={HISTOGRAM_FILL}>
                <title>{`${label(b)} pins: ${b.count} ${unit}${b.count === 1 ? '' : 's'}`}</title>
              </rect>
            )}
            <text x={edge + w / 2} y={y(0) + 14} fontSize="10" textAnchor="middle" fill="#475569">{label(b)}</text>
          </g>
        )
      })}
      <line x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
      <line x1={medianX} x2={medianX} y1={52 - 6} y2={y(0)} stroke={MEDIAN_COLOR} strokeWidth="2.5" strokeDasharray="6 3" />
      <text x={medianX + (nearRight ? -6 : 6)} y={52 + 4} fontSize="11" fontWeight="700" fill={MEDIAN_COLOR}
        textAnchor={nearRight ? 'end' : 'start'}>{`median ${dist.median}`}</text>
      <text x={M.left + plotW / 2} y={y(0) + 36} fontSize="10" fill="#64748b" textAnchor="middle">
        {`pins counted per ${unit} (${dist.n} ${unit}${dist.n === 1 ? '' : 's'})`}
      </text>
      <text x={12} y={52 + plotH / 2} fontSize="10" fill="#64748b" textAnchor="middle"
        transform={`rotate(-90 12 ${52 + plotH / 2})`}>{`number of ${unit}s`}</text>
    </svg>
  )
}

// Draw the SVG onto a canvas and download it as a PNG
function saveImage(svg, filename) {
  const xml = new XMLSerializer().serializeToString(svg)
  const img = new Image()
  img.onload = () => {
    const scale = 2
    const canvas = document.createElement('canvas')
    canvas.width = W * scale
    canvas.height = H * scale
    const ctx = canvas.getContext('2d')
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0, W, H)
    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = filename
    link.click()
  }
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
}

// histogramOnly: just the histogram of the counts (no bar chart or value dropdown),
// for the "max pins per stop / cell" figures.
export default function ChartModal({ data, metricLabel, histogramOnly = false, onClose }) {
  const [selected, setSelected] = useState('TOTAL')
  const [svgNode, setSvgNode] = useState(null)
  const [showHistogram, setShowHistogram] = useState(false)
  const [bins, setBins] = useState(BINS)
  if (!data) return null
  const histogram = histogramOnly || showHistogram
  const value = selected === 'TOTAL' || data.values.includes(selected) ? selected : 'TOTAL'
  const counts = data.bars.filter(b => b.measured).map(b => countFor(b, value))
  const title = histogram
    ? `${value === 'TOTAL' ? '' : `${value} `}Pin Counts per ${data.unit}`
    : `${metricLabel} Breakdown by ${data.unit}`
  const filename = histogram ? data.filename.replace('-pins.png', '-pin-count-distribution.png') : data.filename
  const hasPins = data.bars.some(s => s.total > 0)

  return (
    <div className="lightbox-overlay" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lightbox line-chart-lightbox">
        <div className="line-chart-controls">
          {!histogramOnly && (
            <button className={`lightbox-btn line-chart-dist${showHistogram ? ' primary' : ''}`} aria-pressed={showHistogram}
              title={showHistogram ? 'Back to the bar chart' : 'Show a distribution of the pin counts'}
              onClick={() => setShowHistogram(v => !v)}>
              <DistributionIcon />
              Distribution
            </button>
          )}
          {histogram && (
            <select className="mode-select line-chart-select line-chart-bins" aria-label="Number of bins"
              value={bins} onChange={e => setBins(Number(e.target.value))}>
              {BIN_OPTIONS.map(n => <option key={n} value={n}>{n} bins</option>)}
            </select>
          )}
          {!histogramOnly && (
            <select className="mode-select line-chart-select" aria-label="Value shown"
              value={value} onChange={e => setSelected(e.target.value)}>
              <option value="TOTAL">TOTAL</option>
              {data.values.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          )}
          <button className="lightbox-close" aria-label="Close" onClick={onClose}>&#10005;</button>
        </div>
        <div className="line-chart-body">
          {histogram
            ? <HistogramChart counts={counts} unit={data.unit} bins={bins} title={title} svgRef={setSvgNode} />
            : <Chart data={data} selected={value} title={title} svgRef={setSvgNode} />}
          {!hasPins && !histogram && <div className="line-chart-empty">No pins counted</div>}
        </div>
        {!histogram && value === 'TOTAL' && data.values.length > 0 && (
          <div className="line-chart-legend">
            {data.values.map(v => (
              <span key={v} className="line-chart-key">
                <span className="line-chart-swatch" style={{background: data.colors.get(v) || SINGLE}} />{v}
              </span>
            ))}
          </div>
        )}
        <div className="lightbox-actions">
          <button className="lightbox-btn primary" disabled={!svgNode}
            onClick={() => saveImage(svgNode, filename)}>Save image</button>
          <button className="lightbox-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}
