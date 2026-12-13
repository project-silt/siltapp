import { Outlet } from "@tanstack/react-router"
import { Suspense, useEffect, useState } from "react"
import { ErrorBox } from "@/components/silt/ui"
import { usePageTitle } from "@/hooks/usePageTitle"
import { useSilt } from "@/silt/SiltProvider"
import artDark from "@/assets/art-dark.svg"
import artLight from "@/assets/art-light.svg"

import { SiteFooter } from "@/components/widgets/SiteFooter"
import { SiteNav } from "@/components/widgets/SiteNav"
import { Toaster } from "@/ui/molecules/Toaster"

/** A banner when the network can't be reached: no head block after 8 s, or the chain connection has gone quiet for 30 s. */
const Offline = () => {
	const { head, error, pick } = useSilt()
	const name = /test/i.test(pick?.network?.label ?? "") ? "the Silt testnet" : "the Silt network"
	const [late, setLate] = useState(false)
	const best = head?.best
	useEffect(() => {
		setLate(false)
		const t = setTimeout(() => setLate(true), best ? 30_000 : 8_000)
		return () => clearTimeout(t)
	}, [best])
	if (!error && !late) return null
	return (
		<div className="mx-auto w-full max-w-screen-xl px-4 sm:px-8">
			<ErrorBox>
				<div className="flex flex-wrap items-center justify-between gap-3">
					<span>
						{error ? (/reach/i.test(error) ? `Can’t reach ${name}.` : error) : (best ? `No new block for a while: the connection to ${name} may have dropped. Retrying.` : `Can’t reach ${name}. Retrying.`)}
						{best ? <span className="text-foreground/60"> Last block seen: #{best.toLocaleString("en-US")}.</span> : null}
					</span>
					<button type="button" className="border-foreground/30 rounded-full border px-4 py-1.5 text-sm font-bold" onClick={() => location.reload()}>Try again</button>
				</div>
			</ErrorBox>
		</div>
	)
}

// Talisman Portal's Layout: nav on top, content in a centred column, footer at the bottom.
export const Layout = ({ children }: { children?: React.ReactNode }) => {
	usePageTitle()
	return (
	<div className="flex min-h-screen flex-col gap-8">
		{/* Calm background art from the Estuary sediment waves: fixed, low opacity, behind everything, on every page. */}
		<div aria-hidden className="page-art pointer-events-none fixed inset-0 -z-10 overflow-hidden">
			<div className="art-dark absolute inset-0 bg-[right_bottom] bg-no-repeat [background-size:max(75%,60rem)_auto]" style={{ backgroundImage: `url(${artDark})` }} />
			<div className="art-light absolute inset-0 bg-[right_bottom] bg-no-repeat [background-size:max(75%,60rem)_auto]" style={{ backgroundImage: `url(${artLight})` }} />
		</div>
		<SiteNav contentClassName="mx-auto w-full max-w-screen-xl px-4 sm:px-8" />
		<Offline />
		<Suspense fallback={<p className="text-foreground/60 mx-auto w-full max-w-screen-xl px-8">Loading…</p>}>
			<main className="mx-auto w-full max-w-screen-xl flex-grow px-4 sm:px-8">
				{children ?? <Outlet />}
			</main>
			<SiteFooter className="mx-auto mt-16 w-full max-w-screen-xl px-8" />
		</Suspense>
		<Toaster />
	</div>
	)
}
