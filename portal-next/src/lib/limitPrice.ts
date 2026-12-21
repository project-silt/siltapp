// "At my price" on the Swap page, the same rules and words as Silt Wallet 4.4.3 (Swap/limit-price.ts): the prices a tap puts in the price box,
// the words for a market with nothing in it, and why the order can't be placed yet, so the button is never grey without a reason.
import { priceValue } from "@silt/lib/units.mjs"

export type PriceLike = { n: number | bigint; d: number | bigint }
export type PriceChip = { kind: "bid" | "ask" | "last"; price: PriceLike; text: string }

/** A price as text for the price box: exact to 9 decimals (the chain's price unit), at least 2 decimals, no extra zeros. */
export const priceText = (p: PriceLike): string => {
	const t = priceValue(p).toFixed(9).replace(/0+$/, "")
	const [i = "0", f = ""] = t.split(".")
	return i + "." + f.padEnd(2, "0")
}

/** Highest buy offer, lowest sell offer and last trade: only those that exist. */
export function priceChips(book: { bids: { price: PriceLike }[]; asks: { price: PriceLike }[] } | null | undefined, last: PriceLike | null | undefined): PriceChip[] {
	const chips: PriceChip[] = []
	const add = (kind: PriceChip["kind"], price: PriceLike | null | undefined) => { if (price && Number(price.n) > 0 && Number(price.d) > 0) chips.push({ kind, price, text: priceText(price) }) }
	add("bid", book?.bids[0]?.price)
	add("ask", book?.asks[0]?.price)
	add("last", last)
	return chips
}
export const CHIP_LABEL = { bid: "Highest buy offer", ask: "Lowest sell offer", last: "Last trade" } as const

/** Nobody has traded and nobody is waiting: any price is a first price. */
export const emptyMarket = (book: { bids: unknown[]; asks: unknown[] } | null | undefined, last: PriceLike | null | undefined) => !!book && !last && !book.bids.length && !book.asks.length

export type NoOrder = "account" | "amount" | "price" | "badPrice" | "tooMuch" | "unreadable" | "reading"

/** Why the order can't be placed yet, first reason first; undefined when it can. */
export function whyNoOrder(o: {
	connected: boolean
	/** the market or the account's open orders couldn't be read */
	unreadable: boolean
	/** still reading the book or the account's open orders */
	reading: boolean
	amount: bigint | null
	/** "" nothing typed; null: not a price */
	priceTyped: boolean
	price: unknown | null
	tooMuch: boolean
}): NoOrder | undefined {
	if (!o.connected) return "account"
	if (o.unreadable) return "unreadable"
	if (!o.amount) return "amount"
	if (!o.priceTyped) return "price"
	if (!o.price) return "badPrice"
	if (o.tooMuch) return "tooMuch"
	if (o.reading) return "reading"
	return undefined
}

/** The words under the button (the wallet's, so both apps say the same). */
export const NO_ORDER_TEXT: Record<NoOrder, string> = {
	account: "Connect Silt Wallet to place an order",
	amount: "Enter an amount",
	price: "Enter your price",
	badPrice: "Enter a price above 0, such as 0.25",
	tooMuch: "You don’t have that much",
	unreadable: "The market can’t be read right now",
	reading: "Reading the market…",
}
export const PRICE_HELP = {
	buy: (unit: string) => `The most you pay for 1 ${unit}.`,
	sell: (unit: string) => `The least you take for 1 ${unit}.`,
}
export const EMPTY_MARKET_TEXT = "No trades yet. Set any price; your order waits in the book until someone matches it."
