// ── LightboxRouter ────────────────────────────────────────────────────────────
// The single place that maps `lightbox.mode` to a modal. At most one is shown.
//
//   welcome | help   → WelcomeLightbox
//   screenshot       → ScreenshotModal
//   import | export  → ImportExportModal
//   overpass         → OverpassModal
//   chart            → ChartModal
//   network          → NetworkModal
//
// All state is owned by App; this component only routes and passes props.

import { useEffect } from 'react'
import WelcomeLightbox from './WelcomeLightbox.jsx'
import ScreenshotModal from './ScreenshotModal.jsx'
import ImportExportModal from './ImportExportModal.jsx'
import ExportModal from './ExportModal.jsx'
import SummaryResultModal from './SummaryResultModal.jsx'
import OverpassModal from './OverpassModal.jsx'
import ChartModal from './ChartModal.jsx'
import NetworkModal from './NetworkModal.jsx'

export default function LightboxRouter({
  lightbox,
  setLightbox,
  // welcome / help
  dest,
  timeBudget,
  onWelcomeStart,
  // import / export
  onImport,
  savedPins,
  sentiment,
  isPinVisible,
  exportMetaKeys,
  setExportMetaKeys,
  exportNoMeta,
  setExportNoMeta,
  exportMetaCalloutOpen,
  setExportMetaCalloutOpen,
  // overpass
  lightboxSentiment,
  setLightboxSentiment,
  overpassLegendOpen,
  setOverpassLegendOpen,
  onOverpassSearch,
  // charts
  chart,
  metricLabel,
  // network diagram
  networkContext,
  // export summary
  summaryContext,
  onExportSummary,
}) {
  const close = () => setLightbox(null)

  // Esc closes whichever lightbox is open (not the mobile notice, which has nothing behind it)
  const closable = Boolean(lightbox) && !lightbox.mobile
  useEffect(() => {
    if (!closable) return
    const onKey = e => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closable, setLightbox])

  switch (lightbox?.mode) {
    case 'welcome':
    case 'help':
      return (
        <WelcomeLightbox
          helpOnly={lightbox.mode === 'help'}
          mobile={lightbox.mobile}
          initialDest={dest}
          initialBudget={timeBudget}
          onClose={close}
          onStart={onWelcomeStart}
        />
      )

    case 'screenshot':
      return <ScreenshotModal dataUrl={lightbox.dataUrl} onClose={close} />

    case 'import':
      return <ImportExportModal lightbox={lightbox} setLightbox={setLightbox} onImport={onImport} />

    case 'export':
      return (
        <ExportModal
          setLightbox={setLightbox}
          savedPins={savedPins}
          sentiment={sentiment}
          isPinVisible={isPinVisible}
          exportMetaKeys={exportMetaKeys}
          setExportMetaKeys={setExportMetaKeys}
          exportNoMeta={exportNoMeta}
          setExportNoMeta={setExportNoMeta}
          exportMetaCalloutOpen={exportMetaCalloutOpen}
          setExportMetaCalloutOpen={setExportMetaCalloutOpen}
          summaryContext={summaryContext}
          onExportSummary={onExportSummary}
        />
      )

    case 'summary':
      return <SummaryResultModal text={lightbox.text} onClose={close} />

    case 'overpass':
      return (
        <OverpassModal
          lightbox={lightbox}
          setLightbox={setLightbox}
          lightboxSentiment={lightboxSentiment}
          setLightboxSentiment={setLightboxSentiment}
          overpassLegendOpen={overpassLegendOpen}
          setOverpassLegendOpen={setOverpassLegendOpen}
          onSearch={onOverpassSearch}
        />
      )

    case 'chart':
      return <ChartModal key={chart?.filename} data={chart} metricLabel={metricLabel}
        histogramOnly={Boolean(lightbox.histogramOnly)} onClose={close} />

    case 'network':
      return <NetworkModal rawData={networkContext.rawData} initial={networkContext.initial} heat={networkContext.heat} metrics={networkContext.metrics} mode={networkContext.mode} transmission={networkContext.transmission} onClose={close} />

    default:
      return null
  }
}
