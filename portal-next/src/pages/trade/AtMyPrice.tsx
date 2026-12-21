import { useEffect, useRef, useState } from "react"
import { ActionButton, Tip, WithTip } from "@/components/silt/ui"
import { amount4 } from "@/lib/format"
import { CHIP_LABEL, EMPTY_MARKET_TEXT, emptyMarket, NO_ORDER_TEXT, PRICE_HELP, priceChips, whyNoOrder } from "@/lib/limitPrice"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { excludeOwn, ownCrossed, quoteBuy, quoteSell } from "@silt/lib/book.mjs"
import { comparePrice, formatAmount, parseAmount, parsePrice, siltFor } from "@silt/lib/units.mjs"
import { FEE_TITLE, feeFor, feeText, offerTemplate } from "@silt/ui.mjs"

const DEPOSIT = 10_000_000n // every order holds this until it closes; it comes back
const FEE_FALLBACK = 3_100_000n

/**
 * "At my price" (Silt Wallet 4.4.3's second Swap tab): you name the price, the order waits on the book until someone matches it.
 * The price box is a real, labelled input with the book's prices one tap away, and the reason the button is off is always written under it.
 */
export const AtMyPrice = ({ netuid, unit, book, market }: { netuid: number; unit: string; book: any; market: any }) => {
	const { source, markets, account, wallet, walletState: w } = useSilt()
	const { send, state, clear } = useSendTx()
	const [side, setSide] = useState<"buy" | "sell">("buy")
	const [amountText, setAmountText] = useState("")
	const [priceTextState, setPriceText] = useState("")
	const [busy, setBusy] = useState(false)
	const [, tick] = useState(0)
	const priceInput = useRef<HTMLInputElement>(null)
	useEffect(() => { priceInput.current?.focus() }, []) // the price is the point of this tab
	const ctx = useRef<any>({})
	ctx.current = { source, markets, account, wallet, marketOf: (n: number) => markets.find((m: any) => m.netuid === n) ?? null }
	const connected = w.status === "connected"
	const al = account?.alpha?.find((x: any) => x.netuid === netuid)
	const qty: bigint | null = parseAmount(amountText)
	const priceTyped = priceTextState.trim() !== ""
	const limit = priceTyped ? parsePrice(priceTextState, side === "buy" ? "down" : "up") : null
	const mine: any[] | null = !connected ? [] : Array.isArray(account?.offers) ? account.offers.filter((o: any) => o.netuid === netuid) : null
	const open = book ? excludeOwn(book, side, mine ?? []) : null
	const total: bigint | null = qty && limit ? siltFor(qty, limit, side === "buy" ? "up" : "down") : null
	const avail: bigint | null = side === "buy" ? (account?.free ?? null) : (al?.free ?? (account ? 0n : null))
	const feeMax = feeFor(ctx.current, offerTemplate(netuid, side), () => tick((x) => x + 1))
	const FEE = feeMax ?? FEE_FALLBACK
	const tooMuch = !!qty && avail !== null && (side === "buy" ? !!total && total + FEE + DEPOSIT > avail : qty > avail)
	const lastV = market.last ? Number(market.last.n) / Number(market.last.d) : null

	let crossing: any = null, cancels: any[] = []
	if (qty && limit && open && total) {
		cancels = ownCrossed(mine ?? [], side, limit)
		const best = side === "buy" ? open.asks[0]?.price : open.bids[0]?.price
		if (best && (side === "buy" ? comparePrice(best, limit) <= 0 : comparePrice(best, limit) >= 0))
			crossing = side === "buy" ? quoteBuy({ asks: open.asks.filter((l: any) => comparePrice(l.price, limit) <= 0) }, { spend: total }) : quoteSell({ bids: open.bids.filter((l: any) => comparePrice(l.price, limit) >= 0) }, { spend: qty })
	}
	let warning: string | null = null
	if (limit && qty) {
		const lv = Number(limit.n) / Number(limit.d)
		if (crossing && side === "buy") warning = `Your price crosses the book. The chain spends all ${amount4(total!)} SILT this order sends while offers are at or below your price, so it can buy more than the ${amount4(qty)} ${unit} you typed.`
		else if (crossing) warning = "Your price crosses the book, so it fills straight away at the book’s prices."
		else if (lastV && Math.abs(lv - lastV) / lastV > 0.1) warning = `Your price is ${Math.round((Math.abs(lv - lastV) / lastV) * 100)}% ${lv > lastV ? "above" : "below"} the last trade. Check the price.`
	}

	const why = whyNoOrder({ connected, unreadable: false, reading: mine === null || !book, amount: qty, priceTyped, price: limit, tooMuch })
	const noOrderText = why && why !== "account" ? NO_ORDER_TEXT[why] : null
	const sideWord = side === "buy" ? "Buy" : "Sell"
	const chips = priceChips(book, market.last)
	const maxAmount = () => {
		if (avail === null) return
		if (side === "sell") return setAmountText(formatAmount(avail, { dp: 9, group: false }))
		const usable = avail > FEE + DEPOSIT ? avail - FEE - DEPOSIT : 0n
		const at = limit ?? book?.asks[0]?.price ?? null
		if (at) setAmountText(formatAmount((usable * BigInt(at.d)) / BigInt(at.n), { dp: 4, group: false }))
	}
	async function place() {
		if (!limit || !qty || !total) return
		setBusy(true)
		const s = side === "buy" ? "Buy" : "Sell"
		const amt = side === "buy" ? total : qty
		await send({ pallet: "OrderBook", method: "place_offer", args: { netuid, side: s, amount: String(amt), price: limit, stake_to: null, from_hotkey: null, on_limit: "Rest" } },
			{ what: crossing && side === "buy" ? `Spend ${amount4(total)} SILT on ${unit}, up to ${priceTextState.trim()} SILT each` : `${s} ${amount4(qty)} ${unit} at ${priceTextState.trim()} SILT`, requested: amt, onInBlock: () => setAmountText("") })
		setBusy(false)
	}
	const field = "bg-card mt-1 flex items-center gap-2 rounded-xl border px-4 py-3"
	const row = (k: React.ReactNode, v: React.ReactNode) => <div className="border-foreground/5 flex justify-between gap-4 border-b py-2 last:border-0"><dt className="text-foreground/60">{k}</dt><dd className="text-right">{v}</dd></div>
	return (
		<div data-at-my-price>
			<div className="mb-3 grid grid-cols-2 gap-2" role="tablist" aria-label="Side">
				{(["buy", "sell"] as const).map((s) => (
					<button key={s} type="button" role="tab" aria-selected={side === s} onClick={() => { setSide(s); clear() }} className={cn("rounded-full border py-2 text-[1.6rem] font-bold", side === s ? "border-primary bg-primary text-primary-foreground" : "border-foreground/30")}>{s === "buy" ? "Buy" : "Sell"} {unit}</button>
				))}
			</div>
			<label className="block">
				<span className="text-foreground/60 text-[1.4rem]">Amount of {unit}</span>
				<span className={cn(field, tooMuch ? "border-down" : "border-control")}>
					<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`Amount of ${unit}`} value={amountText} onChange={(e) => { setAmountText(e.target.value); clear() }} className="min-w-0 flex-1 bg-transparent text-[2.2rem] outline-none" />
					<span className="bg-foreground/10 rounded-full px-3 py-1.5 text-[1.6rem] font-bold">{unit}</span>
				</span>
			</label>
			<div className="mt-2 flex items-center justify-end gap-2 text-[1.4rem]">
				{avail !== null ? <><span className="text-foreground/70">Available {amount4(avail)} {side === "buy" ? "SILT" : unit}</span><button type="button" onClick={maxAmount} className="bg-foreground/10 hover:bg-foreground/20 text-link rounded-full px-3 py-0.5 font-bold">Max</button></> : null}
			</div>
			<div className="mt-3" data-limit-price>
				<label htmlFor="swap-limit-input" className="text-foreground/80 text-[1.5rem] font-bold">Your price per {unit}</label>
				<span className={cn(field, "border-foreground/40 focus-within:border-primary")}>
					<input ref={priceInput} id="swap-limit-input" inputMode="decimal" autoComplete="off" placeholder="0.00" value={priceTextState} onChange={(e) => { setPriceText(e.target.value); clear() }} className="min-w-0 flex-1 bg-transparent text-[2.2rem] outline-none" />
					<span className="text-foreground/70 shrink-0 text-[1.6rem]">SILT</span>
				</span>
				<p className="text-foreground/70 mt-1 text-[1.4rem]">{PRICE_HELP[side](unit)}</p>
				{chips.length ? (
					<div className="mt-2 flex flex-wrap gap-2" data-limit-price-chips>
						{chips.map((c) => (
							<button key={c.kind} type="button" onClick={() => { setPriceText(c.text); clear(); priceInput.current?.focus() }} className="border-foreground/30 hover:border-foreground/60 rounded-full border px-4 py-1.5 text-[1.4rem]">{CHIP_LABEL[c.kind]} <b className="tabular-nums">{c.text}</b></button>
						))}
					</div>
				) : null}
				{emptyMarket(book, market.last) ? <p className="text-foreground/70 mt-2 text-[1.4rem]">{EMPTY_MARKET_TEXT}</p> : null}
			</div>
			{qty && limit && total ? (
				<dl className="mt-3 text-[1.5rem]">
					{side === "buy"
						? <>{row("You pay", `${amount4(total)} SILT`)}{row("If it all fills, you get", `${amount4(qty)} ${unit}`)}</>
						: <>{row("You sell", `${amount4(qty)} ${unit}`)}{row("If it all fills, you get at least", `${amount4(total)} SILT`)}</>}
					{row(<Tip label="Refundable deposit" text="Every order holds 0.01 SILT until it closes. It comes back when the order fills or is cancelled." />, "0.01 SILT")}
					{row(<WithTip text={FEE_TITLE}><span>Network fee</span></WithTip>, feeText(feeMax))}
				</dl>
			) : null}
			{warning ? <p className="border-warn/40 bg-warn/10 text-warn mt-3 rounded-lg border px-3 py-2 text-[1.4rem]">{warning}</p> : null}
			{cancels.length ? <p className="text-warn mt-3 text-[1.4rem]">This order cancels {cancels.length === 1 ? "one of your open orders" : `${cancels.length} of your open orders`} at this price and refunds it. Silt never trades you against yourself.</p> : null}
			{!connected
				? <ActionButton className="mt-4 w-full !py-3.5 !text-[1.7rem]" onClick={() => wallet?.connect()}>Connect Silt Wallet</ActionButton>
				: <ActionButton className="mt-4 w-full !py-3.5 !text-[1.7rem]" disabled={!!why || busy} onClick={() => void place()}>{why ? `${sideWord} ${unit}` : `Place ${side} order`}</ActionButton>}
			{noOrderText ? <p data-order-off-reason className={cn("mt-2 text-center text-[1.4rem]", why === "tooMuch" ? "text-down" : "text-foreground/70")}>{noOrderText}</p> : null}
			<TxResult state={state} />
			<p className="text-foreground/60 mt-3 text-[1.4rem]">Your order waits on the book at your price and fills when someone matches it. You can cancel it any time under My orders in Advanced.</p>
		</div>
	)
}
