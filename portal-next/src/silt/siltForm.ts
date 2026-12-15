// The silt_… form of a 5… address (ADDRESS-WORDING.md): other people's addresses show silt_… when the chain knows
// the account's key. Lookups are batched into one chain read, cached, and fall back to the 5… form when unknown.
import { useEffect, useSyncExternalStore } from "react"
import { useSilt } from "@/silt/SiltProvider"

const found = new Map<string, string | null>() // address → silt_… (null: checked, none)
const asked = new Set<string>()
const queue = new Set<string>()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
let version = 0
const emit = () => { version++; listeners.forEach((f) => f()) }

function schedule(source: any) {
	if (timer) return
	timer = setTimeout(async () => {
		timer = null
		const batch = [...queue]
		queue.clear()
		try {
			const info: Map<string, any> = await source.addressInfo(batch)
			for (const a of batch) found.set(a, info.get(a)?.silt ?? null)
		} catch {
			for (const a of batch) asked.delete(a) // try again next time it is shown
		}
		emit()
	}, 40)
}

export function useSiltForm(address: string | null | undefined): string | null {
	const { source } = useSilt()
	useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => version)
	useEffect(() => {
		if (!address || !source?.addressInfo || !/^5/.test(address) || asked.has(address)) return
		asked.add(address)
		queue.add(address)
		schedule(source)
	}, [address, source])
	return (address && found.get(address)) || null
}

/** What is known right now (no lookup): the silt_… form of an address, if it has been read already. */
export const siltNow = (address: string | null | undefined) => (address && found.get(address)) || null

/** silt_AgQH…7Q4q (the 5… form stays 5EPaW…kA3Yo). */
export const shortSilt = (a: string) => (a.startsWith("silt_") ? a.slice(0, 9) + "…" + a.slice(-4) : a.length > 14 ? a.slice(0, 5) + "…" + a.slice(-5) : a)
