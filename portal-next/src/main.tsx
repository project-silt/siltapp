import "@/assets/fonts/fonts.css"
import "./index.css"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import ThemeProvider from "@/App.Theme"
import { router } from "@/router"
import { SiltProvider } from "@/silt/SiltProvider"
import { applyLegacyHash, v1Redirect } from "@/legacyHash"
import { V1_EXPLORER_URL } from "@silt/config.mjs"
import { applyPalette } from "@/palette"

// A page fade that a quicker click or a redirect cuts short is not an error: keep the browser from reporting "Transition was skipped".
const startVT = document.startViewTransition?.bind(document)
if (startVT) document.startViewTransition = (cb?: ViewTransitionUpdateCallback) => {
	const t = startVT(cb)
	for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => {})
	return t
}

applyPalette() // the colours of the chosen theme (System, Light or Dark) as CSS variables, before anything draws

const v1 = v1Redirect(location.hash, V1_EXPLORER_URL, location.href)
if (v1) location.replace(v1) // a shared mining-era explorer link goes to /v1/ (launch config only)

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
