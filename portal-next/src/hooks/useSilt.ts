import { useEffect, useState } from "react"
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

export type Async<T> = { data: T | null; error: string | null; loading: boolean }
/** Run an async read when its inputs change; keeps the last answer out of the way of a newer one. */
export function useRead<T>(read: (() => Promise<T>) | null, deps: unknown[]): Async<T> {
	const [state, setState] = useState<Async<T>>({ data: null, error: null, loading: !!read })
	useEffect(() => {
		if (!read) return
		let dead = false
		setState((s) => ({ ...s, loading: true, error: null }))
		read().then(
			(data) => !dead && setState({ data, error: null, loading: false }),
			(e) => !dead && setState({ data: null, error: String(e?.message ?? e), loading: false }),
		)
		return () => {
			dead = true
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, deps)
	return state
}
