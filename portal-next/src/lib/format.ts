import { formatAmount, GRAIN, shortAddress } from "@silt/lib/units.mjs"

export { shortAddress }
const BILLION = 1_000_000_000n * 1_000_000_000n // 1e9 tokens, in grains
/** Tokens for people. Thousands separators always. With `dp` the decimals are fixed (1,234.50, never 1,234.5), so a column lines up; without it up to 4, trailing zeros dropped.
 * From a billion up it is abbreviated like compact() (1.23B, 9.99T); use amountFull for the whole number. */
export const amount = (g: bigint | null | undefined, opts?: { dp?: number; group?: boolean; min?: number }): string => {
	if (g === null || g === undefined) return "—"
	const abs = g < 0n ? -g : g
	if (abs >= BILLION) {
		// token amounts are cut off, never rounded up: 1,999,999,999.999 is 1.99B
		const tokens = abs / GRAIN
		const unit = tokens >= 10n ** 12n ? 10n ** 12n : 10n ** 9n
		const c = (tokens * 100n) / unit
		return (g < 0n ? "−" : "") + `${c / 100n}.${String(c % 100n).padStart(2, "0")}` + (unit === 10n ** 12n ? "T" : "B")
	}
	const o = opts?.dp !== undefined && opts.min === undefined ? { ...opts, min: opts.dp } : opts
	return nonZero(g, formatAmount(g, o), o)
}
/** A small non-zero amount never reads 0.00: decimals go on up to the first significant digit, cut off (0.0049 → 0.004, 0.0000123 → 0.00001). */
const nonZero = (g: bigint, shown: string, o?: { dp?: number; group?: boolean; min?: number }): string => {
	if (g === 0n || /[1-9]/.test(shown)) return shown
	const abs = g < 0n ? -g : g
	const lead = 9 - abs.toString().length + 1 // decimals up to and including the first non-zero digit
	return formatAmount(g, { ...o, dp: lead, min: lead })
}
/** 1.23B, 45.60M, 12.30K: the one way big numbers are shortened, always 2 decimals, upper-case units. */
export const abbrev = (t: number): string => {
	const a = Math.abs(t)
	return a >= 1e12 ? (t / 1e12).toFixed(2) + "T" : a >= 1e9 ? (t / 1e9).toFixed(2) + "B" : a >= 1e6 ? (t / 1e6).toFixed(2) + "M" : (t / 1e3).toFixed(2) + "K"
}
export const amountFull = (g: bigint | null | undefined, opts?: { dp?: number; min?: number }): string => (g === null || g === undefined ? "—" : formatAmount(g, opts))
export const int = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("en-US"))

export function ago(ms: number | null | undefined, now = Date.now()) {
	if (!ms) return "—"
	const s = Math.max(0, Math.round((now - ms) / 1000))
	return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} m ago` : s < 172800 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} days ago` // hours up to 48, then days
}
/** How long, in words: "12 min", "5 h 20 m", "2 days" (days from 48 h on). */
export function spanWords(ms: number) {
	const m = Math.floor(ms / 60000)
	if (m < 1) return "under a minute"
	if (m < 60) return `${m} min`
	if (m < 2880) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`
	return `${Math.floor(m / 1440)} days`
}
/** A time in the viewer's own time zone, with the zone named: "Dec 19, 2026, 7:30:12 PM CST". */
export const localTime = (ms: number | null | undefined) => (!ms ? "—" : new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" }))

/** One way to write shortened addresses and subnet names in text from the chain or indexer: "5EKzV…pQiAw", "STOCK (SN3)". */
export const tidy = (s: string, tickers?: Map<number, string>) => {
	const t = s.replace(/(\w)\.\.\.(\w)/g, "$1…$2")
	return tickers ? t.replace(/\bSN(\d+)\b/g, (m, n) => (tickers.get(Number(n)) ? `${tickers.get(Number(n))} (SN${n})` : m)) : t
}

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

/** One compact format for big numbers in a column: 32.93K, 16.64M, 1.20B, 1.20T (always 2 decimals, upper-case units); under 10,000 written out with separators and 2 decimals (9,770.00). */
export function compact(grains: bigint | number | string | null | undefined): string {
	if (grains === null || grains === undefined) return "—"
	const t = Number(BigInt(grains) / (GRAIN / 1000n)) / 1000
	if (Math.abs(t) >= 1e4) return abbrev(t)
	if (t !== 0 && Math.abs(t) < 0.01) return amount(BigInt(grains), { dp: 2 })
	return t.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
const SUB = "₀₁₂₃₄₅₆₇₈₉"
/** A price with 4 significant digits (2,2777 → 2.278, 1,143.88 → 1,144); below 0.0001 as 0.0₇1234 (the subscript counts the zeros). */
export function price(p: { n: number | bigint; d: number | bigint } | null | undefined, sig = 4): string {
	if (!p) return "—"
	const v = Number(p.n) / Number(p.d)
	if (v === 0) return "0"
	if (v > 0 && v < 1e-4) {
		let zeros = -Math.floor(Math.log10(v)) - 1
		let digits = Math.round(v * 10 ** (zeros + sig)).toString().padStart(sig, "0")
		if (digits.length > sig) { zeros -= 1; digits = "1" + "0".repeat(sig - 1) } // rounded up to 10000: one zero fewer
		return "0.0" + String(zeros).split("").map((c) => SUB[Number(c)]).join("") + digits
	}
	const decimals = Math.max(0, Math.min(9, sig - 1 - Math.floor(Math.log10(Math.abs(v)))))
	return v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}
export { priceValue, siltFor } from "@silt/lib/units.mjs"
export const subnetName = (m: { ticker?: string | null; netuid: number }) => m?.ticker ?? "SN" + m?.netuid
export { yearlyRate, formatRate, rateTooHigh, RATE_TOO_HIGH } from "@silt/lib/units.mjs"
/** A yearly fraction as a daily return, always shown (even when high): 0.0244 → "≈ 0.07% a day", 324 → "≈ 88.7% a day". */
export const formatDaily = (yearly: number | null | undefined, suffix = " a day") => {
	if (yearly === null || yearly === undefined || !isFinite(yearly)) return "—"
	const p = (yearly / 365) * 100
	// 2 decimals; below 0.01% decimals go on up to the first significant digit, cut off (0.0049 → 0.004)
	let dp = 2
	if (p > 0 && p < 0.01) dp = Math.min(9, -Math.floor(Math.log10(p)))
	const cut = Math.floor(p * 10 ** dp + 1e-9) / 10 ** dp
	return "≈ " + (p > 0 && p < 0.01 ? cut : p).toLocaleString("en-US", { maximumFractionDigits: dp, minimumFractionDigits: dp }) + "%" + suffix
}
export function duration(ms: number) {
	if (!isFinite(ms) || ms < 0) return "—"
	const m = Math.floor(ms / 60000), hh = Math.floor(m / 60), mm = m % 60
	return hh ? `${hh} h ${String(mm).padStart(2, "0")} m` : `${mm} m`
}

// ---- Events and call arguments for people: tokens, not grains ----------------------------------
const AMOUNT_KEY = /(amount|alpha|silt|refund|fee|deposit|stake|balance|reward|burn|value|tip|free|reserved|bonded|dust|left|remaining|issuance|emission)/i
const ID_KEY = /(^|_)(id|offer_id|netuid|uid|index|era|block|nonce)$/i
/** A dispatch error code ("Balances.FundsUnavailable") in words. */
export const errorWords = (code: string | null | undefined) => {
	if (!code) return "something went wrong"
	const name = code.split(".").pop() ?? code
	if (/FundsUnavailable|InsufficientBalance|NotEnoughBalance|LiquidityRestrictions/.test(name)) return "not enough funds"
	if (/BadOrigin|NoPermission/.test(name)) return "not allowed"
	return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()
}
export const humanName = (s: string) => s.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().replace(/\boffers?\b/g, (m) => (m === "offer" ? "order" : "orders")).replace(/^./, (c) => c.toUpperCase())
const isPrice = (v: any) => v && typeof v === "object" && "n" in v && "d" in v && Object.keys(v).length === 2
const isAddr = (v: unknown) => typeof v === "string" && /^(5[1-9A-HJ-NP-Za-km-z]{40,}|silt_[a-z0-9]{20,})$/.test(v)

/** One value for a person: price → "129.08", grains under an amount-like key → tokens, long ids shortened. */
export function plainValue(key: string, v: any): string {
	if (v === null || v === undefined) return "none"
	if (isPrice(v)) return price({ n: Number(v.n), d: Number(v.d) }) + " SILT"
	if (typeof v === "bigint" || typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v))) {
		if (ID_KEY.test(key) || key === "netuid") return key.includes("netuid") ? "SN" + v : "#" + Number(v).toLocaleString("en-US")
		if (AMOUNT_KEY.test(key)) return amount(BigInt(v), { dp: 4, min: 0 })
		return Number(v).toLocaleString("en-US")
	}
	if (typeof v === "string") return isAddr(v) ? shortAddress(v) : /^0x[0-9a-f]{40,}$/i.test(v) ? v.slice(0, 10) + "…" + v.slice(-6) : v.length > 48 ? v.slice(0, 48) + "…" : v
	if (typeof v === "boolean") return v ? "yes" : "no"
	if (Array.isArray(v)) return v.length > 3 ? `${v.length} items` : v.map((x) => plainValue(key, x)).join(", ")
	if (typeof v === "object") {
		const e = Object.entries(v)
		return e.length === 1 ? plainValue(e[0]![0], e[0]![1]) : e.map(([k, x]) => `${humanName(k).toLowerCase()} ${plainValue(k, x)}`).join(", ")
	}
	return String(v)
}
/** "offer #1301910 · subnet token 0.8388 · price 129.08 SILT" */
export function plainParts(data: any): string {
	if (data === null || data === undefined) return ""
	if (Array.isArray(data) || typeof data !== "object") return plainValue("", data)
	const nu = (data as any).netuid
	return Object.entries(data)
		.filter(([, v]) => v !== null && v !== undefined)
		.map(([k, v]) => {
			let t = plainValue(k, v)
			if (/^(silt|fee|deposit|refund|burn)/i.test(k) && typeof t === "string" && /^[\d.,]+$/.test(t)) t += " SILT"
			else if (/alpha/i.test(k) && nu !== undefined && /^[\d.,]+$/.test(t)) t += ` SN${nu}`
			return `${humanName(k).toLowerCase()} ${t}`
		})
		.join(" · ")
}
/** The whole value as indented JSON, long hex shortened, never cut off. */
export const rawJson = (v: unknown) => valueText(v, 200_000, true)

/** Amounts shown to people in trading: 4 decimals, rounded (not cut), so a field, a button and a receipt agree. */
export const round4 = (g: bigint) => ((g + 50_000n) / 100_000n) * 100_000n
/** 4 decimals, cut off and never rounded up (as Silt Wallet): 0.099999999 is 0.0999, so an amount read off the page or copied is never more than is held. */
export const amount4 = (g: bigint | null | undefined): string => (g === null || g === undefined ? "—" : amount(g, { dp: 4, min: 4 }))

/** A plain number on a chart axis: 1,234 · 12.30K · 4.50M (same units as compact). */
export const axisNumber = (v: number): string => (Math.abs(v) >= 1e4 ? abbrev(v) : v.toLocaleString("en-US", { maximumFractionDigits: 2 }))


/** Above this daily yield (in %) a note explains why it is high. */
export const HIGH_DAILY = 1
export const HIGH_DAILY_TIP = "High because little is staked with this validator. It falls as more people stake."
export const isHighDaily = (yearly: number | null | undefined) => yearly !== null && yearly !== undefined && isFinite(yearly) && (yearly / 365) * 100 > HIGH_DAILY
