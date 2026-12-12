import { useNavigate } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"
import { Button } from "@/ui/atoms/Button"
import { useSilt } from "@/silt/SiltProvider"
import { resolve } from "@silt/search.mjs"

// One box for a block, transaction, Silt address, subnet or validator (the current portal's resolver).
export const SearchBox = () => {
	const silt = useSilt()
	const nav = useNavigate()
	const [q, setQ] = useState("")
	const [msg, setMsg] = useState("")
	async function go(e: FormEvent) {
		e.preventDefault()
		setMsg("Looking…")
		const r = await resolve(q, { ...silt, markets: silt.markets, validators: [] })
		if (!r.to) return setMsg(r.reason ?? "")
		setMsg("")
		setQ("")
		nav({ to: r.to.replace(/^#/, "/").replace("/subnet/", "/subnets/") as never })
	}
	return (
		<form role="search" onSubmit={go} className="flex flex-col gap-2 sm:flex-row">
			<input
				type="search"
				value={q}
				onChange={(e) => setQ(e.target.value)}
				aria-label="Search"
				placeholder="Search a block, transaction or Silt address, or a subnet or validator name"
				className="bg-card border-foreground/15 focus:border-primary min-w-0 flex-1 rounded-full border px-5 py-3 outline-none"
			/>
			<Button type="submit">Search</Button>
			<p role="status" className="text-foreground/60 text-sm">
				{msg}
			</p>
		</form>
	)
}
