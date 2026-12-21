import { useNavigate } from "@tanstack/react-router"
import { type FormEvent, useEffect, useState } from "react"
import { inputCls } from "@/components/silt/ui"
import { Button } from "@/ui/atoms/Button"
import { useSilt } from "@/silt/SiltProvider"
import { resolve } from "@silt/search.mjs"
import { pastedAs } from "@silt/lib/address.mjs"
import { V1_EXPLORER_URL } from "@silt/config.mjs"

// One box for a block, transaction, Silt address, subnet or validator (the current portal's resolver).
export const SearchBox = () => {
	const silt = useSilt()
	const nav = useNavigate()
	const [q, setQ] = useState("")
	const [msg, setMsg] = useState("")
	const [narrow, setNarrow] = useState(() => innerWidth < 360) // the long hint is cut off on the smallest phones
	useEffect(() => { const f = () => setNarrow(innerWidth < 360); addEventListener("resize", f); return () => removeEventListener("resize", f) }, [])
	async function go(e: FormEvent) {
		e.preventDefault()
		setMsg("Looking…")
		const r = await resolve(q, { ...silt, markets: silt.markets, validators: [], v1Url: V1_EXPLORER_URL })
		if ((r as any).external) { setMsg(""); setQ(""); location.assign((r as any).external); return }
		if (!r.to) return setMsg(r.reason ?? "")
		const acct = r.to.match(/^#account\/(.+)$/)?.[1]
		setMsg(acct && /^silt_/.test(q.trim()) ? pastedAs(acct) : "") // a pasted silt_… is shown only as what it became (ADDRESS-RULE-DEC17.md)
		setQ("")
		nav({ to: r.to.replace(/^#/, "/").replace("/subnet/", "/subnets/") as never })
	}
	return (
		<form role="search" onSubmit={go} className="flex flex-wrap items-center gap-2">
			<input
				type="search"
				value={q}
				onChange={(e) => setQ(e.target.value)}
				aria-label="Search"
				placeholder={narrow ? "Search" : "Block, tx, address or subnet"}
				className={inputCls + " min-w-0 flex-1"}
			/>
			<Button type="submit">Search</Button>
			<p role="status" className="text-foreground/60 basis-full text-sm empty:hidden">
				{msg}
			</p>
		</form>
	)
}
