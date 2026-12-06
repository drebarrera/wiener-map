import { useState } from 'react'
import { HUB_DEFAULT_MIN } from '../config/constants.js'

// Transit Hubs and Multiple Origins: the switches and the selections behind them.
export function useHubSettings() {
  const [hubsOn, setHubsOn] = useState(false)
  const [hubMin, setHubMin] = useState(HUB_DEFAULT_MIN)          // hub size in walking minutes; 0 turns hubs off
  const [hubsVisible, setHubsVisible] = useState(true)           // the eye: hide the circles, keep change-line transmission
  const [multiOrigin, setMultiOrigin] = useState(false)          // flagged saved pins are the origins instead of the origin pin
  const [originPinIds, setOriginPinIds] = useState(() => new Set())
  const [selectedHub, setSelectedHub] = useState(null)           // { id, lngLat }; drives HubPopup

  const toggleHubs = () => {
    if (!hubsOn && hubMin === 0) setHubMin(HUB_DEFAULT_MIN)
    setHubsOn(v => !v)
  }
  const changeHubMin = value => {
    setHubMin(value)
    if (value === 0) setHubsOn(false)
  }
  const toggleOriginPin = id => setOriginPinIds(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  return {
    hubsOn, hubMin, hubsVisible, setHubsVisible, multiOrigin, setMultiOrigin,
    originPinIds, selectedHub, setSelectedHub, toggleHubs, changeHubMin, toggleOriginPin,
  }
}
