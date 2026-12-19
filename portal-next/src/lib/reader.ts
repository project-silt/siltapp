// A read that does not give up on its first failure and does not blank the page while it refreshes.
//  - the first load keeps `loading` true while it retries (backoff), and only reports `error` once every try failed;
//  - a refresh keeps the last good `data` on screen; if its tries all fail the data stays and `stale` is set;
//  - a refresh that brings the same data keeps the same object, so nothing redraws;
//  - `every` refreshes on a timer (skipped while the tab is hidden; a hidden tab refreshes when it comes back).
export type ReadState<T> = { data: T | null; error: string | null; loading: boolean; refreshing: boolean; stale: boolean }

/** Waits before the 2nd and 3rd try: three tries in about ten seconds with the reads' own time. */
export const RETRY_DELAYS = [2000, 5000]

const text = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? `${x}n` : x instanceof Map ? { map: [...x] } : x))
export const same = (a: unknown, b: unknown) => a === b || (a != null && b != null && text(a) === text(b))

export type ReaderOptions<T> = {
	read: () => Promise<T>
	onState: (s: ReadState<T>) => void
	every?: number
	delays?: number[]
	visible?: () => boolean
}

export function createReader<T>(o: ReaderOptions<T>) {
	const delays = o.delays ?? RETRY_DELAYS
	const visible = o.visible ?? (() => true)
	let state: ReadState<T> = { data: null, error: null, loading: true, refreshing: false, stale: false }
	let dead = false
	let running = false
	let timer: ReturnType<typeof setTimeout> | undefined
	let tick: ReturnType<typeof setInterval> | undefined
	const set = (s: Partial<ReadState<T>>) => {
		const next = { ...state, ...s }
		if (next.data === state.data && next.error === state.error && next.loading === state.loading && next.refreshing === state.refreshing && next.stale === state.stale) return
		state = next
		o.onState(state)
	}
	const sleep = (ms: number) => new Promise<void>((res) => (timer = setTimeout(res, ms)))
	async function run() {
		if (dead || running) return
		running = true
		set(state.data === null ? { loading: true, error: null } : { refreshing: true })
		let lastError = ""
		for (let i = 0; i <= delays.length; i++) {
			if (dead) return
			try {
				const data = await o.read()
				if (dead) return
				running = false
				set({ data: same(state.data, data) ? state.data : data, error: null, loading: false, refreshing: false, stale: false })
				return
			} catch (e: any) {
				lastError = String(e?.message ?? e)
				if (i < delays.length) await sleep(delays[i] ?? 0)
			}
		}
		if (dead) return
		running = false
		set(state.data === null ? { error: lastError, loading: false, refreshing: false } : { refreshing: false, stale: true })
	}
	return {
		start() {
			void run()
			if (o.every) tick = setInterval(() => { if (visible()) void run() }, o.every)
		},
		/** "Try again", or a tab that comes back to the front. */
		retry() { if (!running) void run() },
		stop() { dead = true; clearTimeout(timer); clearInterval(tick) },
		get state() { return state },
	}
}
