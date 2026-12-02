// ── LightboxRouter ────────────────────────────────────────────────────────────
// The single place that maps `lightbox.mode` to a modal. At most one is shown.
//
//   welcome | help   → WelcomeLightbox
//   screenshot       → ScreenshotModal
//   import | export  → ImportExportModal
//   overpass         → OverpassModal
//   chart            → ChartModal
//
// All state is owned by App; this component only routes and passes props.

import WelcomeLightbox from './WelcomeLightbox.jsx'
import ScreenshotModal from './ScreenshotModal.jsx'
import ImportExportModal from './ImportExportModal.jsx'
import ExportMetaSelector from './ExportMetaSelector.jsx'
import OverpassModal from './OverpassModal.jsx'
import ChartModal from './ChartModal.jsx'
import { buildSessionExport } from '../utils/buildSessionExport.js'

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
}) {
  const close = () => setLightbox(null)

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
    case 'export': {
      const isExport = lightbox.mode === 'export'
      // Rebuilt on each render so the JSON tracks the metadata key selection live
      const session = isExport
        ? buildSessionExport({ savedPins, sentiment, isPinVisible, metaKeys: exportMetaKeys })
        : null
      const exportJson = session ? JSON.stringify(session, null, 2) : ''
      const filteredOut = session ? savedPins.length - session.savedPins.length : 0
      const allMetaKeys = isExport
        ? [...new Set(savedPins.flatMap(p => p.metadata ? Object.keys(p.metadata) : []))].sort()
        : []
      return (
        <ImportExportModal
          lightbox={lightbox}
          setLightbox={setLightbox}
          onImport={onImport}
          exportJson={exportJson}
          filteredOut={filteredOut}
          exportMetaSlot={isExport && (
            <ExportMetaSelector
              allKeys={allMetaKeys}
              selectedKeys={exportMetaKeys}
              setSelectedKeys={setExportMetaKeys}
              open={exportMetaCalloutOpen}
              setOpen={setExportMetaCalloutOpen}
            />
          )}
        />
      )
    }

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

    default:
      return null
  }
}
