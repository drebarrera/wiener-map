import { useState, useEffect } from 'react'

const NOTICE_MS = 4000   // how long a finished-update notice stays up

// The toasts. Success notices of the counts and the import, and the save notice, clear themselves.
export function useNotices() {
  const [overpassNotif, setOverpassNotif] = useState(null)   // { type: 'pending'|'success'|'error', msg }
  const [metricsNotif, setMetricsNotif] = useState(null)     // slow or failed recalculation
  const [saveNotif, setSaveNotif] = useState(null)           // saved pins that are filtered out
  const [importNotif, setImportNotif] = useState(null)
  const [summaryNotif, setSummaryNotif] = useState(null)     // Export Summary progress / ready notice

  useEffect(() => {
    if (metricsNotif?.type !== 'success') return
    const t = setTimeout(() => setMetricsNotif(null), NOTICE_MS)
    return () => clearTimeout(t)
  }, [metricsNotif])
  useEffect(() => {
    if (importNotif?.type !== 'success') return
    const t = setTimeout(() => setImportNotif(null), NOTICE_MS)
    return () => clearTimeout(t)
  }, [importNotif])
  useEffect(() => {
    if (!saveNotif) return
    const t = setTimeout(() => setSaveNotif(null), 2 * NOTICE_MS)
    return () => clearTimeout(t)
  }, [saveNotif])

  return { overpassNotif, setOverpassNotif, metricsNotif, setMetricsNotif, saveNotif, setSaveNotif,
    importNotif, setImportNotif, summaryNotif, setSummaryNotif }
}
