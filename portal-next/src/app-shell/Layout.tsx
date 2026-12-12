import { Outlet } from "@tanstack/react-router"
import { Suspense, useEffect, useState } from "react"
import { ErrorBox } from "@/components/silt/ui"
import { useSilt } from "@/silt/SiltProvider"

import { SiteFooter } from "@/components/widgets/SiteFooter"
import { SiteNav } from "@/components/widgets/SiteNav"
import { Toaster } from "@/ui/molecules/Toaster"

/** A banner when the network can't be reached: no head block after 8 s, or the chain connection has gone quiet for 30 s. */
const Offline = () => {
	const { head, error, source } = useSilt()
	const [late, setLate] = useState(false)
	const best = head?.best
	useEffect(() => {
		setLate(false)
		if (!source) return
		const t = setTimeout(() => setLate(true), best ? 30_000 : 8_000)
		return () => clearTimeout(t)
	}, [best, source])
	if (!error && !late) return null
	return (
		<div className="mx-auto w-full max-w-screen-xl px-4 sm:px-8">
			<ErrorBox>
				<div className="flex flex-wrap items-center justify-between gap-3">
					<span>
						{error ?? (best ? "No new block for a while: the connection to the network may have dropped. Reconnecting…" : "Can’t reach the network right now. This page keeps trying.")}
						{best ? <span className="text-foreground/60"> Last block seen: #{best.toLocaleString("en-US")}.</span> : null}
					</span>
					<button type="button" className="border-foreground/30 rounded-full border px-4 py-1.5 text-sm font-bold" onClick={() => location.reload()}>Retry</button>
				</div>
			</ErrorBox>
		</div>
	)
}

// Talisman Portal's Layout: nav on top, content in a centred column, footer at the bottom.
export const Layout = () => (
	<div className="flex min-h-screen flex-col gap-8">
		<SiteNav contentClassName="mx-auto w-full max-w-screen-xl px-4 sm:px-8" />
		<Offline />
		<Suspense fallback={<p className="text-foreground/60 mx-auto w-full max-w-screen-xl px-8">Loading…</p>}>
			<main className="mx-auto w-full max-w-screen-xl flex-grow px-4 sm:px-8">
				<Outlet />
			</main>
			<SiteFooter className="mx-auto mt-16 w-full max-w-screen-xl px-8" />
		</Suspense>
		<Toaster />
	</div>
)
