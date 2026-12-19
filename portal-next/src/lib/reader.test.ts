import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createReader, same, type ReadState } from "./reader"

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const make = <T,>(read: () => Promise<T>, extra = {}) => {
	const seen: ReadState<T>[] = []
	const r = createReader<T>({ read, onState: (s) => seen.push(s), ...extra })
	return { r, seen }
}

describe("createReader", () => {
	it("retries a failing first read and only reports an error after all three tries", async () => {
		const read = vi.fn().mockRejectedValue(new Error("down"))
		const { r, seen } = make(read)
		r.start()
		await vi.advanceTimersByTimeAsync(1000)
		expect(read).toHaveBeenCalledTimes(1)
		expect(r.state.error).toBeNull(); expect(r.state.loading).toBe(true)
		await vi.advanceTimersByTimeAsync(2000)
		expect(read).toHaveBeenCalledTimes(2)
		expect(r.state.error).toBeNull()
		await vi.advanceTimersByTimeAsync(5000)
		expect(read).toHaveBeenCalledTimes(3)
		expect(r.state).toMatchObject({ data: null, error: "down", loading: false })
		expect(seen.filter((s) => s.error).length).toBe(1)
	})
	it("recovers when a retry works", async () => {
		const read = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(7)
		const { r } = make(read)
		r.start()
		await vi.advanceTimersByTimeAsync(2100)
		expect(r.state).toMatchObject({ data: 7, error: null, loading: false })
	})
	it("keeps the last good data when a refresh fails, and marks it stale", async () => {
		const read = vi.fn().mockResolvedValueOnce([1]).mockRejectedValue(new Error("down"))
		const { r } = make(read, { every: 30_000 })
		r.start()
		await vi.advanceTimersByTimeAsync(10)
		expect(r.state.data).toEqual([1])
		await vi.advanceTimersByTimeAsync(30_000 + 10_000)
		expect(r.state.data).toEqual([1]); expect(r.state.stale).toBe(true); expect(r.state.error).toBeNull(); expect(r.state.loading).toBe(false)
		r.stop()
	})
	it("never blanks data during a refresh and keeps the same object when nothing changed", async () => {
		let n = 0
		const read = vi.fn(async () => ({ price: 5n, n: 1 + 0 * n++ }))
		const { r, seen } = make(read, { every: 30_000 })
		r.start()
		await vi.advanceTimersByTimeAsync(10)
		const first = r.state.data
		await vi.advanceTimersByTimeAsync(30_000)
		expect(r.state.data).toBe(first)
		expect(seen.every((s) => s.data !== null || s.loading)).toBe(true)
		r.stop()
	})
	it("refreshes only on the timer, and skips a hidden tab", async () => {
		const read = vi.fn().mockResolvedValue(1)
		let visible = false
		const { r } = make(read, { every: 30_000, visible: () => visible })
		r.start()
		await vi.advanceTimersByTimeAsync(10)
		await vi.advanceTimersByTimeAsync(65_000)
		expect(read).toHaveBeenCalledTimes(1)
		visible = true
		await vi.advanceTimersByTimeAsync(30_000)
		expect(read).toHaveBeenCalledTimes(2)
		r.stop()
	})
	it("retry() after an error tries again", async () => {
		const read = vi.fn().mockRejectedValueOnce(new Error("a")).mockRejectedValueOnce(new Error("b")).mockRejectedValueOnce(new Error("c")).mockResolvedValue("ok")
		const { r } = make(read)
		r.start()
		await vi.advanceTimersByTimeAsync(8000)
		expect(r.state.error).toBe("c")
		r.retry()
		await vi.advanceTimersByTimeAsync(10)
		expect(r.state).toMatchObject({ data: "ok", error: null })
	})
})
describe("same", () => {
	it("compares bigints, maps and nested data", () => {
		expect(same({ a: 1n, m: new Map([[1, "x"]]) }, { a: 1n, m: new Map([[1, "x"]]) })).toBe(true)
		expect(same({ a: 1n }, { a: 2n })).toBe(false)
		expect(same(null, null)).toBe(true)
	})
})
