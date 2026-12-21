import { useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Dialog } from "@/ui/atoms/Dialog"
import { Button } from "@/ui/atoms/Button"
import { cn } from "@/util/cn"
import { useSilt } from "@/silt/SiltProvider"
import { shortAddr } from "@/silt/siltForm"
import { WALLET_INSTALL_URL } from "@silt/config.mjs"


/** The full address in the monospace style, in groups of 6 (like the unknown-address check), wrapping inside its box. Copying it gives the plain address. */
export const AddressGroups = ({ address, className }: { address: string; className?: string }) => (
	<span className={cn("font-mono [overflow-wrap:anywhere]", className)}>{(address.match(/.{1,6}/g) ?? [address]).map((g, i) => <span key={i} className="mr-1.5 inline-block">{g}</span>)}</span>
)

/** The connected-account chip: it opens a small menu (full address, Copy address, View account, Disconnect) instead of disconnecting at once. */
const AccountMenu = ({ address, balance, onDisconnect }: { address: string; balance: number | null; onDisconnect: () => void }) => {
	const [open, setOpen] = useState(false)
	const [copied, setCopied] = useState<string | null>(null)
	const box = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!open) return
		const off = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus() } }
		document.addEventListener("pointerdown", off); document.addEventListener("keydown", esc)
		return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc) }
	}, [open])
	const item = "hover:bg-foreground/10 block w-full rounded-lg px-3 py-2 text-left text-sm font-bold"
	return (
		<div ref={box} className="relative">
			<button type="button" aria-haspopup="true" aria-expanded={open} aria-label="Connected account" onClick={() => setOpen(!open)} className="border-foreground/30 hover:border-foreground/60 flex items-center whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold">
				<span className="font-mono">{shortAddr(address)}</span>
				{balance !== null ? <span className="text-foreground/60 ml-2 hidden min-[1500px]:inline">{balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} SILT</span> : null}
			</button>
			{open ? (
				<div role="group" aria-label="Connected account" className="bg-card border-foreground/15 absolute right-0 top-full z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-xl border p-3 shadow-lg">
					<p className="text-foreground/60 mb-1 text-xs">Connected account</p>
					<p className="mb-2 text-sm leading-relaxed" data-account-address><AddressGroups address={address} /></p>
					<button type="button" className={item} onClick={async () => {
						try { await navigator.clipboard.writeText(address); setCopied("Copied") } catch { setCopied("Select the address above and copy it") }
						setTimeout(() => setCopied(null), 1800)
					}}>{copied ?? "Copy address"}</button>
					<Link to="/account/$address" params={{ address }} className={item} onClick={() => setOpen(false)}>View account</Link>
					<hr className="border-foreground/10 my-1" />
					<button type="button" className={cn(item, "text-down")} onClick={() => { setOpen(false); onDisconnect() }}>Disconnect</button>
				</div>
			) : null}
		</div>
	)
}

// The wallet button. The Silt Wallet connection is the current portal's own code (wallet.mjs).
export const ConnectButton = () => {
	const { wallet, walletState: w, source, account } = useSilt()
	const [installing, setInstalling] = useState(false)
	const [tried, setTried] = useState(false)
	const btn = useRef<HTMLElement>(null)
	const close = () => { setInstalling(false); setTimeout(() => btn.current?.querySelector("button")?.focus(), 0) } // focus goes back to the Connect button
	// A first press with no wallet installed opens the install steps instead of just renaming the button.
	useEffect(() => { if (tried && w.status === "missing") { setInstalling(true); setTried(false) } }, [tried, w.status])
	if (w.status === "connected" && w.address) return <AccountMenu address={w.address} balance={account ? Number(account.free) / 1e9 : null} onDisconnect={() => wallet.disconnect()} />
	if (w.status === "missing")
		return (
			<>
				<span ref={btn} className="contents"><Button onClick={() => setInstalling(true)}>Connect</Button></span>
				<Dialog open={installing} onRequestDismiss={close} className="bg-card text-foreground border-foreground/10 m-auto max-w-[44rem] rounded-lg border p-6 backdrop:bg-black/60">
					<h2 className="font-surtexpanded text-xl font-bold">Install Silt Wallet</h2>
					<p className="mt-3 text-sm">Silt Wallet is a browser extension for Chrome, Brave and Edge. It keeps your keys on your computer and signs every Silt transaction; Siltapp never sees them.</p>
					<ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
						<li><a className="text-link underline" href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer noopener">Add Silt Wallet to Chrome ↗</a></li>
						<li>Create an account in the wallet and write down its recovery words.</li>
						<li>Come back here and press <b>Try again</b>.</li>
					</ol>
					<p className="text-foreground/60 mt-3 text-sm">Just looking? Every page works without a wallet, and you can paste any address into the Explorer search to see it.</p>
					<div className="mt-5 flex justify-end gap-3">
						<Button variant="outlined" onClick={close}>Close</Button>
						<Button onClick={async () => { await wallet?.connect(); close() }}>Try again</Button>
					</div>
				</Dialog>
			</>
		)
	return (
		<Button disabled={!source || w.status === "connecting"} onClick={() => { setTried(true); wallet?.connect() }}>
			{w.status === "connecting" ? "Connecting…" : "Connect"}
		</Button>
	)
}
