import { createHashHistory, createRootRoute, createRoute, createRouter, Navigate, Outlet } from "@tanstack/react-router"

import { Layout } from "@/app-shell/Layout"
import { MarketsPage } from "@/pages/markets/Markets"
import { Placeholder } from "@/pages/Placeholder"
import { AccountPage } from "@/pages/explorer/Account"
import { BlockPage } from "@/pages/explorer/Block"
import { ExplorerHome } from "@/pages/explorer/Home"
import { SubnetPage } from "@/pages/subnets/Subnet"
import { SubnetsPage } from "@/pages/subnets/Subnets"
import { ValidatorPage } from "@/pages/validators/Validator"
import { ValidatorsPage } from "@/pages/validators/Validators"
import { PortfolioPage } from "@/pages/portfolio/Portfolio"
import { LongValuesPage } from "@/pages/LongValues"
import { AdvancedRoute } from "@/pages/trade/Advanced"
import { SwapRoute } from "@/pages/trade/Swap"
import { RichListPage } from "@/pages/explorer/RichList"
import { NetworkPage } from "@/pages/explorer/Network"
import { RegisterPage } from "@/pages/subnets/Register"
import { ActivityPage } from "@/pages/portfolio/Activity"
import { StakePage } from "@/pages/stake/Stake"
import { TxPage } from "@/pages/explorer/Tx"

// Hash routes (#/explorer), like the current portal, so the site stays a folder of static files.
const root = createRootRoute({ component: Outlet, notFoundComponent: () => <Navigate to="/explorer" /> })
const layout = createRoute({ getParentRoute: () => root, id: "app", component: Layout })

const page = <P extends string>(path: P, component: () => React.ReactNode) =>
	createRoute({ getParentRoute: () => layout, path, component })

const routes = [
	createRoute({ getParentRoute: () => layout, path: "/", component: () => <Navigate to="/explorer" /> }),
	page("/explorer", ExplorerHome),
	page("/holders", RichListPage),
	page("/network", NetworkPage),
	page("/block/$id", BlockPage),
	page("/tx/$hash", TxPage),
	page("/account/$address", AccountPage),
	page("/markets", MarketsPage),
	page("/trade", SwapRoute),
	page("/trade/$netuid", SwapRoute),
	page("/trade/$netuid/advanced", AdvancedRoute),
	page("/stake", StakePage),
	page("/subnets", SubnetsPage),
	page("/subnets/register", RegisterPage),
	page("/subnets/$netuid", SubnetPage),
	page("/validators", ValidatorsPage),
	page("/validator/$stash", ValidatorPage),
	page("/portfolio", PortfolioPage),
	page("/activity", ActivityPage),
	page("/_long", LongValuesPage),
]

const routeTree = root.addChildren([layout.addChildren(routes)])
export const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: "intent" })

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router
	}
}
