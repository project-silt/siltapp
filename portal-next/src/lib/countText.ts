// The numbers inside a formatted string ("1,234.50 SILT"), counted from the old figure to the new one.
const NUM = /\d[\d,]*(?:\.\d+)?/g
const parts = (s: string) => ({ shape: s.replace(NUM, "#"), nums: s.match(NUM) ?? [] })
const read = (t: string) => ({ v: Number(t.replace(/,/g, "")), dp: t.includes(".") ? t.length - t.indexOf(".") - 1 : 0, group: t.includes(",") })
const show = (v: number, dp: number, group: boolean) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp, useGrouping: group })

/** Can `from` be counted to `to`? Only when the words and symbols around the numbers are identical (same number of figures too). */
export function countable(from: string, to: string) {
	const a = parts(from), b = parts(to)
	return a.shape === b.shape && a.nums.length > 0 && a.nums.some((n, i) => n !== b.nums[i])
}

/** The text at `t` (0 to 1) of the way from `from` to `to`. Figures that did not change stay as they are. */
export function countAt(from: string, to: string, t: number) {
	const a = parts(from).nums, b = parts(to).nums
	let i = 0
	return to.replace(NUM, (target) => {
		const f = a[i], tg = b[i++]!
		if (f === undefined || f === tg) return target
		const x = read(f), y = read(tg)
		const dp = Math.max(x.dp, y.dp), group = x.group || y.group
		return t >= 1 ? target : show(x.v + (y.v - x.v) * t, dp, group)
	})
}
