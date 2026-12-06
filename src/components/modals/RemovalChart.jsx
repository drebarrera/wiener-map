// ── RemovalChart ──────────────────────────────────────────────────────────
// The bar graph of a run of Remove Random or Next Girvan-Newman, drawn over the bottom of the
// network diagram: one bar per step (the number removed so far) as a percentage. With `line`, a
// line over the bars follows a second count on a right-hand axis. Hovering a bar calls
// onHover(index) so the diagram can show the network at that step, and shows tipLines(step).
//
// steps: see useRemovalRun; step 0 is the network as it was when the run started

import { useEffect, useRef, useState } from 'react'
import { axisTicks } from '../../utils/charts/axisTicks.js'
import { saveSvgImage } from '../../utils/charts/saveSvgImage.js'

const H = 300
const M = { left: 44, right: 16, top: 14, bottom: 40 }
const LINE = '#6366f1'   // primary indigo
const BAR = '#a5b4fc'        // secondary indigo
const BAR_HOVER = '#6366f1'  // primary indigo

export const PlayIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M9.39,16.7L16.7,12L9.39,7.3v9.4ZM12,22.48q-2.19,0-4.1-0.82T4.58,19.42T2.34,16.1T1.52,12T2.34,7.9T4.58,4.58T7.9,2.34T12,1.52t4.1,0.82t3.32,2.24T21.66,7.9T22.48,12t-0.82,4.1t-2.24,3.32T16.1,21.66T12,22.48Zm0-2.65q3.29,0 5.56-2.27T19.83,12T17.56,6.44T12,4.17T6.44,6.44T4.17,12t2.27,5.56T12,19.83ZM12,12Z" /></svg>
)
export const PauseIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8.79,16.11H11V7.89H8.79v8.23Zm4.21,0h2.21V7.89H13v8.23Zm-1,6.37q-2.19,0-4.1-0.82T4.58,19.42T2.34,16.1T1.52,12T2.34,7.9T4.58,4.58T7.9,2.34T12,1.52t4.1,0.82t3.32,2.24T21.66,7.9T22.48,12t-0.82,4.1t-2.24,3.32T16.1,21.66T12,22.48Zm0-2.65q3.29,0 5.56-2.27T19.83,12T17.56,6.44T12,4.17T6.44,6.44T4.17,12t2.27,5.56T12,19.83ZM12,12Z" /></svg>
)
export const ReplayIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8.3,21.82q-1.73-0.75-3.01-2.03T3.25,16.77T2.51,13.08H5.16q0,2.85 2,4.84T12,19.92t4.84-1.99t1.99-4.85q0-2.85-1.99-4.84T11.99,6.24H11.82l1.44,1.44L11.7,9.28L7.34,4.92L11.7,0.55l1.56,1.62L11.84,3.59h0.15q1.98,0 3.71,0.75t3.02,2.03t2.04,3.01t0.75,3.7t-0.75,3.7t-2.03,3.01t-3.01,2.03T12,22.57T8.3,21.82Z" /></svg>
)
export const StopIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M7.89,16.11h8.23V7.89H7.89v8.23ZM12,22.48q-2.19,0-4.1-0.82T4.58,19.42T2.34,16.1T1.52,12T2.34,7.9T4.58,4.58T7.9,2.34T12,1.52t4.1,0.82t3.32,2.24T21.66,7.9T22.48,12t-0.82,4.1t-2.24,3.32T16.1,21.66T12,22.48Zm0-2.65q3.29,0 5.56-2.27T19.83,12T17.56,6.44T12,4.17T6.44,6.44T4.17,12t2.27,5.56T12,19.83ZM12,12Z" /></svg>
)
// The measure a chart shows, when more than one was worked out: { key, options: [{ key, label }], onChange }
export function MetricSelect({ pick }) {
  if (!pick) return null
  return (
    <select className="mode-select line-chart-select network-sweep-metric" aria-label="Measure shown" value={pick.key} onChange={e => pick.onChange(e.target.value)}>
      {pick.options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
    </select>
  )
}
export const ChartIcon = ({ size = 13 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true"><path d="M4 20V10h4v10H4zm6 0V4h4v16h-4zm6 0v-7h4v7h-4z" /></svg>
)

// title: the heading; xLabel: what the bars count; tipLines(step): the lines shown on hover;
// line: { key, label } for a second series drawn as a line on a right-hand axis, or null;
// dotColor(step): the colour of the line's dot at a step
export default function RemovalChart({ steps, title, label, xLabel, tipLines, line, dotColor, note, metricPick, filename, action, copied, hover, held, onHover, onSelect, onLive, onHold, onAction, onReset, onCopy, onClose }) {
  const box = useRef(null)
  const svgNode = useRef(null)
  const [width, setWidth] = useState(800)
  useEffect(() => {
    const el = box.current
    if (!el) return
    setWidth(el.clientWidth || 800)
    const watch = new ResizeObserver(() => setWidth(el.clientWidth || 800))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const right = line ? 46 : M.right
  const plotW = Math.max(40, width - M.left - right), plotH = H - M.top - M.bottom
  const slot = plotW / Math.max(1, steps.length)
  const barW = Math.max(1, Math.min(26, slot * 0.8))
  const y = v => M.top + plotH - (v / 100) * plotH
  const lineTicks = line ? axisTicks(Math.max(1, ...steps.map(s => s[line.key] || 0))) : []
  const lineTop = lineTicks.at(-1) || 1
  const yLine = v => M.top + plotH - (v / lineTop) * plotH
  const cxOf = i => M.left + slot * (i + 0.5)
  const every = Math.max(1, Math.ceil(steps.length / Math.max(1, Math.floor(plotW / 38))))
  const tip = hover != null ? steps[hover] : null
  const actionTitle = action === 'pause' ? 'Pause' : action === 'replay' ? 'Replay from the start' : 'Resume'

  return (
    <div className="network-sweep">
      <div className="network-sweep-head">
        <div className="network-sweep-title">
          <b>{title}</b>
          {note && <span className="network-sweep-note">{note}</span>}
        </div>
        <MetricSelect pick={metricPick} />
        <button className="pins-range-toggle network-sweep-btn" title={actionTitle} aria-label={actionTitle} onClick={onAction}>
          {action === 'pause' ? <PauseIcon /> : action === 'replay' ? <ReplayIcon /> : <PlayIcon />}
        </button>
        {onHold && (
          <button className="pins-range-toggle network-sweep-btn" title="Hold here: make this step the latest and drop the steps after it" aria-label="Hold" onClick={onHold}><StopIcon /></button>
        )}
        {onReset && (
          <button className="pins-range-toggle network-sweep-btn" title="Reset: put back what the run took out" aria-label="Reset" onClick={onReset}><ReplayIcon /></button>
        )}
        {held != null && (
          <button className="lightbox-btn network-sweep-save" title="Show the network as it is now again" onClick={onLive}>Back to live</button>
        )}
        <button className="lightbox-btn primary network-sweep-save" title="Save the graph as an image" onClick={() => svgNode.current && saveSvgImage(svgNode.current, title, filename, M.left)}>Save image</button>
        <button className="pins-range-toggle network-sweep-btn" title={copied ? 'Copied' : 'Copy the figures of each step for a spreadsheet'} aria-label="Copy" onClick={onCopy}>
          {copied
            ? <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M9.55 18.2 3.65 12.3l1.4-1.4 4.5 4.5 9.4-9.4 1.4 1.4z" /></svg>
            : <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M9.49,18.16q-1.11,0-1.88-0.77T6.84,15.51V3.84q0-1.11 0.77-1.88T9.49,1.19h8.66q1.11,0 1.88,0.77t0.77,1.88V15.51q0,1.11-0.77,1.88t-1.88,0.77H9.49Zm0-2.65h8.66V3.84H9.49V15.51Zm-4.65,7.3q-1.11,0-1.88-0.77T2.19,20.16V5.84H4.84V20.16H16.16v2.65H4.84Zm4.65-7.3V3.84V15.51Z" /></svg>}
        </button>
        <button className="lightbox-close" aria-label="Close" onClick={onClose}>&#10005;</button>
      </div>
      <div ref={box} className="network-sweep-body" onPointerLeave={() => onHover(null)}>
        <svg ref={svgNode} width="100%" height={H} fontFamily="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif">
          {[0, 25, 50, 75, 100].map(v => (
            <g key={v}>
              <line x1={M.left} x2={width - right} y1={y(v)} y2={y(v)} stroke="#e2e8f0" />
              <text x={M.left - 6} y={y(v) + 3} fontSize="10" textAnchor="end" fill="#64748b">{v}%</text>
            </g>
          ))}
          {steps.map((s, i) => (
            <g key={s.n} onPointerEnter={() => onHover(i)} onClick={() => onSelect(i)} style={{ cursor: 'pointer' }}>
              <rect x={M.left + slot * i} y={M.top} width={slot} height={plotH} fill="transparent" />
              <rect x={cxOf(i) - barW / 2} y={y(s.pct)} width={barW} height={Math.max(0, y(0) - y(s.pct))}
                fill={hover === i || held === i ? BAR_HOVER : BAR} stroke={held === i ? '#4338ca' : 'none'} strokeWidth={held === i ? 2 : 0} pointerEvents="none" />
              {i % every === 0 && <text x={cxOf(i)} y={y(0) + 14} fontSize="10" textAnchor="middle" fill="#475569">{s.n}</text>}
            </g>
          ))}
          <line x1={M.left} x2={width - right} y1={y(0)} y2={y(0)} stroke="#94a3b8" />
          {line && (
            <g pointerEvents="none">
              <polyline fill="none" stroke={LINE} strokeWidth="2" strokeLinejoin="round"
                points={steps.map((s, i) => `${cxOf(i)},${yLine(s[line.key] || 0)}`).join(' ')} />
              {steps.length <= 80 && steps.map((s, i) => <circle key={s.n} cx={cxOf(i)} cy={yLine(s[line.key] || 0)} r={hover === i ? 4.5 : 3} fill={dotColor ? dotColor(s) : LINE} stroke="#fff" strokeWidth="1" />)}
              {hover != null && steps.length > 80 && <circle cx={cxOf(hover)} cy={yLine(steps[hover][line.key] || 0)} r="4.5" fill={dotColor ? dotColor(steps[hover]) : LINE} stroke="#fff" strokeWidth="1" />}
              {lineTicks.map(v => (
                <text key={v} x={width - right + 6} y={yLine(v) + 3} fontSize="10" fill={LINE}>{v}</text>
              ))}
              <text x={width - 8} y={M.top + plotH / 2} fontSize="10" fill={LINE} textAnchor="middle" transform={`rotate(90 ${width - 8} ${M.top + plotH / 2})`}>{line.label}</text>
            </g>
          )}
          {tip && (() => {
            const lines = tipLines(tip)
            const w = Math.min(plotW, Math.max(...lines.map(t => t.length)) * 6.2 + 18)
            const h = lines.length * 15 + 9
            const x = Math.max(M.left, Math.min(cxOf(hover) - w / 2, width - right - w))
            const top = Math.max(M.top, Math.min(y(tip.pct) - h - 6, M.top + plotH - h))
            return (
              <g data-tip pointerEvents="none">
                <rect x={x} y={top} width={w} height={h} rx={5} fill="#1e293b" opacity="0.94" />
                {lines.map((t, k) => (
                  <text key={k} x={x + 9} y={top + 18 + k * 15} fontSize="11" fontWeight={k === 0 ? 700 : 400} fill="#fff">{t}</text>
                ))}
              </g>
            )
          })()}
          <text x={M.left + plotW / 2} y={y(0) + 32} fontSize="10" fill="#64748b" textAnchor="middle">{xLabel}</text>
          <text x={12} y={M.top + plotH / 2} fontSize="10" fill="#64748b" textAnchor="middle" transform={`rotate(-90 12 ${M.top + plotH / 2})`}>{label}</text>
        </svg>
      </div>
    </div>
  )
}

// The Remove Random / Next Girvan-Newman button: pressing it takes one out and records the step; the
// small button inside it runs, pauses or replays the removals; the chart button beside it shows
// or hides the chart. `run` is what useRemovalRun returns.
export function RemovalButton({ label, title, disabled, run, canPlay, chartOpen, onChart }) {
  const blocked = disabled || run.status === 'running'
  const go = () => { if (!blocked) run.removeOne() }
  const text = run.icon === 'pause' ? 'Pause' : run.icon === 'replay' ? 'Replay from the start' : run.status === 'paused' ? 'Resume removing' : 'Remove one every 0.2 s'
  return (
    <>
      <span className="heatmap-toggle-btn heatmap-off network-remove-random" role="button" tabIndex={0} aria-disabled={blocked} title={title}
        onClick={go} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } }}>
        {label}
        <button className="network-run-btn" disabled={run.status === 'idle' && !canPlay} title={text} aria-label={text}
          onClick={e => { e.stopPropagation(); run.action() }}>
          {run.icon === 'pause' ? <PauseIcon /> : run.icon === 'replay' ? <ReplayIcon /> : <PlayIcon />}
        </button>
      </span>
      {run.steps.length > 0 && (
        <button className={'dp-chart-btn dp-chart-btn--header network-chart-toggle' + (chartOpen ? ' network-chart-toggle--on' : '')}
          title={chartOpen ? 'Close the chart' : 'Open the chart of the steps'} aria-label="Chart the steps" aria-pressed={chartOpen} onClick={onChart}>
          <ChartIcon />
        </button>
      )}
    </>
  )
}
