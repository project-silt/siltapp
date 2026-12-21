import { useEffect, useState, useSyncExternalStore } from "react"

// Subnet logos. The page never loads an address a subnet owner typed (strict CSP, no hotlinking): it asks the
// indexer's own logo cache (`/v1/subnet-logo/{netuid}`), checks what came back again here (type, size, file
// signature), and shows it as a data: image. Anything wrong, slow or missing falls back to the letter avatar.
export const MAX_LOGO_BYTES = 256 * 1024
const TYPES: Record<string, (b: Uint8Array) => boolean> = {
	"image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
	"image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
	"image/webp": (b) => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45,
	"image/gif": (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46,
}

let source: any = null
let flags = new Set<number>()
let version = 0
const subs = new Set<() => void>()
const done = new Map<string, Promise<string | null>>()

/** The provider tells this module which source to ask and which subnets have a logo set (so no request is made for the rest). */
export function setLogoSource(next: any, markets: { netuid: number; hasLogo?: boolean }[]) {
	const set = new Set(markets.filter((m) => m.hasLogo).map((m) => m.netuid))
	if (next === source && set.size === flags.size && [...set].every((n) => flags.has(n))) return
	source = next
	flags = set
	version++
	subs.forEach((f) => f())
}

/** Fetch and check one logo; null on any problem. Cached per address for the life of the page. */
export function loadLogo(url: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
	let p = done.get(url)
	if (!p) {
		p = (async () => {
			try {
				const r = await fetchImpl(url, { signal: AbortSignal.timeout(6000), credentials: "omit", referrerPolicy: "no-referrer" })
				if (!r.ok) return null
				const type = (r.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase()
				const check = TYPES[type]
				const len = Number(r.headers.get("content-length") ?? 0)
				if (!check || len > MAX_LOGO_BYTES) return null
				const bytes = new Uint8Array(await r.arrayBuffer())
				if (!bytes.length || bytes.length > MAX_LOGO_BYTES || !check(bytes)) return null
				let bin = ""
				for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
				return `data:${type};base64,${btoa(bin)}`
			} catch {
				return null
			}
		})()
		done.set(url, p)
		if (done.size > 300) done.delete(done.keys().next().value!)
	}
	return p
}

/** The checked logo for a subnet as a data: URL, or null (none set, still loading, or it failed: show the letter). */
export function useSubnetLogo(netuid: number): string | null {
	const v = useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => version)
	const url = flags.has(netuid) ? source?.logoUrl?.(netuid) ?? null : null
	const [img, setImg] = useState<string | null>(null)
	useEffect(() => {
		if (!url) { setImg(null); return }
		let dead = false
		loadLogo(url).then((x) => !dead && setImg(x))
		return () => { dead = true }
	}, [url, v])
	return url ? img : null
}

/** A link from a subnet's identity, made safe: only http(s) and mailto, never script or data. `kind` fills in a bare "owner/repo" or "discord.gg/…". */
export function safeLink(raw: string | null | undefined, kind: "web" | "github" | "discord" | "contact"): { href: string | null; text: string } | null {
	const t = (raw ?? "").trim()
	if (!t || /[\s<>"]/.test(t) && !/^[^\s@]+@[^\s@]+$/.test(t)) return t ? { href: null, text: t.slice(0, 200) } : null
	let href: string | null = null
	if (/^https?:\/\//i.test(t)) href = t
	else if (kind === "contact" && /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(t)) href = "mailto:" + t
	else if (kind === "github" && /^[\w.-]+\/[\w.-]+$/.test(t)) href = "https://github.com/" + t
	else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t)) href = "https://" + t
	if (href && !/^mailto:/.test(href)) { try { const u = new URL(href); if (!/^https?:$/.test(u.protocol)) href = null } catch { href = null } }
	return { href, text: t.replace(/^https?:\/\//i, "").replace(/\/$/, "").slice(0, 60) }
}
