import { useRouterState } from "@tanstack/react-router"
import { useEffect } from "react"
import { isTestnetNow } from "@/lib/testnet"

const NAMES: [RegExp, (m: RegExpMatchArray) => string][] = [
	[/^\/explorer$/, () => "Explorer"],
	[/^\/network$/, () => "Network"],
	[/^\/accounts$/, () => "Accounts"],
	[/^\/faucet$/, () => "Get test SILT"],
	[/^\/block\/(.+)$/, (m) => (/^\d+$/.test(m[1]!) ? `Block #${Number(m[1]).toLocaleString("en-US")}` : "Block")],
	[/^\/tx\/(.+)$/, () => "Transaction"],
	[/^\/account\/(.+)$/, () => "Account"],
	[/^\/hotkey\/(.+)$/, () => "Hotkey"],
	[/^\/markets$/, () => "Subnets"],
	[/^\/trade$/, () => "Trade"],
	[/^\/trade\/(\d+)\/advanced$/, (m) => `Advanced trade · Subnet ${m[1]}`],
	[/^\/trade\/(\d+)$/, (m) => `Trade · Subnet ${m[1]}`],
	[/^\/stake$/, () => "Stake"],
	[/^\/subnets$/, () => "Subnets"],
	[/^\/subnets\/register$/, () => "Register a subnet"],
	[/^\/subnets\/(\d+)$/, (m) => `Subnet ${m[1]}`],
	[/^\/validators$/, () => "Validators"],
	[/^\/validator\/(.+)$/, () => "Validator"],
	[/^\/portfolio$/, () => "Portfolio"],
	[/^\/activity$/, () => "Activity"],
]

/** The tab title for an address in the app, e.g. "Stake · Siltapp", "Block #1 · Siltapp". */
export const pageTitle = (path: string, testnet?: boolean) => {
	if (path === "/faucet" && !(testnet ?? isTestnetNow())) return "Page not found · Siltapp" // the Faucet page exists on the testnet only
	for (const [re, name] of NAMES) { const m = path.match(re); if (m) return `${name(m)} · Siltapp` }
	return "Page not found · Siltapp"
}

export const usePageTitle = () => {
	const path = useRouterState({ select: (s) => s.location.pathname })
	useEffect(() => { document.title = pageTitle(path.replace(/\/$/, "") || "/") }, [path])
}
