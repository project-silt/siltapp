import { useEffect, useRef, useState } from "react"
import { ActionButton, Check, inputCls } from "@/components/silt/ui"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { pastedAs, readAddress, TEXT } from "@silt/lib/address.mjs"

export type AddrState = { ok: false; empty?: boolean; message?: string } | { ok: true; account: string; known: boolean | null; pasted?: boolean }

/** Reads a typed or pasted address with the rules in ADDRESS-RULE-DEC17: a pasted silt_… is converted to its 5… address; other networks are refused, typos flagged,
 *  and whether Silt has seen the address is looked up (a failed lookup counts as not seen). */
export const useAddress = (text: string): AddrState => {
	const { source } = useSilt()
	const [known, setKnown] = useState<{ account: string; known: boolean } | null>(null)
	const r = text.trim() ? readAddress(text) : null
	const account = r && r.ok ? r.account : null
	const pasted = !!(r && r.ok && r.silt)
	const mock = source?.kind === "mock"
	const mockAccount = mock && !!text.trim() && /^5\w+$/.test(text.trim()) && !(r && r.ok) ? text.trim() : null
	const target = account ?? mockAccount
	useEffect(() => {
		if (!target || mockAccount) return
		let dead = false
		Promise.resolve(source?.addressInfo?.([target])).then(
			(m: any) => !dead && setKnown({ account: target, known: !!m?.get(target)?.known }),
			() => !dead && setKnown({ account: target, known: false }), // a failed lookup counts as unknown
		)
		return () => { dead = true }
	}, [target, mockAccount, source])
	if (!text.trim()) return { ok: false, empty: true }
	if (mockAccount) return { ok: true, account: mockAccount, known: !(globalThis as any).__SILT_MOCK_UNSEEN } // tests can mark every typed address as never seen
	if (!r || !r.ok) return { ok: false, message: r && !r.ok ? r.message : TEXT.unknownTitle }
	return { ok: true, account: r.account, known: known?.account === r.account ? known.known : null, pasted }
}

export const AddressNote = ({ state }: { state: AddrState }) => {
	if (!state.ok) return state.message ? <p className="text-down mt-1 text-sm" role="status">{state.message}</p> : null
	// A pasted silt_… shows only what it became. Nothing else is said about an address the chain has seen; the warning for an unseen one comes at Continue.
	return state.pasted ? <p className="text-foreground/70 mt-1 text-sm break-all" role="status" title={state.account}>{pastedAs(state.account)}</p> : null
}

export const AddressInput = ({ value, onChange, label, id }: { value: string; onChange: (v: string) => void; label: string; id?: string }) => (
	<input id={id} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} aria-label={label} placeholder="Silt address (starts with 5)" className={cn(inputCls, "!rounded-lg w-full font-mono !text-[1.4rem]")} />
)

/** The stop screen for a 5… address the chain has never seen. Go back is the default. */
export const StopScreen = ({ open, address, onDone }: { open: boolean; address: string; onDone: (go: boolean) => void }) => {
	const ref = useRef<HTMLDialogElement>(null)
	const back = useRef<HTMLButtonElement>(null)
	const [tick, setTick] = useState(false)
	useEffect(() => {
		const d = ref.current
		if (!d) return
		if (open && !d.open) { setTick(false); d.showModal(); back.current?.focus() } // Go back is the default: Enter goes back
		if (!open && d.open) d.close()
	}, [open, address])
	return (
		<dialog ref={ref} aria-labelledby="addr-stop-title" onCancel={(e) => { e.preventDefault(); onDone(false) }} className="bg-card text-foreground border-foreground/20 max-w-md rounded-xl border p-5 backdrop:bg-black/60">
			<h2 id="addr-stop-title" className="mb-2 text-lg font-bold">{TEXT.unknownTitle}</h2>
			<p className="bg-background mb-3 break-all rounded-lg px-3 py-2 font-mono text-[1.4rem] leading-relaxed" aria-label="The address you entered">{(address.match(/.{1,6}/g) ?? []).join(" ")}</p>
			<p className="mb-3 text-[1.5rem]">{TEXT.unknownBody}</p>
			<label className="mb-4 flex cursor-pointer items-start gap-3 text-[1.5rem]"><Check checked={tick} onChange={setTick} label={TEXT.unknownTick} /><span>{TEXT.unknownTick}</span></label>
			<div className="flex justify-end gap-2">
				<button ref={back} type="button" autoFocus onClick={() => onDone(false)} className="border-control rounded-full border px-5 py-2 text-[1.5rem] font-bold">Go back</button>
				<ActionButton disabled={!tick} onClick={() => tick && onDone(true)}>Continue</ActionButton>
			</div>
		</dialog>
	)
}
