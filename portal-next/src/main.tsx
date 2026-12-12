import "@fontsource-variable/inter"
import "./index.css"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { RouterProvider } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import ThemeProvider from "@/App.Theme"
import { router } from "@/router"
import { SiltProvider } from "@/silt/SiltProvider"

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
