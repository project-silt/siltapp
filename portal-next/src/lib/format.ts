import { formatAmount, shortAddress } from "@silt/lib/units.mjs"

export { shortAddress }
export const amount = (g: bigint | null | undefined, opts?: { dp?: number; group?: boolean; min?: number }): string =>
	g === null || g === undefined ? "—" : formatAmount(g, opts)
export const int = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US"))

export function ago(ms: number | null | undefined, now = Date.now()) {
	if (!ms) return "—"
	const s = Math.max(0, Math.round((now - ms) / 1000))
	return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} m ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`
}
export const utc = (ms: number | null | undefined) =>
	ms ? new Date(ms).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "—"

/** Chain values for people: long hex is shortened, nested values compact. */
export function valueText(v: unknown, max = 160, pretty = false) {
	const s = JSON.stringify(
		v,
		(_k, x) =>
			typeof x === "bigint"
				? String(x)
				: typeof x === "string" && /^0x[0-9a-f]{40,}$/i.test(x)
					? x.slice(0, 10) + "…" + x.slice(-6) + ` (${(x.length - 2) / 2} bytes)`
					: x,
		pretty ? 2 : 0,
	)
	return s && s.length > max ? s.slice(0, max) + "…" : (s ?? "")
}

export { formatCompact as compact, formatPrice as price } from "@silt/lib/units.mjs"
export { priceValue, siltFor } from "@silt/lib/units.mjs"
export const subnetName = (m: { ticker?: string | null; netuid: number }) => m?.ticker ?? "SN" + m?.netuid
export { yearlyRate, formatRate } from "@silt/lib/units.mjs"
export function duration(ms: number) {
	if (!isFinite(ms) || ms < 0) return "—"
	const m = Math.floor(ms / 60000), hh = Math.floor(m / 60), mm = m % 60
	return hh ? `${hh} h ${String(mm).padStart(2, "0")} m` : `${mm} m`
}
