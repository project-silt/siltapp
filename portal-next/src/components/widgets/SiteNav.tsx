import { ThemeSwitch } from "./ThemeSwitch"
import { Link, useRouterState } from "@tanstack/react-router"
import { type ReactElement, useEffect, useState } from "react"
import { ConnectButton } from "@/components/molecules/ConnectButton"
import { NetworkPill } from "@/components/molecules/NetworkPill"
import { Activity, BarChart, Check, Menu, PieChart, Repeat, Search, Zap } from "@/icons"
import { cn } from "@/util/cn"
import { useSilt } from "@/silt/SiltProvider"
import { WALLET_INSTALL_URL } from "@silt/config.mjs"

import { SiteFooter } from "./SiteFooter"
import { SiteLogo } from "./SiteLogo"
import { SiteMobileNav } from "./SiteMobileNav"
import { SiteNavItem } from "./SiteNavItem"
import { NAV } from "./nav"

const ICONS: Record<string, ReactElement<{ className?: string }>> = {
	Explorer: <Search />,
	Markets: <BarChart />,
	Trade: <Repeat />,
	Stake: <Zap />,
	Subnets: <Activity />,
	Validators: <Check />,
	Portfolio: <PieChart />,
}

// Talisman Portal's SiteNav, with Silt's pages, network pill and wallet button.
export const SiteNav = ({ className, contentClassName }: { className?: string; contentClassName?: string }) => {
	const { walletState, pick, source } = useSilt()
	const badge = source?.kind === "mock" ? "Demo data" : pick?.network?.badge
	const [mobileNavOpen, setMobileNavOpen] = useState(false)
	const path = useRouterState({ select: (s) => s.location.pathname })
	// The menu closes on any move to another page (links, back button, search) and when the window grows past the phone layout.
	useEffect(() => { setMobileNavOpen(false) }, [path])
	useEffect(() => {
		const wide = matchMedia("(min-width: 1200px)")
		const close = () => { if (wide.matches) setMobileNavOpen(false) }
		wide.addEventListener("change", close)
		return () => wide.removeEventListener("change", close)
	}, [])

	return (
		// z-50 keeps this above the fullscreen suspense loader, so you can still navigate while a page loads
		<header className={cn("relative z-50", className)}>
			<div
				className="pointer-events-none absolute bottom-0 left-0 right-0 top-0 z-0 opacity-5"
				style={{
					backgroundColor: "hsla(50,78%,75%,1)",
					backgroundImage: `
              radial-gradient(at 31% 67%, hsla(178,35%,52%,1) 0px, transparent 50%),
              radial-gradient(at 69% 30%, hsla(253,45%,72%,1) 0px, transparent 50%),
              radial-gradient(at 61% 49%, hsla(237,80%,74%,1) 0px, transparent 50%),
              radial-gradient(at 27% 27%, hsla(100,48%,70%,1) 0px, transparent 50%),
              radial-gradient(at 70% 0%, hsla(39,77%,77%,1) 0px, transparent 50%)`,
					backgroundPosition: "center",
					backgroundSize: "100% 400%",
				}}
			/>
			<div className={cn("flex h-24 items-center justify-between gap-6 max-[399px]:gap-1 min-[1200px]:h-32 min-[1200px]:gap-8", contentClassName)}>
				<div className="flex min-w-0 flex-1 items-center gap-2 max-[399px]:gap-1 min-[1200px]:flex-initial">
					<Link to="/explorer">
						<SiteLogo responsive />
					</Link>
					{/* On phones the network pill is hidden: keep the badge (Testnet, Demo data) beside the logo so test money is never mistaken for real. */}
					{badge ? <span className="bg-primary/20 text-link whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold sm:hidden">{badge}</span> : null}
				</div>
				<nav aria-label="Main" className="hidden items-center gap-5 min-[1200px]:flex xl:gap-8">
					{NAV.map((n) => (
						<SiteNavItem key={n.to} label={n.label} icon={ICONS[n.label]!} to={n.to} />
					))}
				</nav>
				<div className="flex items-center gap-3 max-[399px]:[&_a]:px-3 max-[399px]:[&_button]:px-3 max-[399px]:[&_button]:text-sm">
					<NetworkPill className="hidden sm:flex" />
					<ThemeSwitch className="hidden min-[1200px]:flex" />
					{walletState.status !== "connected" ? <a className="text-muted-foreground hover:text-foreground hidden whitespace-nowrap text-sm underline underline-offset-4 min-[1500px]:block" href={WALLET_INSTALL_URL} target="_blank" rel="noopener">Get the wallet</a> : null}
					<ConnectButton />
				</div>
				<div className="flex items-center justify-end min-[1200px]:hidden">
					<button className="block p-4 max-[399px]:p-2" type="button" aria-label="Menu" onClick={() => setMobileNavOpen(true)}>
						<Menu />
					</button>
				</div>
			</div>

			{/* Mobile nav drawer */}
			<SiteMobileNav
				open={mobileNavOpen}
				onRequestDismiss={() => setMobileNavOpen(false)}
				headerIcon={<SiteLogo />}
				footer={<SiteFooter />}
			>
				{NAV.map((n) => (
					<Link key={n.to} to={n.to} onClick={() => setMobileNavOpen(false)}>
						<SiteMobileNav.Item label={n.label} icon={ICONS[n.label]!} active={path === n.to || path.startsWith(n.to + "/")} />
					</Link>
				))}
				<div className="px-4 py-3"><ThemeSwitch className="w-fit" /></div>
			</SiteMobileNav>
		</header>
	)
}
