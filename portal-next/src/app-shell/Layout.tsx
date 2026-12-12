import { Outlet } from "@tanstack/react-router"
import { Suspense } from "react"

import { SiteFooter } from "@/components/widgets/SiteFooter"
import { SiteNav } from "@/components/widgets/SiteNav"
import { Toaster } from "@/ui/molecules/Toaster"

// Talisman Portal's Layout: nav on top, content in a centred column, footer at the bottom.
export const Layout = () => (
	<div className="flex min-h-screen flex-col gap-8">
		<SiteNav contentClassName="mx-auto w-full max-w-screen-xl px-4 sm:px-8" />
		<Suspense fallback={<p className="text-foreground/60 mx-auto w-full max-w-screen-xl px-8">Loading…</p>}>
			<main className="mx-auto w-full max-w-screen-xl flex-grow px-4 sm:px-8">
				<Outlet />
			</main>
			<SiteFooter className="mx-auto mt-16 w-full max-w-screen-xl px-8" />
		</Suspense>
		<Toaster />
	</div>
)
