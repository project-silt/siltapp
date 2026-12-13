import "@/assets/fonts/fonts.css"
import "./index.css"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import ThemeProvider from "@/App.Theme"
import { router } from "@/router"
import { SiltProvider } from "@/silt/SiltProvider"
import { applyLegacyHash } from "@/legacyHash"
import { applyPalette } from "@/palette"

applyPalette() // the colours of the chosen theme (System, Light or Dark) as CSS variables, before anything draws

applyLegacyHash() // #account/5… (the wallet, the old portal, old links) becomes #/account/5…
// a hash typed or clicked in the page fires popstate before the router looks; registered first, this runs first
window.addEventListener("popstate", applyLegacyHash)

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: 1 } } })

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<ThemeProvider>
			<QueryClientProvider client={queryClient}>
				<SiltProvider>
					<RouterProvider router={router} />
				</SiltProvider>
			</QueryClientProvider>
		</ThemeProvider>
	</StrictMode>,
)
