import { useEffect, useRef, useState } from "react"
import { ActionButton, CopyButton, inputCls } from "@/components/silt/ui"
import { AddressInput, AddressNote, StopScreen, useAddress } from "@/components/silt/AddressField"
import { amount4 } from "@/lib/format"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { formatAmount, parseAmount } from "@silt/lib/units.mjs"

export type StakedPosition = { hotkey: string; amount: bigint }

/**
 * Send staked subnet tokens to another account: a hand-off. Silt Wallet sends nothing to another account for a page, so this page gets the
 * details right (which stake, to whom, how much; the unseen-address stop; a subnet that has turned sending off) and then shows the steps
 * in Silt Wallet 4.4.3 or later, with the address and amount to copy. The words are the wallet's (SendFrom.tsx, describe.ts, recipients.ts).
 */
export const SendStaked = ({ netuid, unit, stakes, vName, onClose }: { netuid: number; unit: string; stakes: StakedPosition[]; vName: (hotkey: string) => string; onClose: () => void }) => {
	const { source } = useSilt()
	const ref = useRef<HTMLDialogElement>(null)
	const [on, setOn] = useState<boolean | null | undefined>(undefined) // undefined: reading; null: could not read; false: the subnet's owner turned it off
	const [from, setFrom] = useState(0)
	const [to, setTo] = useState("")
	const [amountText, setAmountText] = useState("")
	const [stop, setStop] = useState(false)
	const [steps, setSteps] = useState(false)
	const addr = useAddress(to)
	const pos = stakes[from] ?? stakes[0]
	useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
	useEffect(() => {
		let dead = false
		Promise.resolve(source?.stakeTransfersOn?.(netuid)).then((v: any) => !dead && setOn(v === undefined ? null : v), () => !dead && setOn(null))
		return () => { dead = true }
	}, [source, netuid])
	if (!pos) return null
	const qty = parseAmount(amountText)
	const tooMuch = !!qty && qty > pos.amount
	const problem = !addr.ok ? (addr.empty ? "Enter the receiver’s Silt address" : addr.message ?? "Check the address")
		: !qty ? "Enter an amount" : tooMuch ? "You don’t have that much staked behind this validator" : addr.known === null ? "Checking the address…" : null
	const next = () => { if (problem || !addr.ok) return; if (addr.known === false) setStop(true); else setSteps(true) }
	const amountStr = qty ? formatAmount(qty, { dp: 9, group: false }) : ""
	const li = "mb-2 ml-5 list-decimal pl-1"
	return (
		<dialog ref={ref} aria-labelledby="send-staked-title" onClose={(e) => { if (e.target === e.currentTarget) onClose() }} onCancel={(e) => { e.preventDefault(); if (e.target === e.currentTarget) onClose() }} className="bg-card text-foreground border-foreground/20 w-[min(92vw,34rem)] rounded-xl border p-5 backdrop:bg-black/60" data-send-staked>
			<h2 id="send-staked-title" className="mb-3 text-lg font-bold">Send staked {unit}</h2>
			{on === false ? (
				<p data-transfers-off className="mb-4 text-[1.5rem]">This subnet’s owner has turned off sending staked {unit}.</p>
			) : steps && addr.ok && qty ? (
				<div className="text-[1.5rem]" data-send-steps>
					<p className="mb-3">Silt Wallet sends staked {unit} to another account from its own screen, so you finish there. You need Silt Wallet 4.4.3 or later.</p>
					<ol className="mb-3">
						<li className={li}>Open Silt Wallet and go to Portfolio, then {unit}, then Send.</li>
						<li className={li}>To: <span className="font-mono break-all">{(addr.account.match(/.{1,6}/g) ?? []).join(" ")}</span> <CopyButton text={addr.account} label="Copy address" /></li>
						<li className={li}>On the next screen, under “Send from”, choose <b>Staked behind {vName(pos.hotkey)} · {amount4(pos.amount)}</b>. They stay staked with this validator. The receiver owns them and can unstake them.</li>
						<li className={li}>Amount: <b>{amountStr} {unit}</b> <CopyButton text={amountStr} label="Copy amount" /></li>
						<li className={li}>Review it in the wallet and approve.</li>
					</ol>
					<p className="text-foreground/70 mb-3 text-[1.4rem]">Only stake above a lock can be sent. If part of this stake is locked, the wallet says how much. Nothing is sent from this page.</p>
				</div>
			) : (
				<div className="text-[1.5rem]">
					<label className="mb-3 block"><span className="text-foreground/60 text-[1.4rem]">Send from</span>
						<select value={from} onChange={(e) => setFrom(Number(e.target.value))} className={cn(inputCls, "!rounded-lg mt-1 w-full")} aria-label="Send from">
							{stakes.map((s, i) => <option key={s.hotkey} value={i}>Staked behind {vName(s.hotkey)} · {amount4(s.amount)} {unit}</option>)}
						</select>
					</label>
					<p className="text-foreground/70 -mt-1 mb-3 text-[1.4rem]">They stay staked with this validator. The receiver owns them and can unstake them.</p>
					<label className="mb-3 block"><span className="text-foreground/60 text-[1.4rem]">To</span>
						<div className="mt-1"><AddressInput value={to} onChange={setTo} label="To" /></div>
						<AddressNote state={addr} />
					</label>
					<label className="mb-3 block"><span className="text-foreground/60 text-[1.4rem]">Amount</span>
						<span className="mt-1 flex items-center gap-2">
							<input inputMode="decimal" autoComplete="off" placeholder="0" aria-label="Amount" value={amountText} onChange={(e) => setAmountText(e.target.value)} className={cn(inputCls, "!rounded-lg min-w-0 flex-1", tooMuch && "border-down")} />
							<span className="bg-foreground/10 rounded-full px-3 py-1.5 font-bold">{unit}</span>
							<button type="button" onClick={() => setAmountText(formatAmount(pos.amount, { dp: 9, group: false }))} className="bg-foreground/10 hover:bg-foreground/20 text-link rounded-full px-3 py-1 font-bold">Max</button>
						</span>
					</label>
					{on === null ? <p className="text-foreground/70 mb-3 text-[1.4rem]">Whether this subnet allows sending staked {unit} couldn’t be read just now. The wallet checks it again.</p> : null}
					{problem ? <p data-send-off-reason className="text-foreground/70 mb-3 text-[1.4rem]">{problem}</p> : null}
				</div>
			)}
			<div className="flex justify-end gap-2">
				<button type="button" onClick={steps ? () => setSteps(false) : onClose} className="border-control rounded-full border px-5 py-2 text-[1.5rem] font-bold">{steps ? "Back" : "Close"}</button>
				{steps ? <ActionButton onClick={onClose}>Done</ActionButton> : on === false ? null : <ActionButton disabled={!!problem || on === undefined} onClick={next}>Show the steps in Silt Wallet</ActionButton>}
			</div>
			{addr.ok ? <StopScreen open={stop} address={addr.account} onDone={(go) => { setStop(false); if (go) setSteps(true) }} /> : null}
		</dialog>
	)
}
