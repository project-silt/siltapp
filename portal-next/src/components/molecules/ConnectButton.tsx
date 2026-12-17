import { useEffect, useRef, useState } from "react"
import { WithTip } from "@/components/silt/ui"
import { Dialog } from "@/ui/atoms/Dialog"
import { Button } from "@/ui/atoms/Button"
import { useSilt } from "@/silt/SiltProvider"
import { shortSilt, useSiltForm } from "@/silt/siltForm"
import { WALLET_INSTALL_URL } from "@silt/config.mjs"


// The wallet button. The Silt Wallet connection is the current portal's own code (wallet.mjs).
export const ConnectButton = () => {
	const { wallet, walletState: w, source, account } = useSilt()
	const [installing, setInstalling] = useState(false)
	const [tried, setTried] = useState(false)
	const silt = useSiltForm(w.address) // the wallet's own silt_ form, else the chain's
	const btn = useRef<HTMLElement>(null)
	const close = () => { setInstalling(false); setTimeout(() => btn.current?.querySelector("button")?.focus(), 0) } // focus goes back to the Connect button
	// A first press with no wallet installed opens the install steps instead of just renaming the button.
	useEffect(() => { if (tried && w.status === "missing") { setInstalling(true); setTried(false) } }, [tried, w.status])
	if (w.status === "connected" && w.address)
		return (
			<WithTip text={`${silt ?? w.address}\nClick to disconnect`} focusable>
			<button type="button" onClick={() => wallet.disconnect()} aria-label="Disconnect" className="border-foreground/30 hover:border-foreground/60 flex items-center whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold">
				<span className="font-mono">{shortSilt(silt ?? w.address)}</span>
				{account ? <span className="text-foreground/60 ml-2 hidden min-[1500px]:inline">{(Number(account.free) / 1e9).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} SILT</span> : null}
			</button>
			</WithTip>
		)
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
