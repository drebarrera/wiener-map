// ── InfoTip ───────────────────────────────────────────────────────────────────
// Inline tooltip with hover (desktop) + click (mobile) interaction.
// Rendered at a fixed viewport position on desktop to escape overflow:hidden containers.

import { useState, useEffect, useRef } from 'react'

export default function InfoTip({ text }) {
  const [clickOpen, setClickOpen] = useState(false)
  const [hoverOpen, setHoverOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const btnRef = useRef(null)
  const wrapRef = useRef(null)
  const isMobile = () => window.matchMedia('(max-width: 768px)').matches

  useEffect(() => {
    if (!clickOpen) return
    const handler = (e) => { if (!wrapRef.current?.contains(e.target)) setClickOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [clickOpen])

  const open = isMobile() ? clickOpen : (hoverOpen || clickOpen)
  const updatePos = () => {
    if (!btnRef.current) return
    const r = btnRef.current.getBoundingClientRect()
    setPos({ top: r.top + r.height / 2, left: r.right + 6 })
  }

  return (
    <span className="info-tip-wrap" ref={wrapRef}
      onMouseEnter={() => { if (!isMobile()) { updatePos(); setHoverOpen(true) } }}
      onMouseLeave={() => setHoverOpen(false)}>
      <button className="info-tip-btn" ref={btnRef}
        onClick={() => { updatePos(); setClickOpen(v => !v) }}>?</button>
      {open && (
        <div className="info-tip-box" style={isMobile() ? {} : {
          position: 'fixed', top: pos.top, left: pos.left,
          transform: 'translateY(-50%)', margin: 0
        }}>{text}</div>
      )}
    </span>
  )
}
