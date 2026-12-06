import Toast from './Toast.jsx'

export default function ToastStack({ importNotif, metricsNotif, overpassNotif, saveNotif, setImportNotif, setMetricsNotif, setOverpassNotif, setSaveNotif, setSummaryNotif, summaryNotif }) {
  return (
    <div className="toast-stack">
      <Toast notif={overpassNotif} onClose={() => setOverpassNotif(null)} />
      <Toast notif={importNotif} onClose={() => setImportNotif(null)} />
      <Toast notif={saveNotif} onClose={() => setSaveNotif(null)} />
      <Toast notif={metricsNotif} onClose={() => setMetricsNotif(null)} />
      <Toast notif={summaryNotif} onClose={() => setSummaryNotif(null)} />
    </div>
  )
}
