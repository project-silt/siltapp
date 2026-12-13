import { useEffect, useState } from "react"
import { ActionButton, inputCls, Panel } from "@/components/silt/ui"
import { safeLink } from "@/lib/logo"
import { TxResult, useSendTx } from "@/silt/sendTx"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"

const LINKS: ["url" | "github" | "discord" | "contact", string, "web" | "github" | "discord" | "contact"][] = [
	["url", "Website", "web"],
	["github", "GitHub", "github"],
	["discord", "Discord", "discord"],
	["contact", "Contact", "contact"],
]

/** Website, GitHub, Discord and contact from the subnet's identity on the chain, as links (only http(s) and email; anything else shows as plain text). */
export const IdentityLinks = ({ s }: { s: any }) => {
	const items = LINKS.map(([key, label, kind]) => ({ label, link: safeLink(s.identity?.[key], kind) })).filter((x) => x.link)
	if (!items.length) return null
	return (
		<ul className="flex flex-wrap items-center gap-2" aria-label="Links from the subnet owner">
			{items.map(({ label, link }) => (
				<li key={label}>
					{link!.href ? (
						<a href={link!.href} target="_blank" rel="noopener noreferrer nofollow" className="border-foreground/30 hover:bg-foreground/10 inline-flex min-h-[3.6rem] items-center gap-2 rounded-full border px-4 text-base">
							<b>{label}</b><span className="text-foreground/70 max-w-[16rem] truncate">{link!.text}</span><span aria-hidden>↗</span>
						</a>
					) : (
						<span className="border-foreground/20 inline-flex min-h-[3.6rem] items-center gap-2 rounded-full border px-4 text-base"><b>{label}</b><span className="text-foreground/70 max-w-[16rem] truncate">{link!.text}</span></span>
					)}
				</li>
			))}
		</ul>
	)
}

/** True when the connected account is the subnet's owner. */
export const isOwner = (w: { status: string; address?: string | null }, s: any) => w.status === "connected" && !!s.owner && w.address === s.owner

/** Silt Wallet 4.3.x does not sign set_subnet_identity from a website; from 4.4 it does. Until then the owner is pointed to siltcli instead of a signature that would be refused. */
const WALLET_SIGNS_IDENTITY = false

const LIMITS = { name: 256, description: 1024, url: 1024, github: 1024, discord: 256, contact: 1024, logo: 1024 }

/** The subnet owner's form: name, description, links and logo address, saved on the chain with set_subnet_identity. Shown only to the owner. */
export const IdentityEditor = ({ s, netuid, onSaved, openSignal = 0 }: { s: any; netuid: number; onSaved: () => void; openSignal?: number }) => {
	const { walletState: w } = useSilt()
	const { send, state, clear } = useSendTx()
	const id = s.identity ?? {}
	const [open, setOpen] = useState(false)
	const [f, setF] = useState({ name: id.rawName ?? "", description: s.about ?? "", url: id.url ?? "", github: id.github ?? "", discord: id.discord ?? "", contact: id.contact ?? "", logo: id.logoUrl ?? "" })
	useEffect(() => { if (openSignal) { setOpen(true); clear() } }, [openSignal]) // eslint-disable-line react-hooks/exhaustive-deps
	if (!isOwner(w, s)) return null
	const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
	const logoBad = !!f.logo.trim() && !/^https:\/\/[^\s]+$/i.test(f.logo.trim())
	const tooLong = (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).find((k) => new TextEncoder().encode(f[k]).length > LIMITS[k])
	const problem = logoBad ? "The logo address must start with https://." : tooLong ? `The ${tooLong === "logo" ? "logo address" : tooLong} is too long (limit ${LIMITS[tooLong]}).` : null
	const save = async () => {
		const r = await send(
			{ pallet: "SubtensorModule", method: "set_subnet_identity", args: { netuid, subnet_name: f.name.trim(), github_repo: f.github.trim(), subnet_contact: f.contact.trim(), subnet_url: f.url.trim(), discord: f.discord.trim(), description: f.description.trim(), logo_url: f.logo.trim(), additional: id.additional ?? "" } },
			{ what: `Save the identity of SN${netuid}` },
		)
		if (r.status === "final" || r.status === "in-block") { setOpen(false); onSaved() }
	}
	const field = (k: keyof typeof f, label: string, hint?: string) => (
		<label className="block">
			<span className="text-foreground/70 text-base font-bold">{label}</span>
			{k === "description" ? (
				<textarea value={f[k]} onChange={set(k)} rows={3} maxLength={LIMITS.description} className={cn(inputCls, "mt-1 block w-full !rounded-lg")} />
			) : (
				<input value={f[k]} onChange={set(k)} autoComplete="off" spellCheck={false} className={cn(inputCls, "mt-1 block w-full")} />
			)}
			{hint ? <span className="text-foreground/60 mt-0.5 block text-sm">{hint}</span> : null}
		</label>
	)
	return (
		<Panel title="Subnet identity" className="mb-4">
			<p className="text-foreground/80 text-base">You own this subnet, so you can set its name, description, links and logo. They are saved on the chain and shown to everyone.</p>
			{!WALLET_SIGNS_IDENTITY ? (
				<div className="bg-foreground/5 mt-3 rounded-lg p-4 text-base">
					<p><b>Setting these from siltapp needs the next Silt Wallet.</b> Until it arrives, set them with siltcli: <code className="font-mono">siltcli hparams set-identity</code> (run it with <code className="font-mono">--help</code> to see the fields).</p>
					<p className="text-foreground/70 mt-1">Whatever you set is saved on the chain, and this page shows it, with the logo through siltapp’s own cache.</p>
				</div>
			) : !open ? (
				<ActionButton small className="mt-3" onClick={() => { setOpen(true); clear() }}>Edit identity</ActionButton>
			) : (
				<div className="mt-3 grid gap-3 md:grid-cols-2">
					<div className="md:col-span-2">{field("name", "Name")}</div>
					<div className="md:col-span-2">{field("description", "Description")}</div>
					{field("url", "Website")}
					{field("github", "GitHub", "owner/repo or a full address")}
					{field("discord", "Discord", "an invite address")}
					{field("contact", "Contact", "an email or an address")}
					<div className="md:col-span-2">{field("logo", "Logo address", "https://… to a PNG, JPEG, WebP or GIF, up to 256 KB. Siltapp loads it through its own cache, never straight from your site; a letter shows until it loads.")}</div>
					<div className="flex flex-wrap items-center gap-3 md:col-span-2">
						<ActionButton disabled={!!problem || state.kind === "wait"} onClick={save}>Save to the chain</ActionButton>
						<ActionButton variant="outline" onClick={() => setOpen(false)}>Cancel</ActionButton>
						{problem ? <span className="text-down text-base">{problem}</span> : null}
					</div>
				</div>
			)}
			<TxResult state={state} />
		</Panel>
	)
}
