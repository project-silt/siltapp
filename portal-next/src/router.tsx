import { createHashHistory, createRootRoute, createRoute, createRouter, Navigate, Outlet } from "@tanstack/react-router"

import { Layout } from "@/app-shell/Layout"
import { Placeholder } from "@/pages/Placeholder"
import { ExplorerHome } from "@/pages/explorer/Home"

// Hash routes (#/explorer), like the current portal, so the site stays a folder of static files.
const root = createRootRoute({ component: Outlet, notFoundComponent: () => <Navigate to="/explorer" /> })
const layout = createRoute({ getParentRoute: () => root, id: "app", component: Layout })

const page = <P extends string>(path: P, component: () => React.ReactNode) =>
	createRoute({ getParentRoute: () => layout, path, component })

const routes = [
	createRoute({ getParentRoute: () => layout, path: "/", component: () => <Navigate to="/explorer" /> }),
	page("/explorer", ExplorerHome),
	page("/markets", () => <Placeholder title="Markets" from="Silt markets list (StellarTerm Markets)" />),
	page("/trade", () => <Placeholder title="Trade" from="StellarTerm Swap and Exchange" />),
	page("/stake", () => <Placeholder title="Stake" from="Talisman staking" />),
	page("/subnets", () => <Placeholder title="Subnets" from="Taostats explorer subnets" />),
	page("/portfolio", () => <Placeholder title="Portfolio" from="Talisman portfolio" />),
]

const routeTree = root.addChildren([layout.addChildren(routes)])
export const router = createRouter({ routeTree, history: createHashHistory(), defaultPreload: "intent" })

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router
	}
}
