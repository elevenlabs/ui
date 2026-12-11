import { useSyncExternalStore } from "react"

const subscribe = () => () => {}

export function useIsMac() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.platform.toUpperCase().includes("MAC"),
    () => true
  )
}
