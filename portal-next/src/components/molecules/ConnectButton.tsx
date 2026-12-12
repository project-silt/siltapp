import { Button } from "@/ui/atoms/Button"
import { useSilt } from "@/silt/SiltProvider"
import { WALLET_INSTALL_URL } from "@silt/config.mjs"

const short = (a: string) => a.slice(0, 6) + "…" + a.slice(-4)

// The wallet button. The Silt Wallet connection is the current portal's own code (wallet.mjs).
export const ConnectButton = () => {
	const { wallet, walletState: w, source, account } = useSilt()
	if (w.status === "connected" && w.address)
		return (
			<Button variant="outlined" onClick={() => wallet.disconnect()} title="Disconnect">
				<span className="font-mono">{short(w.address)}</span>
				{account ? <span className="text-foreground/60 ml-2 hidden sm:inline">{(Number(account.free) / 1e9).toFixed(2)} SILT</span> : null}
			</Button>
		)
	if (w.status === "missing")
		return (
			<Button as="a" href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer noopener">
				Install Silt Wallet
			</Button>
		)
	return (
		<Button disabled={!source || w.status === "connecting"} onClick={() => wallet?.connect()}>
			{w.status === "connecting" ? "Connecting…" : "Connect"}
		</Button>
	)
}
