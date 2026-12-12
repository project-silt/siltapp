import { createHashHistory, createRootRoute, createRoute, createRouter, Navigate, Outlet } from "@tanstack/react-router"

import { Layout } from "@/app-shell/Layout"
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
import { TxPage } from "@/pages/explorer/Tx"

// Hash routes (#/explorer), like the current portal, so the site stays a folder of static files.
const root = createRootRoute({ component: Outlet, notFoundComponent: () => <Navigate to="/explorer" /> })
const layout = createRoute({ getParentRoute: () => root, id: "app", component: Layout })

const page = <P extends string>(path: P, component: () => React.ReactNode) =>
	createRoute({ getParentRoute: () => layout, path, component })

const routes = [
	createRoute({ getParentRoute: () => layout, path: "/", component: () => <Navigate to="/explorer" /> }),
	page("/explorer", ExplorerHome),
	page("/block/$id", BlockPage),
	page("/tx/$hash", TxPage),
	page("/account/$address", AccountPage),
	page("/markets", () => <Placeholder title="Markets" from="Silt markets list (StellarTerm Markets)" />),
	page("/trade", () => <Placeholder title="Trade" from="StellarTerm Swap and Exchange" />),
	page("/stake", () => <Placeholder title="Stake" from="Talisman staking" />),
	page("/subnets", SubnetsPage),
	page("/subnets/$netuid", SubnetPage),
	page("/validators", ValidatorsPage),
	page("/validator/$stash", ValidatorPage),
	page("/portfolio", PortfolioPage),
	page("/_long", LongValuesPage),
]

const routeTree = root.addChildren([layout.addChildren(routes)])
export const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: "intent" })

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router
	}
}
