import { Link, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { AddressInput, AddressNote, useAddress } from "@/components/silt/AddressField"
import { ActionButton, ErrorBox, PageHead, Panel, Skeleton, Tip } from "@/components/silt/ui"
import { amount } from "@/lib/format"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { shortSilt, siltNow, useSiltForm } from "@/silt/siltForm"
import { costFacts } from "@silt/pages/cost.mjs"
import { blockDate } from "@silt/ui.mjs"

const span = (ms: number) => { const m = Math.round(ms / 60000); return m < 1 ? "under a minute" : m < 90 ? m + " min" : m < 48 * 60 ? (m / 60).toFixed(1).replace(/\.0$/, "") + " h" : Math.round(m / 1440) + " days" }

const dateOf = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })

/** The cost schedule as it stands now, recomputed from the chain's figures as blocks pass. */
const useCost = (schedule: any) => {
	const [, tick] = useState(0)
	const started = useRef(Date.now())
	useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 3000); return () => clearInterval(t) }, [])
	if (!schedule) return null
	const block = schedule.block + Math.floor((Date.now() - started.current) / schedule.blockMs)
	return { f: costFacts(schedule, block), block }
}

const Row = ({ k, v }: { k: React.ReactNode; v: React.ReactNode }) => (
	<div className="border-foreground/5 flex flex-col gap-0.5 border-b py-2 last:border-0 sm:flex-row sm:justify-between sm:gap-4">
		<dt className="text-foreground/60 shrink-0">{k}</dt>
		<dd className="sm:text-right">{v}</dd>
	</div>
)

const Details = ({ schedule, c }: { schedule: any; c: NonNullable<ReturnType<typeof useCost>> }) => {
	const { f } = c
	return (
		<dl className="text-[1.5rem]">
			<Row k="Next drop" v={f.atFloor ? "none: it’s at the minimum" : `falls every block: −${amount(f.perBlock, { dp: 6 })} SILT (about ${amount(f.perHour, { dp: 3 })} an hour)`} />
			<Row k={<Tip label="Lowest price" text="The price never falls below this minimum." />} v={`${amount(schedule.floor, { dp: 4 })} SILT, ${f.atFloor ? "reached now" : `reached in ${span(f.toFloorMs)} (${dateOf(Date.now() + f.toFloorMs)})`}`} />
			{schedule.spacing ? <Row k="Limit" v={`one new subnet a day for the whole network (${schedule.spacing.toLocaleString("en-US")} blocks)`} /> : null}
			<Row k="If someone registers now" v={`the next price is ${amount(f.nextAfterRegistration, { dp: 3 })} SILT`} />
		</dl>
	)
}

export const RegisterPage = () => {
	const { source, account, wallet, walletState: w } = useSilt()
	const nav = useNavigate()
	const { send, state } = useSendTx()
	const [reg, setReg] = useState<any | null | undefined>(undefined)
	const [owner, setOwner] = useState("")
	const [touched, setTouched] = useState(false)
	const [busy, setBusy] = useState(false)
	const connected = w.status === "connected"
	useEffect(() => {
		if (!source?.registration) return
		let dead = false
		source.registration().then((r: any) => !dead && setReg(r), () => !dead && setReg(null))
		return () => { dead = true }
	}, [source])
	// The owner defaults to the connected account until the person types their own.
	const mySilt = useSiltForm(w.address)
	useEffect(() => { if (!touched && w.address) setOwner(mySilt ?? w.address) }, [w.address, mySilt, touched])
	const addr = useAddress(owner)
	// A 5… address works as a hotkey only if a post-quantum key is known for it: one of the wallet's own accounts, or one the chain has a key
	// record or a transaction for. An unknown 5… could be a Bittensor, Polkadot or exchange address: it could never sign, so it is refused.
	const mine = addr.ok ? w.accounts.find((a) => a.address === addr.account) : undefined
	const typedSilt = /^silt_/.test(owner.trim())
	const noKey = addr.ok && !typedSilt && !mine && addr.known === false

	const cost = useCost(reg?.schedule)
	const burn: bigint | null = cost ? cost.f.now : reg ? reg.burn : null
	const burnText = burn === null ? "…" : amount(burn, { dp: 4, min: 4 })
	const wait = cost && cost.f.waitBlocks > 0 ? cost : null
	let label = "Burn and register", reason: string | null = null, disabled = true, action: (() => void) | null = null
	if (wait) { label = `Available in ${span(wait.f.waitMs)}`; reason = `A new subnet can be registered from block ${wait.f.allowedAt.toLocaleString("en-US")}.` }
	else if (!connected) { label = "Connect Silt Wallet"; disabled = false; action = () => wallet?.connect() }
	else if (!reg) reason = "Reading the burn…"
	else if (!addr.ok) reason = addr.message ? "Check the hotkey address" : "Enter the hotkey address"
	else if (!typedSilt && !mine && addr.known === null) reason = "Checking the address…"
	else if (noKey) reason = "This 5… address has no known post-quantum key"
	else if (account && account.free < (burn ?? reg.burn) + 5_000_000n) reason = "Not enough SILT for the burn and fee"
	else if (busy) reason = null
	else { label = `Burn ${burnText} SILT and register`; disabled = false; action = submit }

	async function submit() {
		if (!addr.ok) return
		if (noKey) return // belt and braces: the button is already off
		setBusy(true)
		const res: any = await send({ pallet: "SubtensorModule", method: "register_network", args: { hotkey: addr.account } }, { what: `Register a subnet · burn ${burnText} SILT` })
		setBusy(false)
		const added = res?.events?.find((e: any) => e.name === "NetworkAdded")
		source.registration().then(setReg, () => {})
		const n = added?.data?.netuid ?? added?.data?.[0]
		if (n !== undefined) nav({ to: "/subnets/$netuid", params: { netuid: String(n) } })
	}

		const paste = async () => { try { setTouched(true); setOwner((await navigator.clipboard.readText()).trim()) } catch { /* clipboard blocked: the person can still type */ } }
	return (
		<section className="py-4">
			<p className="mb-2"><Link to="/subnets" className="text-foreground/70 text-sm underline">← All subnets</Link></p>
			<PageHead title="Register a subnet" sub="Registration burns SILT. Nothing is locked and nothing is refunded. The subnet is permanent." />
			<div className="grid max-w-[58rem] gap-4">
				<Panel>
					{reg === undefined ? <Skeleton rows={4} /> : reg === null ? <ErrorBox>Couldn’t read the registration cost from the chain. Reload to try again.</ErrorBox> : (
						<>
							<div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
								<div>
									<p className="text-foreground/60 text-[1.4rem]">Burn now</p>
									<p className="text-[3rem] font-bold leading-tight">{burnText} <span className="text-foreground/60 text-[1.6rem] font-normal">SILT</span></p>
								</div>
								<div className="text-[1.5rem]">
									{wait ? <p><b className="text-warn">Opens in {span(wait.f.waitMs)}</b> <span className="text-foreground/60">· block {wait.f.allowedAt.toLocaleString("en-US")}, {blockDate(wait.f.allowedAt, { best: wait.block }, reg.schedule.blockMs)}</span></p> : <p><b className="text-up">Open now</b> <span className="text-foreground/60">· registers as SN{reg.nextNetuid}</span></p>}
									<p className="text-foreground/60">Your free SILT: {account ? amount(account.free, { dp: 4, min: 4 }) : "—"}</p>
								</div>
							</div>
							{cost ? <div className="mt-4"><p className="text-foreground/60 mb-1 text-[1.3rem] font-bold uppercase tracking-wide">Details</p><Details schedule={reg.schedule} c={cost} /></div> : <p className="text-foreground/60 mt-3 text-sm">The registration schedule isn’t available right now.</p>}
						</>
					)}
				</Panel>
				<Panel>
					<div className="mb-1 flex flex-wrap items-center justify-between gap-2">
						<label htmlFor="owner" className="text-[1.5rem] font-bold">Subnet’s hotkey (Silt address)</label>
						<span className="flex flex-wrap gap-2">
							{connected && w.accounts.length > 0 ? (
								<select aria-label="Use one of my wallet’s accounts" value="" onChange={(e) => { const a = e.target.value; if (!a) return; setTouched(true); setOwner(siltNow(a) ?? a) }} className="border-control bg-card rounded-full border px-3 py-1 text-[1.3rem] font-bold">
									<option value="">Use one of my accounts…</option>
									{w.accounts.map((a) => <option key={a.address} value={a.address}>{(a.name ? a.name + " · " : "") + shortSilt(siltNow(a.address) ?? a.address)}</option>)}
								</select>
							) : null}
							<button type="button" onClick={paste} className="border-control rounded-full border px-3 py-1 text-[1.3rem] font-bold">Paste</button>
						</span>
					</div>
					<p className="text-foreground/60 mb-2 text-[1.4rem]">Your account (the coldkey) owns the subnet and pays the burn; the hotkey is just the key the subnet is registered under, so leave it as your own account unless you know you need another.</p>
					<AddressInput id="owner" value={owner} onChange={(v) => { setTouched(true); setOwner(v) }} label="Subnet’s hotkey (Silt address)" />
					{noKey ? <p className="text-down mt-1 text-sm" role="alert">This 5… address has never been used on Silt, so no post-quantum key is known for it. If it came from Bittensor, Polkadot or an exchange it could never sign. Use a silt_ address, or one of your own accounts.</p> : mine ? <p className="text-up mt-1 text-sm" role="status">✓ One of your wallet’s accounts</p> : <AddressNote state={addr} />}

					<p className="text-foreground/60 mt-3 text-[1.4rem]">After registering you can give the subnet a <Tip label="ticker" text="A short name of 2–10 letters (no digits), unique, that explorers show beside the subnet number. SILT and well-known coins are reserved. Set it with the Silt command-line tool (siltcli)." />. Explorers always show its <Tip label="subnet number" text="The number the chain gives the subnet when it is registered (also called its netuid)." /> too.</p>
					{!wait && reg ? <p className="border-warn/40 bg-warn/10 text-warn mt-4 rounded-lg border px-3 py-2 text-[1.5rem]">This burns {burnText} SILT and cannot be undone. The subnet is permanent.</p> : null}
					<ActionButton className="mt-4 w-full !py-3 !text-[1.6rem]" disabled={disabled} onClick={() => action?.()}>{label}</ActionButton>
					{reason ? <p className="text-foreground/70 mt-2 text-center text-[1.4rem]">{reason}</p> : null}
					<TxResult state={state} />
				</Panel>
			</div>
				</section>
	)
}
