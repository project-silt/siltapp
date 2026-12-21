// The ONLY file in Silt Console that touches the wallet (window.injectedWeb3["silt-wallet"]).
// Console holds no keys and builds no transactions: it asks Silt Wallet to submit a named call (silt.submit) and follows the status.
// API: design/WALLET-DAPP-API.md. A wallet without silt.capabilities() is "too old": Console offers nothing.
import { useEffect, useRef, useState } from "react"

export type WalletAccount = { address: string; name?: string; kind?: string }
export type Capabilities = { network: any; specVersion: number; advanced: boolean; calls: { pallet: string; method: string }[] }
export type TxStatus = { id: string; status: string; txHash?: string; blockHash?: string; blockNumber?: number; fee?: string; events?: any[]; error?: { code: string; message: string } }
export type WalletState =
	| { status: "checking" | "missing" | "idle" | "connecting" }
	| { status: "refused"; code: string }
	| { status: "outdated" }
	| { status: "connected"; accounts: WalletAccount[]; network: { genesisHash?: string; name?: string } | null; caps: Capabilities }

const APP = "Silt Console"
const find = async (ms = 1000): Promise<any | null> => {
	const t0 = Date.now()
	for (;;) { const w = (globalThis as any).injectedWeb3?.["silt-wallet"]; if (w) return w; if (Date.now() - t0 >= ms) return null; await new Promise((r) => setTimeout(r, 100)) }
}
// calls is string[] like "Staking.bond" (the wallet's real shape); {pallet, method} objects are accepted too. Both parts must be plain identifiers.
const IDENT = /^[A-Za-z][A-Za-z0-9_]{0,63}$/
const parseCall = (x: any): { pallet: string; method: string } | null => {
	let pallet: unknown, method: unknown
	if (typeof x === "string") { const i = x.indexOf("."); if (i < 0) return null; pallet = x.slice(0, i); method = x.slice(i + 1) } else if (x && typeof x === "object") { pallet = x.pallet; method = x.method } else return null
	return typeof pallet === "string" && typeof method === "string" && IDENT.test(pallet) && IDENT.test(method) ? { pallet, method } : null
}
export const safeCaps = (c: any): Capabilities | null => (c && typeof c === "object" && Array.isArray(c.calls) ? { network: c.network ?? null, specVersion: Number(c.specVersion) || 0, advanced: c.advanced === true, calls: c.calls.map(parseCall).filter((x: any) => x !== null) } : null)

export function useWallet() {
	const [state, setState] = useState<WalletState>({ status: "checking" })
	const inj = useRef<any>(null), unsubs = useRef<(() => void)[]>([])
	useEffect(() => { let dead = false; find(1000).then((w) => { if (!dead) setState({ status: w ? "idle" : "missing" }) }); return () => { dead = true; for (const u of unsubs.current) u() } }, [])

	async function connect() {
		setState({ status: "connecting" })
		const ext = await find(1000)
		if (!ext) return setState({ status: "missing" })
		try {
			const i = await ext.enable(APP)
			// capabilities() works only after enable() and reveals no account. A wallet without it is too old for Console.
			const caps = typeof i.silt?.capabilities === "function" ? safeCaps(await i.silt.capabilities()) : null
			if (!caps) return setState({ status: "outdated" })
			inj.current = i
			for (const u of unsubs.current) u()
			let accounts: WalletAccount[] = ((await i.accounts.get()) ?? []).filter((a: any) => a && typeof a.address === "string")
			let network: any = (await Promise.resolve(i.silt.network?.()).catch(() => null)) ?? null
			const push = () => setState({ status: "connected", accounts, network, caps })
			unsubs.current = [i.accounts.subscribe((a: any[]) => { accounts = (a ?? []).filter((x) => x && typeof x.address === "string"); push() })]
			if (i.silt.subscribeNetwork) unsubs.current.push(i.silt.subscribeNetwork((n: any) => { network = n; push() }))
			push()
		} catch (e: any) { setState({ status: "refused", code: String(e?.code ?? "Unauthorized") }) }
	}
	function disconnect() { for (const u of unsubs.current) u(); unsubs.current = []; inj.current = null; setState({ status: "idle" }) }
	/** The one send path. Resolves with the last status; never throws. */
	async function submit(req: { address: string; genesisHash: string; call: { pallet: string; method: string; args: object }; memo?: string }, onStatus: (s: TxStatus) => void): Promise<TxStatus> {
		const fail = (code: string, message: string): TxStatus => { const s = { id: "local", status: "failed", error: { code, message } }; onStatus(s); return s }
		if (!inj.current) return fail("Unauthorized", "Connect Silt Wallet first.")
		try { return await inj.current.silt.submit(req, onStatus) } catch (e: any) { return fail(String(e?.code ?? "Dropped"), String(e?.message ?? "")) }
	}
	return { state, connect, disconnect, submit }
}
export type WalletApi = ReturnType<typeof useWallet>
