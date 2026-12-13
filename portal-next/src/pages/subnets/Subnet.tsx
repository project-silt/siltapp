import { Link, useParams } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { IdentityEditor, IdentityLinks, isOwner } from "./Identity"
import { Change } from "@/components/silt/Spark"
import { MarketChart } from "@/components/silt/MarketChart"
import { SwapBox, TradeTabs } from "@/pages/trade/Swap"
import { AccountLink, Avatar, BlockLink, Chip, Skeleton, Termed, DataTable, Empty, ErrorBox, Kv, PageHead, Panel, Stat, Tabs, Tip, When, WithTip } from "@/components/silt/ui"
import { useRead } from "@/hooks/useSilt"
import { amount, compact, price, spanWords, priceValue, siltFor, subnetName } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { cv } from "@/palette"
import { cn } from "@/util/cn"
import { groupLevels } from "@silt/lib/book.mjs"

const SECTIONS: [string, string][] = [["book", "Order book"], ["trades", "Trades"], ["details", "Details"], ["holders", "Holders"], ["emission", "Emission"], ["neurons", "Miners & validators"], ["settings", "Settings"]]
const frac = (x: number) => (x ? (x * 100).toFixed(2) + "%" : <span className="text-foreground/50">0</span>)
const blocksToText = (n: number, blockMs: number) => {
	const m = Math.round((n * blockMs) / 60000)
	return n.toLocaleString("en-US") + " blocks" + (m >= 1 ? ` (about ${m < 120 ? m + " min" : (m / 60).toFixed(1).replace(/\.0$/, "") + " h"})` : "")
}
const shortDur = (ms: number) => {
	const m = Math.round(ms / 60000)
	return m < 1 ? "under a minute" : m < 120 ? m + " min" : (m / 60).toFixed(1).replace(/\.0$/, "") + " h"
}

export const SubnetPage = () => {
	const { netuid: raw } = useParams({ from: "/app/subnets/$netuid" })
	const netuid = Number(raw)
	const { source, markets, walletState } = useSilt()
	const [editSignal, setEditSignal] = useState(0)
	const [fresh, setFresh] = useState(0) // bumped after the owner saves the identity, to read it again
	const subnets = useRead<any[]>(source ? () => source.subnets() : null, [source, fresh])
	const [tab, setTab] = useState("book")
	const s = subnets.data?.find((x) => x.netuid === netuid)
	const m = markets.find((x: any) => x.netuid === netuid) ?? null
	const [book, setBook] = useState<any | undefined>(undefined)
	const [trades, setTrades] = useState<any[] | null | undefined>(undefined)
	useEffect(() => {
		if (!source) return
		const a = source.onBook?.(netuid, setBook)
		const b = source.onTrades?.(netuid, setTrades)
		return () => { a?.(); b?.() }
	}, [source, netuid])

	if (subnets.loading && !subnets.data) return <Panel><Skeleton rows={8} /></Panel>
	if (subnets.error) return <ErrorBox>Couldn’t read the subnets from the chain. Reload to try again.</ErrorBox>
	if (!s)
		return (
			<section className="py-4">
				<PageHead title="Subnet not found" sub={`There is no subnet SN${raw} yet.`} />
				<Link to="/subnets" className="underline">All subnets</Link>
			</section>
		)
	const unit = subnetName(s)
	return (
		<section className="py-4">
			<p className="mb-3 text-base"><Link to="/subnets" className="text-foreground/70 hover:underline">← All subnets</Link></p>
			<PageHead
				title={<span className="flex flex-wrap items-center gap-3"><Avatar glyph={s.glyph} name={s.ticker || s.name} netuid={netuid} size={4} /><span>{subnetName(s)}</span>{s.ticker ? <span className="text-foreground/50 text-xl font-normal">SN{netuid}</span> : null}{s.name && s.name !== s.ticker ? <span className="text-foreground/70 text-lg font-normal">{s.name}</span> : null}</span>}
				sub={cleanAbout(s.about) || "No description set by the owner."}
				action={<><IdentityLinks s={s} />{isOwner(walletState, s) ? <button type="button" className="border-foreground/40 hover:bg-foreground/10 min-h-[3.6rem] rounded-full border px-4 text-base font-bold" onClick={() => { setTab("details"); setEditSignal((n) => n + 1) }}>Edit identity</button> : null}</>}
			/>
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="Last price" value={m?.last ? price(m.last) + " SILT" : "—"} note={m?.last ? null : "no trades yet"} />
				<Stat label="24 h" value={<Change x={m?.change24h} />} />
				<Stat label="24 h volume" value={m?.volume24h === null || m?.volume24h === undefined ? "—" : compact(m.volume24h) + " SILT"} />
				<Stat label="Market cap" value={m?.last ? compact(siltFor(s.supply, m.last)) + " SILT" : "—"} />
			</dl>
			{/* Trading is on this page: the chart and the sections on the left, the swap box on the right (below the chart on a phone). */}
			<div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,44rem)] [&>*]:min-w-0">
				<Panel title="Subnet token price"><MarketChart netuid={netuid} last={s.last} /></Panel>
				<div className="lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
					<div className="mb-3"><TradeTabs netuid={netuid} mode="swap" /></div>
					<SwapBox netuid={netuid} embedded />
				</div>
				<div className="lg:col-start-1">
					<div className="mb-4"><Tabs label="Subnet sections" value={tab} onChange={setTab} options={SECTIONS} /></div>
					{tab === "book" && <BookPanel book={book} unit={unit} />}
					{tab === "trades" && <TradesPanel trades={trades} unit={unit} />}
					{tab === "details" && <><IdentityEditor s={s} netuid={netuid} openSignal={editSignal} onSaved={() => setTimeout(() => setFresh((n) => n + 1), 1500)} /><DetailsPanel s={s} netuid={netuid} unit={unit} /></>}
					{["neurons", "emission", "settings"].includes(tab) && <ChainTabs s={s} netuid={netuid} tab={tab} />}
					{tab === "holders" && <HoldersTab s={s} />}
				</div>
			</div>
			<p className="text-foreground/60 mt-4 text-sm">Subnets are permanent: none can be dissolved or pruned. The subnet token price is for display only; no protocol rule reads it.</p>
		</section>
	)
}

/** The owner's description only: notes that were put in for testing, like "(W6 population)", are left out. */
const cleanAbout = (about: string | null | undefined) => (about ?? "").replace(/\s*\((?:W\d+|test|testing)[^)]*\)/gi, "").trim()

function BookPanel({ book, unit }: { book: any; unit: string }) {
	const asks = book ? groupLevels(book.asks.slice(0, 8), "ask").reverse() : []
	const bids = book ? groupLevels(book.bids.slice(0, 8), "bid") : []
	return (
		<Panel title="Order book">
			{book === undefined ? <Empty>Loading…</Empty> : !book || (!book.bids.length && !book.asks.length) ? <Empty>The book is empty.</Empty> : (
				<table className="w-full text-sm tabular-nums">
					<thead><tr className="text-foreground/60"><th className="py-1 text-left text-xs font-normal"><Termed label="Price (SILT)" /></th><th className="text-right text-xs font-normal"><Tip label={unit} text={`${unit} is this subnet’s token.`} /></th><th className="text-right text-xs font-normal"><Termed label="SILT" /></th></tr></thead>
					<tbody>
						<tr><td colSpan={3} className="text-down pb-0.5 text-xs">Sell orders (asks)</td></tr>
						{asks.map((g, i) => <tr key={"a" + i}><td className="text-down py-1">{price(g.exact)}</td><td className="text-right">{amount(g.alpha, { dp: 4, min: 4 })}</td><td className="text-right">{amount(g.silt, { dp: 4, min: 4 })}</td></tr>)}
						<tr><td colSpan={3} className="text-foreground/60 border-foreground/10 border-y py-1.5 text-center text-xs">{book.bids[0] && book.asks[0] ? "spread " + ((priceValue(book.asks[0].price) / priceValue(book.bids[0].price) - 1) * 100).toFixed(2) + "%" : "one-sided book"}</td></tr>
						<tr><td colSpan={3} className="text-up pt-1 pb-0.5 text-xs">Buy orders (bids)</td></tr>
						{bids.map((g, i) => <tr key={"b" + i}><td className="text-up py-1">{price(g.exact)}</td><td className="text-right">{amount(g.alpha, { dp: 4, min: 4 })}</td><td className="text-right">{amount(g.silt, { dp: 4, min: 4 })}</td></tr>)}
					</tbody>
				</table>
			)}
		</Panel>
	)
}

function TradesPanel({ trades, unit }: { trades: any[] | null | undefined; unit: string }) {
	return (
		<Panel title="Recent trades">
			{trades === undefined ? <Empty>Loading…</Empty> : trades === null ? <Empty>Recent trades appear when the indexer is running.</Empty> : (
				<DataTable
					rows={trades.slice(0, 20)}
					rowKey={(t: any, i) => t.id ?? String(i)}
					empty="No trades yet."
					columns={[
						{ key: "p", label: "Price (SILT)", cell: (t: any) => <span className={cn(t.side === "Buy" ? "text-up" : "text-down")}>{price(t.price)}</span> },
						{ key: "side", label: "Side", cell: (t: any) => <span className={cn(t.side === "Buy" ? "text-up" : "text-down")}>{t.side}</span> },
						{ key: "a", label: unit, num: true, cell: (t: any) => amount(t.alpha, { dp: 4, min: 4 }) },
						{ key: "s", label: "SILT", num: true, cell: (t: any) => amount(t.silt, { dp: 4, min: 4 }) },
						{ key: "b", label: "Block", num: true, cell: (t: any) => <BlockLink n={t.block} /> },
					]}
				/>
			)}
		</Panel>
	)
}

function DetailsPanel({ s, netuid, unit }: { s: any; netuid: number; unit: string }) {
	return (
				<Panel title="Details">
					<Kv
						rows={[
							["Subnet ID", String(netuid)],
							["Ticker", s.ticker ?? "none set"],
							["Owner", s.owner ? <AccountLink address={s.owner} /> : "—"],
							["Registered", s.registeredAt ? <RegisteredAt n={s.registeredAt} /> : "with the chain"],
							["Subnet tokens in circulation", amount(s.supply, { dp: 0 }) + " " + unit],
							["Subnet token emission", s.emissionPerDay === null ? "—" : compact(s.emissionPerDay) + " " + unit + " a day"],
							["Ticker history", s.tickerHistory?.length ? s.tickerHistory.map((t: any) => `${t.ticker} from block ${t.from.toLocaleString("en-US")}`).join("; ") : "—"],
						]}
					/>
				</Panel>
	)
}

function ChainTabs({ s, netuid, tab }: { s: any; netuid: number; tab: string }) {
	const { source } = useSilt()
	const info = useRead<any>(source?.subnetDetail ? () => source.subnetDetail(netuid) : null, [source, netuid])
	const hist = useRead<any[] | null>(tab === "emission" && source?.emissionHistory ? () => source.emissionHistory(netuid) : null, [source, netuid, tab])
	if (info.loading) return <Panel><Empty>Reading the subnet from the chain…</Empty></Panel>
	if (info.error || !info.data) return <Panel><Empty>Couldn’t read this subnet from the chain. Reload to try again.</Empty></Panel>
	if (tab === "neurons") return <Neurons s={s} d={info.data} />
	if (tab === "emission") return <Emission s={s} d={info.data} history={hist} blockMs={source?.blockMs ?? 3000} />
	return <Settings s={s} d={info.data} blockMs={source?.blockMs ?? 3000} />
}

function Neurons({ s, d }: { s: any; d: any }) {
	const { source } = useSilt()
	const [filter, setFilter] = useState("all")
	const unit = s.ticker ?? "α"
	const blockMs = source?.blockMs ?? 3000
	const now = Date.now()
	const vcount = d.neurons.filter((n: any) => n.validator).length
	const rows = d.neurons.filter((n: any) => filter === "all" || (filter === "validators") === n.validator)
	const asVal = filter !== "miners"
	return (
		<Panel
			right={<Tabs label="Show" value={filter} onChange={setFilter} options={[["all", `All ${d.neurons.length}`], ["validators", `Validators ${vcount}`], ["miners", `Miners ${d.neurons.length - vcount}`]]} />}
		>
			<p className="text-foreground/60 mb-3 text-sm">{d.settings.uids} of {d.settings.maxUids} slots in use · figures are for the last tempo</p>
			<DataTable
				rows={rows}
				rowKey={(n: any) => String(n.uid)}
				empty={filter === "validators" ? "No validators yet." : filter === "miners" ? "No miners yet." : "Nobody is registered on this subnet yet."}
				defaultSort={{ key: "stake", dir: -1 }}
				columns={[
					{ key: "uid", label: "UID", num: true, sort: (n: any) => n.uid, cell: (n: any) => n.uid },
					{ key: "hotkey", label: "Hotkey", sort: (n: any) => n.hotkey, cell: (n: any) => <span className="inline-flex flex-wrap items-center gap-2"><AccountLink address={n.hotkey} />{n.validator ? <Chip>validator</Chip> : null}{!n.active ? <Chip title="Hasn't set weights or earned emission within the activity cutoff.">inactive</Chip> : null}</span> },
					{ key: "stake", label: `Stake (${unit})`, num: true, sort: (n: any) => Number(n.stake), cell: (n: any) => (n.stake ? amount(n.stake, { dp: 2 }) : "0") },
					...(asVal ? [
						{ key: "delegated", label: <Tip label={`Delegated (${unit})`} text="Subnet tokens other accounts have staked to this validator: its total stake less its owner's own." />, num: true, hideOnPhone: true, sort: (n: any) => (n.delegated === null ? null : Number(n.delegated)), cell: (n: any) => (n.delegated === null ? "—" : amount(n.delegated, { dp: 2 })) },
						{ key: "take", label: <Tip label="Take" text="The share of the dividends this validator keeps before paying its stakers." />, num: true, hideOnPhone: true, sort: (n: any) => n.take, cell: (n: any) => (n.take === null ? "—" : n.take.toFixed(2) + "%") },
					] : []),
					{ key: "trust", label: <Tip label="Trust" text="Validators: V-trust, how closely other validators' weights agree with theirs. Miners: consensus, the stake-weighted share of validators that back them." />, num: true, hideOnPhone: true, sort: (n: any) => (n.validator ? n.vtrust : n.consensus), cell: (n: any) => frac(n.validator ? n.vtrust : n.consensus) },
					{ key: "incentive", label: "Incentive", num: true, hideOnPhone: true, sort: (n: any) => n.incentive, cell: (n: any) => frac(n.incentive) },
					{ key: "dividends", label: "Dividends", num: true, hideOnPhone: true, sort: (n: any) => n.dividends, cell: (n: any) => frac(n.dividends) },
					{ key: "emission", label: <Tip label={`Emission (${unit})`} text="What this neuron earned in the subnet's last tempo." />, num: true, sort: (n: any) => Number(n.emission), cell: (n: any) => (n.emission ? amount(n.emission, { dp: 2 }) : "0") },
					{ key: "last", label: <Tip label="Last active" text="When it last set weights." />, num: true, hideOnPhone: true, sort: (n: any) => -n.lastUpdate, cell: (n: any) => (n.lastUpdate ? <When ms={now - (d.block - n.lastUpdate) * blockMs} /> : "—") },
				]}
			/>
		</Panel>
	)
}

const SPLIT: [string, string, string][] = [["owner", "Owner", cv("splitOwner")], ["validators", "Validators", cv("splitValidators")], ["miners", "Miners", cv("splitMiners")], ["burn", "Burned", cv("splitBurn")], ["recycle", "Recycled", cv("splitRecycle")]]
/** Shares rounded to 2 dp so they add up to exactly 100 (largest remainder). */
function roundSplit(split: Record<string, number> | null): Record<string, number> | null {
	if (!split) return null
	const keys = SPLIT.map(([k]) => k)
	const raw = keys.map((k) => split[k] ?? 0)
	const total = raw.reduce((a, b) => a + b, 0)
	// The chain's fractions can sum to a hair under or over 100: scale them to exactly 100.00.
	const scale = total > 0 && Math.abs(total - 100) < 1 ? 100 / total : 1
	const exact = raw.map((v) => v * scale * 100)
	const cents = exact.map((v) => Math.floor(v + 1e-9))
	let missing = Math.round(exact.reduce((a, b) => a + b, 0)) - cents.reduce((a, b) => a + b, 0)
	const order = exact.map((v, i) => [i, v - cents[i]!] as const).sort((a, b) => b[1] - a[1])
	for (const [i] of order) { if (missing <= 0) break; cents[i]!++; missing-- }
	return Object.fromEntries(keys.map((k, i) => [k, cents[i]! / 100]))
}
function Emission({ s, d, history, blockMs }: { s: any; d: any; history: { data: any[] | null | undefined; loading: boolean; error: string | null }; blockMs: number }) {
	const e = { ...d.emission, split: roundSplit(d.emission.split) }
	const left = e.lastEpochBlock !== null && e.tempo ? Math.max(0, e.tempo - (d.block - e.lastEpochBlock)) : null
	const hist = [...(history.data ?? [])].sort((a, b) => b.block - a.block)
	const changeText = (prev0: any, c0: any) => {
		const prev = roundSplit(prev0), c = c0.kind === "enabled" ? c0 : { ...c0, split: roundSplit(c0.split) }
		if (c.kind === "enabled") return c.enabled ? "Emission switched on" : "Emission switched off"
		const parts = SPLIT.filter(([k]) => (c.split?.[k] ?? 0) !== (prev?.[k] ?? 0)).map(([k, l]) => `${l.toLowerCase()} ${prev ? (prev[k] ?? 0).toFixed(2) + "% → " : ""}${(c.split?.[k] ?? 0).toFixed(2)}%`)
		return "Split changed: " + (parts.join(", ") || "same shares")
	}
	return (
		<>
			<dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Stat label="Emission" value={e.enabled ? <Chip tone="ok">On</Chip> : <Chip>Off</Chip>} note={e.enabled ? "The subnet mints subnet tokens every block." : "No new subnet tokens are minted for this subnet."} />
				<Stat label="Owner cut" tip="The share of the subnet's emission the owner receives. It is part of the split below." value={e.split ? e.split.owner.toFixed(2) + "%" : e.ownerCut === null ? "—" : (Math.round(e.ownerCut * 100) / 100).toFixed(2) + "%"} />
				<Stat label="Subnet tokens a day" value={s.emissionPerDay === null || s.emissionPerDay === undefined ? "not indexed yet" : compact(s.emissionPerDay)} muted={s.emissionPerDay === null || s.emissionPerDay === undefined} note={s.emissionPerDay === null || s.emissionPerDay === undefined ? "The runtime hasn’t reported a daily amount." : null} />
				<Stat label="Next payout" value={left === null ? "—" : shortDur(left * blockMs)} note={left === null ? null : `${left.toLocaleString("en-US")} blocks · every ${shortDur((e.tempo ?? 0) * blockMs)}`} />
			</dl>
			<div className="grid gap-4 lg:grid-cols-2">
				<Panel title="Split">
					{e.split ? (
						<>
							<div role="img" aria-label={SPLIT.filter(([k]) => e.split[k]).map(([k, l]) => `${l} ${e.split[k]}%`).join(", ")} className="flex h-4 overflow-hidden rounded-full">
								{SPLIT.filter(([k]) => e.split[k] > 0).map(([k, l, c]) => <WithTip key={k} focusable text={`${l} ${e.split[k].toFixed(2)}%`}><span tabIndex={0} className="block h-full" style={{ width: e.split[k] + "%", background: c }} /></WithTip>)}
							</div>
							<ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
								{SPLIT.filter(([k]) => e.split[k] > 0).map(([k, l, c]) => <li key={k} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l} {e.split[k].toFixed(2)}%</li>)}
							</ul>
						</>
					) : <p className="text-foreground/60">The owner hasn’t set a split, so the runtime default applies.</p>}
					<p className="text-foreground/60 mt-4 text-sm">Waiting to be paid at the next payout: {amount(e.pendingValidator, { dp: 2 })} to validators and their stakers, {amount(e.pendingOwner, { dp: 2 })} to the owner.</p>
				</Panel>
				<Panel title="History of changes">
					{history.loading ? <Empty>Loading…</Empty> : history.data === null ? <Empty>The change history appears when the indexer is running.</Empty> : !hist.length ? <Empty>The split and emission switch haven’t changed since the indexer began.</Empty> : (
						<DataTable rows={hist} rowKey={(c: any, i) => c.block + ":" + i} empty="" columns={[
							{ key: "t", label: "When", cell: (c: any) => <When ms={c.time} /> },
							{ key: "b", label: "Block", num: true, cell: (c: any) => <BlockLink n={c.block} /> },
							{ key: "w", label: "Change", cell: (c: any) => changeText(hist[hist.indexOf(c) + 1]?.split ?? null, c) },
						]} />
					)}
				</Panel>
			</div>
		</>
	)
}

function Settings({ s, d, blockMs }: { s: any; d: any; blockMs: number }) {
	const x = d.settings
	const dash = (v: any) => (v === null || v === undefined ? "—" : String(v))
	const Row = ({ label, help, children }: { label: string; help: string; children: React.ReactNode }) => (
		<div className="border-foreground/5 flex items-baseline justify-between gap-4 border-b py-2 last:border-0">
			<dt className="text-foreground/60 text-sm"><Tip label={label} text={help} icon /></dt>
			<dd className="text-right text-sm">{children}</dd>
		</div>
	)
	return (
		<div className="grid items-start gap-4 lg:grid-cols-2">
			<Panel title="Network"><dl>
				<Row label="Tempo" help="How often the subnet pays out and re-scores its neurons.">{x.tempo ? blocksToText(x.tempo, blockMs) : "—"}</Row>
				<Row label="Max UIDs" help="The most neurons (miners and validators) this subnet can hold.">{dash(x.maxUids)}</Row>
				<Row label="UIDs in use" help="Neurons registered now.">{dash(x.uids)}</Row>
				<Row label="Immunity period" help="How long a new neuron is protected from being replaced.">{x.immunity ? blocksToText(x.immunity, blockMs) : "—"}</Row>
				<Row label="Immune slots kept" help="The fewest slots that can be non-immune, so newcomers can always be replaced.">{dash(x.minNonImmune)}</Row>
			</dl></Panel>
			<Panel title="Weights"><dl>
				<Row label="Commit-reveal" help="Validators commit hidden weights first and reveal them later, so they can't copy each other.">{x.commitReveal === null || x.commitReveal === undefined ? "—" : <Chip tone={x.commitReveal ? "ok" : "neutral"}>{x.commitReveal ? "Enabled" : "Disabled"}</Chip>}</Row>
				<Row label="Weights rate limit" help="The fewest blocks between a neuron's weight updates.">{x.weightsRateLimit === null ? "—" : blocksToText(x.weightsRateLimit, blockMs)}</Row>
				<Row label="Activity cutoff" help="A neuron that hasn't set weights within this many blocks counts as inactive.">{x.activityCutoff ? blocksToText(x.activityCutoff, blockMs) : "—"}</Row>
				<Row label="Kappa" help="The consensus threshold: the share of stake that must back a miner for full credit.">{x.kappa === null ? "—" : x.kappa.toFixed(3)}</Row>
				<Row label="Min / max weights" help="The fewest weights a validator must set, and the largest share one weight can take.">{x.minWeights === null ? "—" : `${x.minWeights} / ${x.maxWeights === null ? "—" : (x.maxWeights * 100).toFixed(0) + "%"}`}</Row>
			</dl></Panel>
			<Panel title="Registration"><dl>
				<Row label="Burn now" help="What it costs to register a miner or validator here.">{x.burn === null ? "—" : amount(x.burn, { dp: 4 }) + " SILT"}</Row>
				<Row label="Burn range" help="The cost never goes below the minimum or above the maximum.">{x.minBurn === null ? "—" : `${amount(x.minBurn, { dp: 4 })} – ${amount(x.maxBurn, { dp: 2 })} SILT`}</Row>
				<Row label="Burn half-life" help="The cost halves this often when nobody registers.">{x.burnHalfLife === null ? "—" : blocksToText(x.burnHalfLife, blockMs)}</Row>
			</dl></Panel>
			<Panel title="Owner"><dl>
				<Row label="Owner" help="Registered the subnet and receives the owner cut.">{s.owner ? <AccountLink address={s.owner} /> : "—"}</Row>
				<Row label="Registered" help="The block at which the subnet was registered.">{s.registeredAt ? <RegisteredAt n={s.registeredAt} /> : "with the chain"}</Row>
			</dl></Panel>
		</div>
	)
}

function HoldersTab({ s }: { s: any }) {
	const { source } = useSilt()
	const holders = useRead<Map<number, any[]>>(source?.alphaHolders ? () => source.alphaHolders() : null, [source])
	const unit = s.ticker ?? "α"
	const rows = (holders.data?.get(s.netuid) ?? []).slice(0, 200).map((r, i) => ({ ...r, rank: i + 1 }))
	const supply = s.supply ? Number(s.supply) : 0
	return (
		<Panel>
			{holders.loading ? <Empty>Loading holders…</Empty> : holders.error ? <Empty>Holders couldn’t be read right now.</Empty> : (
				<DataTable
					rows={rows}
					rowKey={(r: any) => r.address}
					empty={`Nobody holds ${unit} yet.`}
					columns={[
						{ key: "rank", label: "#", num: true, sort: (r: any) => r.rank, cell: (r: any) => r.rank },
						{ key: "a", label: "Holder", cell: (r: any) => <span className="inline-flex items-center gap-2"><AccountLink address={r.address} />{r.address === s.owner ? <Chip title="Registered this subnet">owner</Chip> : null}</span> },
						{ key: "st", label: <Tip label={`Staked (${unit})`} text="Subnet tokens staked to validators: it earns dividends." />, num: true, sort: (r: any) => Number(r.staked), cell: (r: any) => (r.staked ? amount(r.staked, { dp: 2 }) : "0") },
						{ key: "fr", label: <Tip label={`Free (${unit})`} text="Subnet tokens held but not staked: it earns nothing." />, num: true, hideOnPhone: true, sort: (r: any) => Number(r.free), cell: (r: any) => (r.free ? amount(r.free, { dp: 2 }) : "0") },
						{ key: "to", label: `Total (${unit})`, num: true, sort: (r: any) => Number(r.total), cell: (r: any) => amount(r.total, { dp: 2 }) },
						{ key: "sh", label: <Tip label="Share" text="Of all subnet tokens in circulation on this subnet." />, num: true, sort: (r: any) => Number(r.total), cell: (r: any) => (supply ? ((Number(r.total) / supply) * 100).toFixed(2) + "%" : "—") },
					]}
				/>
			)}
		</Panel>
	)
}

/** "about 2 d 3 h ago · block #69": the time first (about 3 s a block), the block for anyone who wants it. */
const RegisteredAt = ({ n }: { n: number }) => {
	const { head } = useSilt()
	const ago = head?.best && head.best >= n ? `about ${spanWords((head.best - n) * 3000)} ago · ` : ""
	return <span>{ago}<BlockLink n={n} /></span>
}
