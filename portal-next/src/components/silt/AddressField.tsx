import { useEffect, useRef, useState } from "react"
import { ActionButton, Check, inputCls } from "@/components/silt/ui"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { readAddress, TEXT } from "@silt/lib/address.mjs"

export type AddrState = { ok: false; empty?: boolean; message?: string } | { ok: true; account: string; known: boolean | null }

/** Reads a typed or pasted address with the rules in ADDRESS-WORDING: refuses other networks, flags typos, notes if Silt has seen it. */
export const useAddress = (text: string): AddrState => {
	const { source } = useSilt()
	const [known, setKnown] = useState<{ account: string; known: boolean } | null>(null)
	const r = text.trim() ? readAddress(text) : null
	const account = r && r.ok ? r.account : null
	const silt = !!(r && r.ok && r.silt)
	const mock = source?.kind === "mock"
	const mockAccount = mock && !!text.trim() && /^5\w+$/.test(text.trim()) && !(r && r.ok) ? text.trim() : null
	const target = account ?? mockAccount
	useEffect(() => {
		if (!target || silt || mockAccount) return
		let dead = false
		Promise.resolve(source?.addressInfo?.([target])).then(
			(m: any) => !dead && setKnown({ account: target, known: !!m?.get(target)?.known }),
			() => !dead && setKnown({ account: target, known: false }), // a failed lookup counts as unknown
		)
		return () => { dead = true }
	}, [target, silt, mockAccount, source])
	if (!text.trim()) return { ok: false, empty: true }
	if (mockAccount) return { ok: true, account: mockAccount, known: true }
	if (!r || !r.ok) return { ok: false, message: r && !r.ok ? r.message : TEXT.unknownTitle }
	if (silt) return { ok: true, account: r.account, known: true }
	return { ok: true, account: r.account, known: known?.account === r.account ? known.known : null }
}

export const AddressNote = ({ state }: { state: AddrState }) => {
	if (!state.ok) return state.message ? <p className="text-down mt-1 text-sm" role="status">{state.message}</p> : null
	if (state.known === null) return <p className="text-foreground/60 mt-1 text-sm" role="status">Checking…</p>
	return state.known ? <p className="text-up mt-1 text-sm" role="status">{TEXT.known}</p> : <p className="text-foreground/60 mt-1 text-sm" role="status">Not seen on Silt yet: you’ll be asked to check it.</p>
}

export const AddressInput = ({ value, onChange, label, id }: { value: string; onChange: (v: string) => void; label: string; id?: string }) => (
	<input id={id} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} aria-label={label} placeholder="silt_… (a 5… address also works)" className={cn(inputCls, "!rounded-lg w-full font-mono !text-[1.3rem]")} />
)

/** The stop screen for a 5… address the chain has never seen. Go back is the default. */
export const StopScreen = ({ open, address, onDone }: { open: boolean; address: string; onDone: (go: boolean) => void }) => {
	const ref = useRef<HTMLDialogElement>(null)
	const [tick, setTick] = useState(false)
	useEffect(() => {
		const d = ref.current
		if (!d) return
		if (open && !d.open) { setTick(false); d.showModal() }
		if (!open && d.open) d.close()
	}, [open])
	return (
		<dialog ref={ref} aria-labelledby="addr-stop-title" onCancel={(e) => { e.preventDefault(); onDone(false) }} className="bg-card text-foreground border-foreground/20 max-w-md rounded-xl border p-5 backdrop:bg-black/60">
			<h2 id="addr-stop-title" className="mb-2 text-lg font-bold">{TEXT.unknownTitle}</h2>
			<p className="bg-background mb-3 break-all rounded-lg px-3 py-2 font-mono text-[1.3rem] leading-relaxed" aria-label="The address you entered">{(address.match(/.{1,6}/g) ?? []).join(" ")}</p>
			<p className="mb-3 text-[1.4rem]">If it came from Bittensor, Polkadot or an exchange, SILT sent to it is lost for good and can’t be recovered. Addresses from Silt Wallet start with silt_.</p>
			<div className="mb-4 flex items-start gap-3 text-[1.4rem]"><Check checked={tick} onChange={setTick} label={TEXT.unknownTick} /><span>{TEXT.unknownTick}</span></div>
			<div className="flex justify-end gap-2">
				<button type="button" autoFocus onClick={() => onDone(false)} className="border-foreground/40 rounded-full border px-5 py-2 text-[1.4rem] font-bold">Go back</button>
				<ActionButton disabled={!tick} onClick={() => tick && onDone(true)}>Continue</ActionButton>
			</div>
		</dialog>
	)
}
