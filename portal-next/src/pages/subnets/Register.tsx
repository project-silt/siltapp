import { Link, useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { AddressInput, AddressNote, StopScreen, useAddress } from "@/components/silt/AddressField"
import { ActionButton, ErrorBox, PageHead, Panel, Skeleton, Tip } from "@/components/silt/ui"
import { amount } from "@/lib/format"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { costFacts } from "@silt/pages/cost.mjs"
import { blockDate } from "@silt/ui.mjs"

const span = (ms: number) => { const m = Math.round(ms / 60000); return m < 1 ? "under a minute" : m < 90 ? m + " min" : m < 48 * 60 ? (m / 60).toFixed(1).replace(/\.0$/, "") + " h" : Math.round(m / 1440) + " days" }

/** The registration cost and how it falls, recomputed from the chain's own figures as blocks pass. */
const CostBox = ({ schedule }: { schedule: any }) => {
	const [, tick] = useState(0)
	const started = useRef(Date.now())
	useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 3000); return () => clearInterval(t) }, [])
	if (!schedule) return <p className="text-foreground/60 text-sm">The registration schedule isn’t available right now.</p>
	const block = schedule.block + Math.floor((Date.now() - started.current) / schedule.blockMs)
	const f = costFacts(schedule, block)
	const row = (k: React.ReactNode, v: React.ReactNode) => <div className="border-foreground/5 flex justify-between gap-4 border-b py-2 last:border-0"><dt className="text-foreground/60 shrink-0">{k}</dt><dd className="text-right">{v}</dd></div>
	return (
		<dl className="text-[1.4rem]">
			{row("Burn now", <b>{amount(f.now, { dp: 4, min: 4 })} SILT</b>)}
			{row("Next drop", f.atFloor ? "none: it’s at the floor" : `falls every block: −${amount(f.perBlock, { dp: 6 })} SILT (about ${amount(f.perHour, { dp: 3 })} an hour)`)}
			{row(`Reaches the ${amount(schedule.floor, { dp: 4 })} SILT floor`, f.atFloor ? "now" : `in ${span(f.toFloorMs)} · ${new Date(Date.now() + f.toFloorMs).toISOString().slice(0, 10)}`)}
			{schedule.spacing ? row("Next subnet can be registered", f.waitBlocks ? <><b>block {f.allowedAt.toLocaleString("en-US")}</b> · {blockDate(f.allowedAt, { best: block }, schedule.blockMs)}, in {span(f.waitMs)}</> : "now") : null}
			{schedule.spacing ? row("Limit", `one new subnet a day for the whole network (${schedule.spacing.toLocaleString("en-US")} blocks)`) : null}
			{row("If someone registers now", `the next price is ${amount(f.nextAfterRegistration, { dp: 3 })} SILT`)}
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
	const [stop, setStop] = useState(false)
	const stopDone = useRef<(go: boolean) => void>(() => {})
	const connected = w.status === "connected"
	useEffect(() => {
		if (!source?.registration) return
		let dead = false
		source.registration().then((r: any) => !dead && setReg(r), () => !dead && setReg(null))
		return () => { dead = true }
	}, [source])
	// The owner defaults to the connected account until the person types their own.
	useEffect(() => { if (!touched && w.address) setOwner(w.address) }, [w.address, touched])
	const addr = useAddress(owner)

	let label = "Burn and register", reason: string | null = null, disabled = true, action: (() => void) | null = null
	if (!connected) { label = "Connect Silt Wallet"; disabled = false; action = () => wallet?.connect() }
	else if (!reg) reason = "Reading the burn…"
	else if (!addr.ok) reason = addr.message ? "Check the owner’s Silt address" : "Enter the owner’s Silt address"
	else if (addr.known === null) reason = "Checking the address…"
	else if (account && account.free < reg.burn + 5_000_000n) reason = "Not enough SILT for the burn and fee"
	else if (busy) reason = null
	else { label = `Burn ${amount(reg.burn)} SILT and register`; disabled = false; action = submit }

	const askStop = () => new Promise<boolean>((done) => { stopDone.current = (go) => { setStop(false); done(go) }; setStop(true) })
	async function submit() {
		if (!addr.ok) return
		// The owner's own address is theirs; any other address the chain has never seen goes through the stop screen first.
		if (addr.account !== w.address && !addr.known && !(await askStop())) return
		setBusy(true)
		const res: any = await send({ pallet: "SubtensorModule", method: "register_network", args: { hotkey: addr.account } }, { what: `Register a subnet · burn ${amount(reg.burn)} SILT` })
		setBusy(false)
		const added = res?.events?.find((e: any) => e.name === "NetworkAdded")
		source.registration().then(setReg, () => {})
		const n = added?.data?.netuid ?? added?.data?.[0]
		if (n !== undefined) nav({ to: "/subnets/$netuid", params: { netuid: String(n) } })
	}

	return (
		<section className="py-4">
			<p className="mb-2"><Link to="/subnets" className="text-foreground/70 text-sm underline">← All subnets</Link></p>
			<PageHead title="Register a subnet" sub="Registration burns SILT. Nothing is locked and nothing is refunded. The subnet is permanent." />
			<div className="max-w-[58rem]">
				<Panel>
					{reg === undefined ? <Skeleton rows={4} /> : reg === null ? <ErrorBox>Couldn’t read the registration cost from the chain. Reload to try again.</ErrorBox> : <CostBox schedule={reg.schedule} />}
					<dl className="text-[1.4rem]">
						<div className="border-foreground/5 flex justify-between border-b py-2"><dt className="text-foreground/60">Next subnet</dt><dd>{reg ? "SN" + reg.nextNetuid : "…"}</dd></div>
						<div className="flex justify-between py-2"><dt className="text-foreground/60">Your free SILT</dt><dd>{account ? amount(account.free, { dp: 4, min: 4 }) : "—"}</dd></div>
					</dl>
					<label className="mt-3 block text-[1.4rem]">
						<span className="text-foreground/60 text-[1.2rem]"><Tip label="Owner’s Silt address" text="Who owns the subnet. It is your own address unless you change it." /></span>
						<AddressInput value={owner} onChange={(v) => { setTouched(true); setOwner(v) }} label="Owner’s Silt address" />
					</label>
					<AddressNote state={addr} />
					<p className="text-foreground/60 mt-2 text-[1.3rem]">You can set a ticker (2–8 letters or digits, unique, SILT reserved) after registering, with siltcli. Explorers always show the netuid next to it.</p>
					<ActionButton className="mt-4 w-full !py-3 !text-[1.5rem]" disabled={disabled} onClick={() => action?.()}>{label}</ActionButton>
					{reason ? <p className="text-foreground/70 mt-2 text-center text-[1.3rem]">{reason}</p> : null}
					<TxResult state={state} />
				</Panel>
			</div>
			<StopScreen open={stop} onDone={(go) => stopDone.current(go)} />
		</section>
	)
}
