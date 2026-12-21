import { useEffect, useRef, useState } from "react"
import { ActionButton, AccountLink, inputCls, PageHead, Panel } from "@/components/silt/ui"
import { useSilt } from "@/silt/SiltProvider"
import { localTime } from "@/lib/rounds"
import { cn } from "@/util/cn"

/** Where the faucet lives on the testnet host. The old standalone page at /faucet/ keeps working for old links. */
export const CLAIM_URL = "/faucet/v1/claim"

export type ClaimResult =
	| { kind: "sent"; amount: number; block: string; address: string }
	| { kind: "refused"; text: string }

/** The next UTC midnight after `now`: the faucet's limits (one claim per address, per IP and in total) all reset then. */
export const nextUtcDay = (now: number) => Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000

/** What the faucet answered, in plain words. A refusal keeps the faucet's own reason; for the daily limits it adds when claiming opens again, in local time. */
export function readAnswer(status: number, j: any, now = Date.now()): ClaimResult {
	if (j?.ok) return { kind: "sent", amount: Number(j.amount), block: String(j.block), address: String(j.address ?? "") }
	const reason = typeof j?.error === "string" && j.error ? j.error : `the faucet answered with an error (HTTP ${status}); try again in a minute`
	const daily = /\(UTC\)|per day|today|daily limit/i.test(reason)
	return { kind: "refused", text: `Not sent: ${reason}.${daily ? ` You can claim again after ${localTime(nextUtcDay(now))}.` : ""}`.replace(/\.\./g, ".") }
}

export async function claim(address: string, signal?: AbortSignal): Promise<ClaimResult> {
	let r: Response
	try {
		r = await fetch(CLAIM_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }), signal })
	} catch {
		return { kind: "refused", text: "Not sent: couldn’t reach the faucet. Try again in a minute." }
	}
	let j: any = null
	try { j = await r.json() } catch { /* an HTML error page: readAnswer words it */ }
	return readAnswer(r.status, j)
}

/** Test SILT for the testnet: type or paste an Silt address (your connected account is filled in), press the button. */
export const FaucetPage = () => {
	const { walletState: w } = useSilt()
	const mine: string = w.status === "connected" ? (w.address ?? "") : ""
	const [addr, setAddr] = useState(mine)
	const edited = useRef(false)
	useEffect(() => { if (!edited.current) setAddr(mine) }, [mine]) // follows the wallet until the person types
	const [busy, setBusy] = useState(false)
	const [result, setResult] = useState<ClaimResult | null>(null)
	const go = async () => {
		setBusy(true); setResult(null)
		const r = await claim(addr.trim())
		setResult(r); setBusy(false)
	}
	const typedSilt = addr.trim().startsWith("silt_")
	return (
		<section className="py-4">
			<PageHead title="Get test SILT" sub="Test SILT has no value. It lets you try staking, trading and subnets on the testnet." />
			<Panel title="Test SILT">
				<label htmlFor="faucet-address" className="text-foreground/80 mb-1 block text-sm">Silt address to send it to</label>
				<div className="flex max-w-2xl flex-col gap-3 sm:flex-row">
					<input id="faucet-address" className={cn(inputCls, "flex-1 font-mono text-sm")} value={addr} spellCheck={false} autoComplete="off" placeholder="5…"
						onChange={(e) => { edited.current = true; setAddr(e.target.value) }} onKeyDown={(e) => { if (e.key === "Enter" && addr.trim() && !busy) void go() }} />
					<ActionButton disabled={busy || !addr.trim()} onClick={() => void go()}>{busy ? "Sending…" : "Get test SILT"}</ActionButton>
				</div>
				{mine && addr === mine ? <p className="text-foreground/60 mt-2 text-sm">This is your connected account. You can change it.</p> : null}
				{typedSilt ? <p className="text-foreground/60 mt-2 text-sm">The faucet reads a silt_ address and sends to the same Silt address, shown as 5… afterwards.</p> : null}
				<div aria-live="polite" className="mt-4 max-w-2xl text-base">
					{result?.kind === "sent" ? (
						<p className="border-foreground/20 rounded-lg border px-3 py-2">
							Sent {result.amount} test SILT{result.address ? <> to <AccountLink address={result.address} /></> : null}. <a className="underline" href={`#/block/${result.block}`}>View the block it is in</a>.
						</p>
					) : result ? <p className="bg-warn/10 text-warn rounded-lg px-3 py-2">{result.text}</p> : null}
				</div>
			</Panel>
		</section>
	)
}
export default FaucetPage
