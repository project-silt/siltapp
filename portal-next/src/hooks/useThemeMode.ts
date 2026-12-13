import { useSyncExternalStore } from "react"
import { themeMode } from "@/palette"

const subscribe = (cb: () => void) => { window.addEventListener("silt-theme", cb); return () => window.removeEventListener("silt-theme", cb) }
/** The mode now showing; the component draws again when it changes. */
export const useThemeMode = () => useSyncExternalStore(subscribe, themeMode, () => "dark" as const)
