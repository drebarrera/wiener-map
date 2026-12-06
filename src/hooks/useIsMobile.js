import { useSyncExternalStore } from 'react'

// Phones in portrait (narrow) or landscape (short, touch input).
// The width matches the mobile breakpoint in App.css.
const MOBILE_QUERY = '(max-width: 768px), (max-height: 500px) and (pointer: coarse)'

function subscribe(onChange) {
  const mq = window.matchMedia(MOBILE_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const getSnapshot = () => window.matchMedia(MOBILE_QUERY).matches

export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot)
}
