import { Link } from "@tanstack/react-router"
import { type ReactNode, useCallback, useState } from "react"
import { explain } from "@silt/wallet.mjs"
import { summarizeEvents } from "@silt/ui.mjs"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

export type TxState = { kind: "idle" | "wait" | "ok" | "declined" | "err"; text?: ReactNode }

/**
 * Sign and send a call through Silt Wallet, following it from approval to confirmation. The flow is the
 * current portal's sendTx (ui.mjs): same statuses, same wording of failures. The result shows inline.
 */
export function useSendTx() {
	const { wallet, markets } = useSilt()
	const [state, setState] = useState<TxState>({ kind: "idle" })
	const send = useCallback(
		async (call: { pallet: string; method: string; args: Record<string, unknown> }, o: { what: string; memo?: string; until?: "final" | "in-block"; onInBlock?: () => void }) => {
			if (!wallet) return { status: "failed" }
			const ctx = { marketOf: (n: number) => markets.find((m: any) => m.netuid === n) ?? null }
			let early: (s: any) => void = () => {}
			const inBlock = new Promise<any>((r) => (early = r))
			setState({ kind: "wait", text: "Approve in Silt Wallet…" })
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
					if (s.status === "in-block" && o.until === "in-block") early(s)
					if (s.status === "awaiting-approval") setState({ kind: "wait", text: "Approve in Silt Wallet…" })
					else if (s.status === "submitted") setState({ kind: "wait", text: "Sent; waiting for a block…" })
					else if (s.status === "in-block" || s.status === "final") {
						if (s.status === "in-block") o.onInBlock?.()
						setState({ kind: "ok", text: <><b>{s.status === "final" ? "Done. " : "In a block. "}</b>{summarizeEvents(s.events, ctx) || o.what}{link(s)}</> })
					} else if (s.status === "rejected") setState({ kind: "declined", text: "Not sent: you declined in Silt Wallet." })
					else setState({ kind: "err", text: <><b>{s.status === "dropped" ? "Dropped. " : "Failed. "}</b>{explain(s.error)}{link(s)}</> })
				},
			})
			return Promise.race([done, inBlock]) as Promise<{ status: string }>
		},
		[wallet, markets],
	)
	return { send, state, clear: () => setState({ kind: "idle" }) }
}

/** The inline result of a send: waiting, done, declined or failed. */
export const TxResult = ({ state }: { state: TxState }) =>
	state.kind === "idle" ? null : (
		<p
			role="status"
			aria-live="polite"
			className={cn("mt-3 rounded-lg px-3 py-2 text-sm", state.kind === "ok" && "bg-up/10", state.kind === "err" && "bg-down/10", (state.kind === "wait" || state.kind === "declined") && "bg-foreground/10 text-foreground/70")}
		>
			{state.text}
		</p>
	)
