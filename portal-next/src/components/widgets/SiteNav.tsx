import { ThemeSwitch } from "./ThemeSwitch"
import { Link, useRouterState } from "@tanstack/react-router"
import { type ReactElement, useEffect, useState } from "react"
import { ConnectButton } from "@/components/molecules/ConnectButton"
import { NetworkPill } from "@/components/molecules/NetworkPill"
import { BarChart, Check, Menu, PieChart, Repeat, Search, Zap, ZapPlus } from "@/icons"
import { useIsTestnet } from "@/lib/testnet"
import { cn } from "@/util/cn"
import { useSilt } from "@/silt/SiltProvider"
import { TESTNET_FAUCET_URL, WALLET_INSTALL_URL } from "@silt/config.mjs"

import { SiteFooter } from "./SiteFooter"
import { SiteLogo } from "./SiteLogo"
import { SiteMobileNav } from "./SiteMobileNav"
import { SiteNavItem } from "./SiteNavItem"
import { NAV } from "./nav"

const ICONS: Record<string, ReactElement<{ className?: string }>> = {
	Explorer: <Search />,
	Trade: <Repeat />,
	Subnets: <BarChart />,
	Stake: <Zap />,
	Validators: <Check />,
	Portfolio: <PieChart />,
}

// Talisman Portal's SiteNav, with Silt's pages, network pill and wallet button.
export const SiteNav = ({ className, contentClassName }: { className?: string; contentClassName?: string }) => {
	const { walletState } = useSilt()
	const [mobileNavOpen, setMobileNavOpen] = useState(false)
	const testnet = useIsTestnet() // the Faucet link exists on the testnet only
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
		<header className={cn("site-header relative z-50", className)}>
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
			<div className={cn("flex h-24 items-center gap-3 max-[359px]:gap-1 min-[1180px]:h-32 min-[1180px]:gap-8", contentClassName)}>
				<Link to="/explorer" data-header-item="logo" className="shrink-0" aria-label="Siltapp home">
					<SiteLogo responsive />
				</Link>
				<nav aria-label="Main" className="hidden min-w-0 flex-1 items-center justify-center gap-6 text-base min-[1180px]:flex min-[1400px]:gap-9">
					{NAV.map((n) => (
						<SiteNavItem key={n.to} label={n.label} icon={ICONS[n.label]!} to={n.to} />
					))}
					{testnet ? <SiteNavItem label="Faucet" icon={<ZapPlus />} href={TESTNET_FAUCET_URL} /> : null}
				</nav>
				<div className="ml-auto flex shrink-0 items-center gap-2 max-[639px]:[&_button:not([aria-label=Menu])]:!px-4 max-[359px]:[&_button:not([aria-label=Menu])]:!px-3 max-[639px]:[&_button:not([aria-label=Menu])]:!py-2 min-[640px]:gap-3">
					<NetworkPill />
					<ThemeSwitch className="hidden min-[1180px]:flex" />
					{walletState.status !== "connected" ? <a data-header-item="getwallet" className="text-muted-foreground hover:text-foreground hidden whitespace-nowrap text-sm underline underline-offset-4 min-[1700px]:block" href={WALLET_INSTALL_URL} target="_blank" rel="noopener">Get the wallet</a> : null}
					<span data-header-item="connect" className="contents"><ConnectButton /></span>
					<button data-header-item="menu" className="-mr-2 block p-3 min-[1180px]:hidden" type="button" aria-label="Menu" onClick={() => setMobileNavOpen(true)}>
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
				{testnet ? <a href={TESTNET_FAUCET_URL} onClick={() => setMobileNavOpen(false)}><SiteMobileNav.Item label="Faucet" icon={<ZapPlus />} active={false} /></a> : null}
				<div className="px-4 py-3"><ThemeSwitch className="w-fit" /></div>
			</SiteMobileNav>
		</header>
	)
}
