/**
 * Build the session object that the Export modal serialises to JSON.
 *
 * - Only pins passing the active "Filter by" rules are included.
 * - If any metadata keys are selected, each pin's metadata is narrowed to them.
 *   osmType / osmId are written only for pins that still carry metadata.
 */
export function buildSessionExport({ savedPins, sentiment, pinFilters, pinPassesFilters, metaKeys }) {
  const pins = pinFilters.length
    ? savedPins.filter(p => pinPassesFilters(p, pinFilters))
    : savedPins
  const keep = metaKeys.filter(k => k !== '')

  return {
    savedPins: pins.map(({ id, coords, label, name, colorId, link, metadata, osmType, osmId }) => {
      let meta = metadata
      if (meta && keep.length > 0) {
        meta = Object.fromEntries(keep.filter(k => k in meta).map(k => [k, meta[k]]))
        if (Object.keys(meta).length === 0) meta = undefined
      }
      return { id, coords, label, name, colorId, link: link || '', ...(meta ? { metadata: meta, osmType, osmId } : {}) }
    }),
    sentiment,
  }
}
