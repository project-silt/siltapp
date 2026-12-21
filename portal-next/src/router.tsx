import { createHashHistory, createRootRoute, createRoute, createRouter, lazyRouteComponent, Link, Navigate, notFound, Outlet } from "@tanstack/react-router"

import { Layout } from "@/app-shell/Layout"
import { isTestnetNow } from "@/lib/testnet"
import { PageHead } from "@/components/silt/ui"
import { SearchBox } from "@/components/silt/SearchBox"

// Hash routes (#/explorer), like the current portal, so the site stays a folder of static files.
// An address that is not a page shows a short "Page not found" inside the normal layout, with the search box.
const NotFound = () => (
	<section className="py-4">
		<PageHead title="Page not found" sub="There is no page at this address." />
		<div className="bg-card border-foreground/10 max-w-2xl rounded-lg border p-5">
			<p className="text-muted-foreground mb-3 text-sm">Search for an address, a block, a transaction or a subnet instead:</p>
			<SearchBox />
			<p className="mt-4 text-sm"><Link to="/explorer" className="text-link underline underline-offset-4">Go to the Explorer</Link></p>
		</div>
	</section>
)
const root = createRootRoute({ component: Outlet, notFoundComponent: () => <Layout><NotFound /></Layout> })
const layout = createRoute({ getParentRoute: () => root, id: "app", component: Layout })

// Each page is its own file, fetched when first opened, so the first load carries only the shell.
const pages = {
	MarketsPage: () => import("@/pages/markets/Markets"),
	TradePage: () => import("@/pages/trade/Trade"),
	Placeholder: () => import("@/pages/Placeholder"),
	AccountPage: () => import("@/pages/explorer/Account"),
	HotkeyPage: () => import("@/pages/explorer/Hotkey"),
	BlockPage: () => import("@/pages/explorer/Block"),
	ExplorerHome: () => import("@/pages/explorer/Home"),
	SubnetPage: () => import("@/pages/subnets/Subnet"),
	ValidatorPage: () => import("@/pages/validators/Validator"),
	ValidatorsPage: () => import("@/pages/validators/Validators"),
	PortfolioPage: () => import("@/pages/portfolio/Portfolio"),
	LongValuesPage: () => import("@/pages/LongValues"),
	AdvancedRoute: () => import("@/pages/trade/Advanced"),
	SwapRoute: () => import("@/pages/trade/Swap"),
	NetworkPage: () => import("@/pages/explorer/Network"),
	RegisterPage: () => import("@/pages/subnets/Register"),
	ActivityPage: () => import("@/pages/portfolio/Activity"),
	StakePage: () => import("@/pages/stake/Stake"),
	AccountsPage: () => import("@/pages/accounts/Accounts"),
	FaucetPage: () => import("@/pages/faucet/Faucet"),
	TxPage: () => import("@/pages/explorer/Tx"),
} as const
const page = <P extends string>(path: P, name: keyof typeof pages) =>
	createRoute({ getParentRoute: () => layout, path, component: lazyRouteComponent(pages[name] as () => Promise<any>, name as never) })
// The Stake page can open with a validator already chosen: #/stake?validator=<address>.
const stakeRoute = createRoute({ getParentRoute: () => layout, path: "/stake", validateSearch: (s: Record<string, unknown>): { validator?: string } => (typeof s.validator === "string" ? { validator: s.validator } : {}), component: lazyRouteComponent(pages.StakePage as () => Promise<any>, "StakePage" as never) })

// The accounts list pages with #/accounts?page=2.
const accountsRoute = createRoute({ getParentRoute: () => layout, path: "/accounts", validateSearch: (s: Record<string, unknown>): { page?: number } => (Number.isInteger(Number(s.page)) && Number(s.page) > 1 ? { page: Number(s.page) } : {}), component: lazyRouteComponent(pages.AccountsPage as () => Promise<any>, "AccountsPage" as never) })
// The Faucet page exists on the testnet only: on mainnet this address is "Page not found", like any other.
const faucetRoute = createRoute({ getParentRoute: () => layout, path: "/faucet", beforeLoad: () => { if (!isTestnetNow()) throw notFound() }, component: lazyRouteComponent(pages.FaucetPage as () => Promise<any>, "FaucetPage" as never) })

const routes = [
	createRoute({ getParentRoute: () => layout, path: "/", component: () => <Navigate to="/explorer" /> }),
	page("/explorer", "ExplorerHome"),
	page("/network", "NetworkPage"),
	accountsRoute,
	faucetRoute,
	page("/block/$id", "BlockPage"),
	page("/tx/$hash", "TxPage"),
	page("/account/$address", "AccountPage"),
	page("/hotkey/$address", "HotkeyPage"),
	createRoute({ getParentRoute: () => layout, path: "/markets", component: () => <Navigate to="/trade" replace /> }),
	createRoute({ getParentRoute: () => layout, path: "/swap", component: () => <Navigate to="/trade" replace /> }),
	page("/trade", "TradePage"),
	page("/trade/$netuid", "SwapRoute"),
	page("/trade/$netuid/advanced", "AdvancedRoute"),
	stakeRoute,
	page("/subnets", "MarketsPage"),
	page("/subnets/register", "RegisterPage"),
	page("/subnets/$netuid", "SubnetPage"),
	page("/validators", "ValidatorsPage"),
	page("/validator/$stash", "ValidatorPage"),
	page("/portfolio", "PortfolioPage"),
	page("/activity", "ActivityPage"),
	page("/_long", "LongValuesPage"),
]

const routeTree = root.addChildren([layout.addChildren(routes)])
// Page changes cross-fade (View Transitions); the header keeps its own layer so it never moves. Skipped under reduced motion.
export const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: "intent", defaultViewTransition: typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches })

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router
	}
}
