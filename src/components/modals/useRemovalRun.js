// ── useRemovalRun ─────────────────────────────────────────────────────────
// The run behind a "remove one at a time" button of the network panel (Remove Random for
// stations, Next Girvan-Newman for links): its steps, the play / pause / reset controls, the step
// shown on hover and the step held by a click.
//
// A step is recorded for each removal the button makes (by a press or by the run), never for
// something taken out on the map: { n, pct, items, left, ...extras, ...what pickNext returned }.
//   n       how many are out of service after the step
//   pct     the share counted, in percent
//   items   what was out after the step (so a bar can show the network at that step)
//   left    how many can still be taken out
//
// Clicking a bar holds that step: the network stays as it was then (and the run pauses) until
// "live" brings back what was there, and "hold" makes the step the latest one. Playing, or pressing the button, from a held step carries on
// from it and wipes out the steps after it.
//
// kind      what the panel counts; a run counted another way no longer applies
// items     the Set of what is out of service, and setItems its setter
// share     the share counted now, in percent
// extras    fields to record with every step, for the network as it is now (must include left, and done: nothing left to count)
// pickNext  () => { id, ...fields } for the next removal, or null when there is none
// setOpen   shows or hides the chart of this run

import { useState, useEffect, useRef, useMemo } from 'react'

const IDLE = { status: 'idle', steps: [], kind: null, base: [] }
const STEP_MS = 200

export default function useRemovalRun({ kind, items, setItems, share, extras, pickNext, setOpen }) {
  const [sweep, setSweep] = useState(IDLE)
  const [hover, setHover] = useState(null)       // the step whose network is shown while the pointer is over its bar
  const [selected, setSelected] = useState(null) // the step held by a click
  const [copied, setCopied] = useState(false)
  const pending = useRef(null)                   // the removal just made, until its step is recorded
  const restore = useRef(null)                   // what to show again when the pointer leaves a bar
  const liveRef = useRef(null)                   // what was out before a step was held
  const pickRef = useRef(pickNext)
  useEffect(() => { pickRef.current = pickNext })

  const run = sweep.kind === kind ? sweep : IDLE
  const held = selected != null && selected < run.steps.length ? selected : null
  const current = held != null ? run.steps[held] : run.steps.at(-1)
  const finished = run.status !== 'idle' && !!current && (current.left === 0 || current.done)   // nothing left to take out or to count
  const status = finished ? 'done' : run.status

  useEffect(() => {
    const next = pending.current
    if (!next || hover != null) return
    pending.current = null
    setSweep(prev => ({ ...prev, busy: false, steps: [...prev.steps, { n: items.size, pct: share, items: [...items], ...extras, ...next }] }))
  }, [items, share, extras, hover])
  useEffect(() => {
    if (run.status !== 'running' || finished || hover != null || held != null || pending.current) return
    const timer = setTimeout(() => {
      const next = pickRef.current()
      if (!next) { setSweep(prev => ({ ...prev, status: 'paused' })); return }   // nothing can be taken out now
      pending.current = next
      setSweep(prev => ({ ...prev, busy: true }))
      setItems(set => new Set(set).add(next.id))
    }, STEP_MS)
    return () => clearTimeout(timer)
  }, [run, items, finished, hover, held, setItems])

  // Whether something was put back or taken out other than by the run (on the map, or Restore all),
  // so the steps no longer describe the network: a step that is not the one before it plus the
  // removal, or the network not being as the shown step left it
  const steps = run.steps
  const brokenSteps = useMemo(() => steps.some((step, k) => {
    if (k === 0) return false
    const before = new Set(steps[k - 1].items)
    return step.items.length !== before.size + 1 || !step.items.every(x => before.has(x) || x === step.id)
  }), [steps])
  const drifted = hover == null && !run.busy && !!current && (items.size !== current.items.length || current.items.some(x => !items.has(x)))
  const stale = brokenSteps || drifted

  const forget = () => { pending.current = null; restore.current = null; liveRef.current = null; setHover(null); setSelected(null) }
  const first = () => ({ n: items.size, pct: share, items: [...items], ...extras, id: null })
  const restoreShown = () => { if (restore.current) { setItems(restore.current); restore.current = null } }   // back from a step shown on hover
  const carryOn = () => {   // from the held step: the steps after it are wiped out
    const step = run.steps[held]
    setSweep(prev => ({ ...prev, steps: prev.steps.slice(0, held + 1) }))
    setItems(new Set(step.items))
    forget()
  }

  const removeOne = () => {
    const next = pickNext()
    if (!next) return
    if (!run.steps.length) setSweep({ status: 'paused', steps: [first()], kind, base: [...items], busy: true })
    else { if (held != null) carryOn(); setSweep(prev => ({ ...prev, busy: true })) }
    pending.current = next
    setItems(set => new Set(set).add(next.id))
  }
  const start = (base, firstStep) => {
    setOpen(true); forget()
    setItems(new Set(base))
    setSweep({ status: 'running', steps: [firstStep], kind, base })
  }
  const action = () => {
    if (status === 'running') setSweep(prev => ({ ...prev, status: 'paused' }))
    else if (status === 'done') start(run.base, run.steps[0])
    else if (status === 'paused') {
      if (held != null) carryOn(); else { restoreShown(); setHover(null) }
      setSweep(prev => ({ ...prev, status: 'running' }))
    } else start([...items], first())
  }
  const reset = () => {   // back to before the run: what it took out returns, what was out before it stays out
    setItems(new Set(run.base)); setSweep(IDLE); setOpen(false); forget()
  }
  const hoverStep = i => {
    setHover(i)
    if (i != null && run.steps[i]) {
      if (!restore.current) restore.current = new Set(items)
      setItems(new Set(run.steps[i].items))
    } else restoreShown()
  }
  const live = () => {   // back from the held step to what was there
    if (held == null) return
    const back = liveRef.current
    liveRef.current = null
    setSelected(null)
    if (back) setItems(back)
    restore.current = hover != null && back ? new Set(back) : null
  }
  const select = i => {   // hold a step (again: let it go)
    if (!run.steps[i]) return
    if (held === i) { live(); return }
    if (held == null) liveRef.current = restore.current ?? new Set(items)
    pending.current = null
    setSelected(i)
    setSweep(prev => ({ ...prev, status: 'paused', busy: false }))
    setItems(new Set(run.steps[i].items))
    restore.current = hover != null ? new Set(run.steps[i].items) : null
  }
  const hold = () => {   // make the held step the latest: the steps after it are wiped out and the chart closes
    if (held == null) return
    const step = run.steps[held]
    setSweep(prev => ({ ...prev, status: 'paused', busy: false, steps: prev.steps.slice(0, held + 1) }))
    setItems(new Set(step.items))
    forget(); setOpen(false)
  }
  const close = () => {
    const back = liveRef.current ?? restore.current
    if (back) setItems(back)
    forget(); setOpen(false)
  }
  const copy = table => {
    navigator.clipboard?.writeText(table.map(r => r.join('\t')).join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return {
    steps: run.steps, status, hover, held, stale, copied, removeOne, action, reset, hoverStep, select, live, hold, close, copy,
    icon: status === 'running' ? 'pause' : status === 'done' ? 'replay' : 'play',
  }
}
