import { useSyncExternalStore } from "react"

/**
 * One clock for every "N s ago" on a page: a single shared timer that ticks about once a second, so ages only ever count up and are never
 * recomputed at a different moment (for instance when a new block arrives). Each age is the block's own time against this one "now".
 */
let now = Date.now()
const subs = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined
const tick = () => { now = Date.now(); for (const f of subs) f() }
const subscribe = (f: () => void) => {
	subs.add(f)
	if (!timer) { now = Date.now(); timer = setInterval(tick, 1000) }
	return () => { subs.delete(f); if (!subs.size && timer) { clearInterval(timer); timer = undefined } }
}
export const useNow = (): number => useSyncExternalStore(subscribe, () => now, () => now)
