import { Link } from "@tanstack/react-router"
import { type ReactNode, useCallback, useRef, useState } from "react"
import { explain } from "@silt/wallet.mjs"
import { summarizeEvents } from "@silt/ui.mjs"
import { amount, amount4, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

export type TxState = { kind: "idle" | "wait" | "ok" | "declined" | "err" | "slow"; text?: ReactNode; step?: 0 | 1 | 2 | 3; what?: string }

/** One line from a transaction's events, with trade amounts rounded the way the form shows them. */
function summarize(events: any[] | undefined, ctx: any, requested?: bigint): string {
	const trades = (events ?? []).filter((e) => e.pallet === "OrderBook" && e.name === "Trade")
	if (trades.length) {
		const alpha = trades.reduce((s, e) => s + BigInt(e.data.alpha), 0n)
		const silt = trades.reduce((s, e) => s + BigInt(e.data.silt), 0n)
		const m = ctx?.marketOf?.(Number(trades[0].data.netuid))
		const placed = events!.find((e) => e.name === "OfferPlaced")
		const filled = trades[0].data.taker_side === "Buy" ? silt : alpha
		const rests = !!placed && !events!.some((e) => e.name === "OfferClosed" && String(e.data.offer_id) === String(placed.data.offer_id)) && (requested === undefined || filled < requested)
		return `${trades[0].data.taker_side === "Buy" ? "Bought" : "Sold"} ${amount4(alpha)} ${subnetName(m ?? { netuid: Number(trades[0].data.netuid) })} for ${amount4(silt)} SILT${rests ? "; the rest is an open order on the book" : ""}`
	}
	return summarizeEvents(events, ctx)
}

/**
 * Sign and send a call through Silt Wallet, following it from approval to confirmation. The flow is the
 * current portal's sendTx (ui.mjs): same statuses, same wording of failures. The result shows inline.
 */
export function useSendTx() {
	const { wallet, markets } = useSilt()
	const [state, setState] = useState<TxState>({ kind: "idle" })
	const inflight = useRef(false) // one request at a time: a second click while Silt Wallet has one open is ignored
	const seq = useRef(0) // which send is current: a late status from an earlier send (the bond's “Done.” during step 2) must not overwrite it
	const [open, setOpen] = useState(false) // the same fact for the buttons: it stays true until the transaction is confirmed, not just until it is in a block
	const send = useCallback(
		async (call: { pallet: string; method: string; args: Record<string, unknown> }, o: { what: string; requested?: bigint; memo?: string; until?: "final" | "in-block"; onInBlock?: () => void }) => {
			if (!wallet) return { status: "failed" }
			if (inflight.current) return { status: "busy" }
			inflight.current = true
			setOpen(true)
			const mine = ++seq.current
			let lastHash: string | undefined
			// If finality stalls or the wallet connection drops, don't lock the page for ever: say so and unlock.
			// The clock starts once the transaction is sent, not while the wallet window waits for the person to approve.
			let timer: ReturnType<typeof setTimeout> | undefined
			const arm = () => {
				if (timer) return
				timer = setTimeout(() => {
					if (seq.current !== mine || !inflight.current) return
					inflight.current = false
					setOpen(false)
					setState({ kind: "slow", what: o.what, text: <><b>Still waiting. </b>The page hasn’t heard that this was confirmed. Check the transaction before you try again.{lastHash ? <>{" · "}<Link to="/tx/$hash" params={{ hash: lastHash }} className="underline">View transaction</Link></> : null}</> })
				}, slowMs())
			}
			const ctx = { marketOf: (n: number) => markets.find((m: any) => m.netuid === n) ?? null }
			let early: (s: any) => void = () => {}
			const inBlock = new Promise<any>((r) => (early = r))
			setState({ kind: "wait", step: 0, what: o.what })
			const link = (s: any) =>
				s.txHash ? (
					<>
						{" · "}
						<Link to="/tx/$hash" params={{ hash: s.txHash }} className="underline">View transaction</Link>
					</>
				) : null
			const done = wallet.submit(call, {
				memo: o.memo ?? o.what,
				onStatus: (s: any) => {
					if (s.txHash) lastHash = s.txHash
					if (s.status === "submitted" || s.status === "in-block") arm()
					if (s.status === "in-block" && o.until === "in-block") early(s)
					if (seq.current !== mine) return
					if (s.status === "awaiting-approval") setState({ kind: "wait", step: 0, what: o.what })
					else if (s.status === "submitted") setState({ kind: "wait", step: 1, what: o.what })
					else if (s.status === "in-block" || s.status === "final") {
						if (s.status === "in-block") o.onInBlock?.()
						setState({ kind: "ok", what: o.what, step: s.status === "final" ? 3 : 2, text: <><b>{s.status === "final" ? "Done. " : "In a block: waiting for confirmation. "}</b>{s.status === "final" ? summarize(s.events, ctx, o.requested) || o.what : o.what}{link(s)}</> })
					} else if (s.status === "rejected") setState({ kind: "declined", what: o.what, text: "Not sent: you declined in Silt Wallet." })
					else setState({ kind: "err", what: o.what, text: <><b>{s.status === "dropped" ? "Dropped. " : "Failed. "}</b>{explain(s.error)}{link(s)}</> })
				},
			})
			return (Promise.race([done, inBlock]) as Promise<{ status: string }>).finally(() => { if (timer) clearTimeout(timer); if (seq.current === mine) { inflight.current = false; setOpen(false) } })
		},
		[wallet, markets],
	)
	return { send, state, busy: open, clear: () => setState({ kind: "idle" }), say: (text: ReactNode) => setState({ kind: "err", text }) }
}

/** How long a confirmed-or-not wait may last before the page stops locking its buttons. */
const slowMs = () => (globalThis as any).__SILT_SLOW_MS ?? 3 * 60_000 // the test build can shorten it

const STEPS = ["Approve in wallet", "Sent", "In block", "Confirmed"]

/** The inline result of a send: the four steps as one small line, then what happened. */
export const TxResult = ({ state }: { state: TxState }) =>
	state.kind === "idle" ? null : (
		<div role="status" aria-live="polite" className="mt-3 text-[1.4rem]">
			{state.what && state.kind === "wait" ? <p className="mb-1 font-bold">{state.what}…</p> : null}
			{state.step !== undefined ? (
				<p className="text-foreground/60 flex flex-wrap gap-x-2">
					{STEPS.map((t, i) => (
						<span key={t} className={cn(i === state.step && "text-foreground font-bold", i < state.step! && "text-up")}>{i < state.step! ? "✓ " : ""}{t}{i < 3 ? " ›" : ""}</span>
					))}
				</p>
			) : null}
			{state.text ? (
				<p className={cn("mt-1 rounded-lg px-3 py-2", state.kind === "ok" && "bg-up/10", state.kind === "err" && "bg-down/10", (state.kind === "declined" || state.kind === "slow") && "bg-foreground/10 text-foreground/70")}>{state.text}</p>
			) : null}
		</div>
	)
