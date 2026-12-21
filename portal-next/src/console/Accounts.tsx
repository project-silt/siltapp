// Accounts: only the accounts Silt Wallet shares. Console creates, imports and stores no keys.
import { useEffect, useState } from "react"
import { decodeTree, showText } from "@silt/lib/tree.mjs"
import { storageKeyFor } from "@silt/lib/console-state.mjs"
import type { Chain } from "./chain"
import type { WalletApi, WalletAccount } from "./wallet"

const field = (n: any, name: string) => (n?.k === "struct" ? n.fields.find((f: any) => f.name === name)?.node : undefined)
async function balance(chain: Chain, address: string): Promise<string> {
	const { key } = storageKeyFor(chain.reg, "System", "Account", [address])
	const raw = await chain.rpc("state_getStorage", [key])
	if (!raw) return "No funds yet"
	const free = field(field(decodeTree(chain.reg.types, chain.reg.storage.System.Account.value, raw).node, "data"), "free")
	return free?.silt ? free.silt : free ? String(free.v) : "unknown"
}

export function Accounts({ chain, wallet }: { chain: Chain; wallet: WalletApi }) {
	const s = wallet.state
	return (
		<section className="c-card" data-accounts>
			<h2>Accounts</h2>
			<p className="c-note">Console shows the accounts Silt Wallet shares with it. It doesn’t create, import or store keys, and in-browser accounts are off. Every transaction is approved inside Silt Wallet.</p>
			{s.status === "checking" && <p className="c-note" role="status">Looking for Silt Wallet…</p>}
			{s.status === "missing" && <p className="c-note" data-wallet-state="missing">Silt Wallet isn’t installed in this browser. Install it to see your accounts and send transactions.</p>}
			{(s.status === "idle" || s.status === "connecting") && <div className="c-actions"><button className="c-btn" data-connect disabled={s.status === "connecting"} onClick={wallet.connect}>{s.status === "connecting" ? "Waiting for Silt Wallet…" : "Connect Silt Wallet"}</button></div>}
			{s.status === "refused" && <><p className="c-bad" role="alert" data-wallet-state="refused">{s.code === "Rejected" ? "You declined in Silt Wallet." : s.code === "Locked" ? "Unlock Silt Wallet and try again." : "Silt Wallet didn’t connect (" + showText(s.code) + "). This site may not be allowed by your wallet version."}</p><div className="c-actions"><button className="c-btn" data-connect onClick={wallet.connect}>Try again</button></div></>}
			{s.status === "outdated" && <p className="c-bad" role="alert" data-wallet-state="outdated">Please update Silt Wallet. This version can’t be used with Silt Console.</p>}
			{s.status === "connected" && <Connected chain={chain} wallet={wallet} accounts={s.accounts} network={s.network} />}
		</section>
	)
}

function Connected({ chain, wallet, accounts, network }: { chain: Chain; wallet: WalletApi; accounts: WalletAccount[]; network: { genesisHash?: string; name?: string } | null }) {
	const known = !!network?.genesisHash, same = known && network!.genesisHash!.toLowerCase() === chain.net.genesis.toLowerCase()
	return (
		<>
			{!known && <p className="c-bad" role="alert" data-network-mismatch>Silt Wallet didn’t say which network it is on, so Console won’t send anything. Update Silt Wallet.</p>}
			{known && !same && <p className="c-bad" role="alert" data-network-mismatch>Silt Wallet is on a different network ({showText(network?.name ?? "unknown")}) from this page ({chain.net.label}). Switch it in the wallet’s Network settings.</p>}
			{!accounts.length && <p className="c-note">Silt Wallet isn’t sharing any account with this site. Share one in the wallet’s Connected sites page.</p>}
			<table className="c-table"><thead><tr><th>Name</th><th>Silt address</th><th>Free balance</th></tr></thead><tbody>
				{accounts.map((a) => <Row key={a.address} chain={chain} a={a} />)}
			</tbody></table>
			<div className="c-actions small"><button className="c-btn ghost" data-disconnect onClick={wallet.disconnect}>Disconnect</button></div>
		</>
	)
}
function Row({ chain, a }: { chain: Chain; a: WalletAccount }) {
	const [bal, setBal] = useState("…")
	useEffect(() => { let dead = false; balance(chain, a.address).then((b) => !dead && setBal(b), () => !dead && setBal("could not read")); return () => { dead = true } }, [chain, a.address])
	return <tr data-account-row><td>{showText(a.name ?? "Account")}</td><td className="t-val">{showText(a.address)}</td><td data-balance>{bal}</td></tr>
}
