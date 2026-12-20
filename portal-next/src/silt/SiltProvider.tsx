// Silt's chain, indexer and wallet, as React context. The data code is the same ES modules the
// current portal uses (../portal), so both read the chain the same way.
import { setLogoSource } from "@/lib/logo"
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react"
import { mockWalletAllowed, pickNetwork } from "@silt/config.mjs"
import { createMock } from "@silt/data/mock.mjs"
import { createV2 } from "@silt/data/v2.mjs"
import { createWallet } from "@silt/wallet.mjs"
import { same } from "@/lib/reader"

export type Head = { best?: number; finalized?: number; time?: number; finalizedAt?: number } | null
export type WalletState = {
	status: "idle" | "connecting" | "connected" | "missing" | "error" | string
	address?: string
	accounts: { address: string; name?: string; kind?: string }[]
	network?: { name?: string }
}

export type Silt = {
	pick: any
	source: any | null
	wallet: any | null
	head: Head
	walletState: WalletState
	markets: any[]
	account: any | null
	error: string | null
}

const Ctx = createContext<Silt | null>(null)
export const useSilt = () => {
	const v = useContext(Ctx)
	if (!v) throw new Error("useSilt outside SiltProvider")
	return v
}

async function openSource(pick: any) {
	if (pick.mode === "mock") {
		// Local only: `?offset=400000` makes the mock chain continue the first Silt chain, as mainnet does (its block 0 is the genesis, block 1 is #400,001).
		const offset = Number(new URLSearchParams(location.search).get("offset")) || 0
		const source = offset > 0 ? createMock({ heightOffset: offset, startBlock: 5_880 }) : createMock()
		// The test wallet is built in only when VITE_MOCK_WALLET is set (dev and tests); a release build has no such file.
		if (import.meta.env.VITE_MOCK_WALLET && mockWalletAllowed(pick)) {
			const { installMockWallet } = await import("@silt/data/mock-wallet.mjs")
			if (!(window as any).injectedWeb3?.["silt-wallet"]) installMockWallet(window, source)
		}
		return source
	}
	// Prices and market numbers are read again every 10 blocks (about 30 s), not every 2: calmer to read, lighter for the node.
	if (pick.mode === "v2") return createV2({ ...pick.network, marketEveryBlocks: 10 })
	return null
}

export function SiltProvider({ children }: { children: ReactNode }) {
	const pick = useMemo(() => pickNetwork(location), [])
	const [source, setSource] = useState<any | null>(null)
	const [wallet, setWallet] = useState<any | null>(null)
	const [head, setHead] = useState<Head>(null)
	const [walletState, setWalletState] = useState<WalletState>({ status: "idle", accounts: [] })
	const [markets, setMarkets] = useState<any[]>([])
	const [account, setAccount] = useState<any | null>(null)
	const [error, setError] = useState<string | null>(null)

	useEffect(() => {
		let off: (() => void)[] = []
		let dead = false
		openSource(pick)
			.then((s) => {
				if (dead) return
				if (!s) {
					setError("This network isn't live yet.")
					return
				}
				const w = createWallet({ appName: "siltapp", genesis: () => s.genesis })
				setSource(s)
				setWallet(w)
				off.push(s.onHead(setHead))
				off.push(s.onMarkets((m: any[]) => setMarkets((old) => (same(old, m) ? old : m))))
				let unAccount: (() => void) | undefined
				let watching: string | null = null // answers for any other account (a read that finishes after a switch) are dropped
				off.push(
					w.onChange((st: WalletState) => {
						setWalletState({ ...st })
						unAccount?.()
						unAccount = undefined
						watching = st.status === "connected" ? (st.address ?? null) : null
						setAccount(null)
						const mine = watching
						if (mine) unAccount = s.onAccount(mine, (v: any) => { if (watching === mine && (!v?.address || v.address === mine)) setAccount(v) })
					}),
				)
				off.push(() => unAccount?.())
				w.resume?.() // reconnect without a prompt if this site was approved before (the old portal does the same)
			})
			.catch((e) => setError(String(e?.message ?? e)))
		return () => {
			dead = true
			off.forEach((f) => typeof f === "function" && f())
			off = []
		}
	}, [pick])

	useEffect(() => setLogoSource(source, markets), [source, markets])
	const value = useMemo(
		() => ({ pick, source, wallet, head, walletState, markets, account, error }),
		[pick, source, wallet, head, walletState, markets, account, error],
	)
	return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
