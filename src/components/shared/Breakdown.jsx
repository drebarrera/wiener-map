// The one way a count is split by the Breakdown Metric: sidebar counts,
// Districts, Lines and stop popups all render their rows here.
// Rows come from metrics/breakdown.js.

import { useState } from 'react'
import { ChevronExpand, ChevronCollapse } from './Chevrons.jsx'
import { topRows } from '../../metrics/analysis/breakdown.js'

// Class names for the two list styles
const STYLES = {
  sidebar: { row: 'pins-range-item', dot: 'pins-range-dot', count: 'pins-range-count', label: 'pins-range-label' },
  panel: { row: 'dp-pin-breakdown-row', dot: 'dp-pin-breakdown-dot', count: 'dp-pin-breakdown-count', label: 'dp-pin-breakdown-label' },
}

// variant 'sidebar' and 'popup' read "count label"; 'panel' reads "label count"
export function BreakdownRows({ rows, variant = 'sidebar' }) {
  const [showAll, setShowAll] = useState(false)
  const collapsed = topRows(rows)
  const shown = showAll ? rows : collapsed
  const css = STYLES[variant] || STYLES.sidebar
  return (
    <>
      <div className={`bd-rows bd-rows--${variant}`}>
        {shown.map(row => {
          const dot = <span className={css.dot} style={{color: row.color}}>&#9679;</span>
          const count = <span className={css.count}>{row.count}</span>
          const label = <span className={`${css.label} bd-label`} title={row.label}>{row.label}</span>
          return (
            <div key={row.id} className={css.row}>
              {dot}
              {variant === 'panel' ? <>{label}{count}</> : <>{count}{label}</>}
            </div>
          )
        })}
      </div>
      {rows.length > collapsed.length && (
        <button className="bd-expand" onClick={() => setShowAll(v => !v)}>
          {showAll ? 'Collapse' : `Expand (${rows.length})`}
        </button>
      )}
    </>
  )
}

// A big number with an optional expandable breakdown. `rows` is a function so
// rows are only worked out while the breakdown is open.
export function CountStat({ count, label, rows }) {
  const [open, setOpen] = useState(false)
  const expandable = Boolean(rows) && count > 0
  return (
    <>
      <div className="stats-row pins-in-range-row">
        <span className="stat-num">{count}</span>
        <span className="stat-lbl"> {label}</span>
        {expandable && (
          <button className="pins-range-toggle" onClick={() => setOpen(v => !v)} title={open ? 'Collapse' : 'Expand'}>
            {open ? <ChevronCollapse /> : <ChevronExpand />}
          </button>
        )}
      </div>
      {open && expandable && (
        <div className="pins-range-breakdown">
          <BreakdownRows rows={rows()} />
        </div>
      )}
    </>
  )
}
