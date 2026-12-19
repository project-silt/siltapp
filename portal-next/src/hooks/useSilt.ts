import { useCallback, useEffect, useRef, useState } from "react"
import { createReader, type ReadState } from "@/lib/reader"
import { useSilt } from "@/silt/SiltProvider"

/** Latest blocks from the source, newest first (the source pushes a new list every block). */
export function useBlocks() {
	const { source } = useSilt()
	const [blocks, setBlocks] = useState<any[] | null>(null)
	useEffect(() => {
		if (!source) return
		return source.onBlocks?.(setBlocks)
	}, [source])
	return blocks
}

export type Async<T> = ReadState<T> & { retry: () => void }
const FIRST: ReadState<never> = { data: null, error: null, loading: true, refreshing: false, stale: false }
/**
 * Run an async read when its inputs change. It retries a failed read (2 s, then 5 s) before it reports `error`, keeps
 * the last good `data` on screen while it refreshes (`refreshing`) or when a refresh fails (`stale`), keeps the same
 * object when a refresh brings the same data, and refreshes every `every` ms if asked (not while the tab is hidden).
 * Only `deps` start a new read (a different subject, so the old data goes); `refreshOn` just asks for a fresh one.
 */
export function useRead<T>(read: (() => Promise<T>) | null, deps: unknown[], opts: { every?: number; refreshOn?: unknown } = {}): Async<T> {
	const [state, setState] = useState<ReadState<T>>(FIRST)
	const reader = useRef<ReturnType<typeof createReader<T>> | null>(null)
	const every = opts.every
	useEffect(() => {
		reader.current = null
		if (!read) { setState(FIRST); return }
		setState(FIRST)
		const r = createReader<T>({ read, onState: setState, every, visible: () => document.visibilityState !== "hidden" })
		reader.current = r
		const back = () => { if (document.visibilityState === "visible" && every && !r.state.loading) r.retry() }
		document.addEventListener("visibilitychange", back)
		r.start()
		return () => { document.removeEventListener("visibilitychange", back); r.stop(); reader.current = null }
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, deps)
	// `refreshOn` changes = read again now, without blanking what is on screen (a new block, a saved identity).
	const first = useRef(true)
	useEffect(() => {
		if (first.current) { first.current = false; return }
		reader.current?.retry()
	}, [opts.refreshOn])
	const retry = useCallback(() => reader.current?.retry(), [])
	return { ...state, retry }
}
