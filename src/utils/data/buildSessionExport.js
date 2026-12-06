/**
 * Build the session object that the Export modal serialises to JSON.
 *
 * - Only visible pins are included (Legend + District and "Filter by").
 *   Importing the file later cannot bring back the ones left out.
 * - With noMetadata, no pin carries metadata (or osmType / osmId).
 * - If any metadata keys are selected, each pin's metadata is narrowed to them.
 *   osmType / osmId are written only for pins that still carry metadata.
 */
export function buildSessionExport({ savedPins, sentiment, isPinVisible, metaKeys, noMetadata = false }) {
  const pins = savedPins.filter(isPinVisible)
  const keep = metaKeys.filter(k => k !== '')

  return {
    savedPins: pins.map(({ id, coords, label, name, colorId, link, metadata, osmType, osmId }) => {
      let meta = noMetadata ? undefined : metadata
      if (meta && keep.length > 0) {
        meta = Object.fromEntries(keep.filter(k => k in meta).map(k => [k, meta[k]]))
        if (Object.keys(meta).length === 0) meta = undefined
      }
      return { id, coords, label, name, colorId, link: link || '', ...(meta ? { metadata: meta, osmType, osmId } : {}) }
    }),
    sentiment,
  }
}
