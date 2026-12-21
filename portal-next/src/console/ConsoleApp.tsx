import { useEffect, useMemo, useState } from "react"
import { consoleNetwork } from "./network"
import { useChain } from "./chain"
import { ChainState } from "./ChainState"
import { ConstantsTab, EventsTab } from "./MetaTabs"
import { Explorer } from "./Explorer"
import { NetworkTab } from "./NetworkTab"
import { Accounts } from "./Accounts"
import { Extrinsics } from "./Extrinsics"
import { useWallet } from "./wallet"

const TABS = [
	{ id: "accounts", label: "Accounts" },
	{ id: "network", label: "Network" },
	{ id: "chainstate", label: "Chain state" },
	{ id: "extrinsics", label: "Extrinsics" },
	{ id: "constants", label: "Constants" },
	{ id: "events", label: "Events" },
	{ id: "explorer", label: "Explorer" },
] as const
type TabId = (typeof TABS)[number]["id"]

const tabFromHash = (): TabId => { const id = location.hash.replace(/^#\/?/, "").split("/")[0]; return (TABS.find((t) => t.id === id)?.id ?? "chainstate") as TabId }

export function ConsoleApp() {
	const net = useMemo(() => consoleNetwork(location), [])
	const chain = useChain(net)
	const wallet = useWallet()
	const [tab, setTab] = useState<TabId>(tabFromHash)
	useEffect(() => { const f = () => setTab(tabFromHash()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f) }, [])
	useEffect(() => { document.title = `${TABS.find((t) => t.id === tab)?.label ?? "Console"} · Silt Console` }, [tab])

	if (!net) return <main className="c-page"><p className="c-note">Silt Console isn’t available at this address.</p></main>
	return (
		<>
			<header className="c-header">
				<div className="c-header-in">
					<a className="c-brand" href="#/chainstate">Silt Console</a>
					<nav className="c-tabs" aria-label="Console">
						{TABS.map((t) => <a key={t.id} href={`#/${t.id}`} className={"c-tab" + (t.id === tab ? " on" : "")} aria-current={t.id === tab ? "page" : undefined}>{t.label}</a>)}
					</nav>
					<div className="c-right">
						<a className="c-net" data-console-network={net.key} href={net.other.url} title={`Switch to ${net.other.key}`}>{net.label}</a>
						{chain.status === "ready" && <span className="c-head" data-console-head>#{chain.chain.head.number.toLocaleString("en-US")}</span>}
					</div>
				</div>
			</header>
			<main className="c-page" data-console-tab={tab}>
				{chain.status === "connecting" && <p className="c-note" role="status">Connecting to {net.label.toLowerCase()}…</p>}
				{chain.status === "error" && <p className="c-note c-bad" role="alert">{chain.message}</p>}
				{chain.status === "ready" && tab === "chainstate" && <ChainState chain={chain.chain} />}
				{chain.status === "ready" && tab === "constants" && <ConstantsTab chain={chain.chain} />}
				{chain.status === "ready" && tab === "events" && <EventsTab chain={chain.chain} />}
				{chain.status === "ready" && tab === "explorer" && <Explorer chain={chain.chain} />}
				{chain.status === "ready" && tab === "accounts" && <Accounts chain={chain.chain} wallet={wallet} />}
				{chain.status === "ready" && tab === "extrinsics" && <Extrinsics chain={chain.chain} wallet={wallet} />}
				{chain.status === "ready" && tab === "network" && <NetworkTab chain={chain.chain} />}
				{chain.status === "ready" && !["chainstate", "constants", "events", "explorer", "network", "accounts", "extrinsics"].includes(tab) && <Soon label={TABS.find((t) => t.id === tab)!.label} />}
			</main>
		</>
	)
}

function Soon({ label }: { label: string }) {
	return <section className="c-card"><h2>{label}</h2><p className="c-note">This tab is being built.</p></section>
}
