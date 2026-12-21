import { useEffect, useRef, useState } from "react"
import type { ReactNode } from "react"

import GitHub from "@/assets/icons/github.svg?react"
import { useSilt } from "@/silt/SiltProvider"
import { cn } from "@/util/cn"
import { DOCS_URL, RUN_A_NODE_URL } from "@silt/config.mjs"

/** The network line, from the chain's own head: the latest block and how long ago it was seen. Present tense; no dates. */
export const networkStatus = (o: { error: string | null | undefined; best: number | null | undefined; ageMs: number | null; label: string; offset: number }) => {
	const n = o.best ? `#${(o.best + o.offset).toLocaleString("en-US")}` : null
	if (o.error) return `Can’t reach ${o.label} right now.${n ? ` Last block seen: ${n}.` : ""}`
	if (!n || o.ageMs === null) return `Connecting to ${o.label}…`
	const s = Math.floor(o.ageMs / 1000)
	if (s > 60) return `${o.label}: no new block for ${s < 3600 ? Math.floor(s / 60) + " min" : Math.floor(s / 3600) + " h"}. Latest block ${n}.`
	return `${o.label} is running. Latest block ${n}, ${s < 2 ? "just now" : s + " s ago"}.`
}

const NetworkLine = () => {
	const { head, source, error } = useSilt()
	const best = head?.best ?? null
	const seen = useRef<{ best: number | null; at: number | null }>({ best: null, at: null })
	if (best !== seen.current.best) seen.current = { best, at: best ? Date.now() : null } // when this page first saw that block
	const [, tick] = useState(0)
	useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t) }, [])
	const text = networkStatus({ error, best, ageMs: seen.current.at ? Date.now() - seen.current.at : null, label: source?.label ?? "Silt", offset: source?.heightOffset ?? 0 })
	return <p className="text-foreground/60 text-center text-sm tabular-nums" role="status" data-network-status>{text}</p>
}

export const SiteFooter = ({ className }: { className?: string }) => (
	<footer className={cn("pb-8", className)}>
		<div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-base">
			<FooterLink href="https://github.com/project-silt">
				<GitHub width="1em" />
			</FooterLink>
			<FooterLink href="https://siltnetwork.org">siltnetwork.org</FooterLink>
			<FooterLink href={DOCS_URL}>Docs</FooterLink>
			{RUN_A_NODE_URL ? <FooterLink href={RUN_A_NODE_URL}>Run a node</FooterLink> : null}
			<FooterLink href="https://github.com/project-silt/siltapp">Source (GPL-3.0)</FooterLink>
			<FooterLink href="NOTICE.txt">Credits</FooterLink>
		</div>
		<NetworkLine />
	</footer>
)

const FooterLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<a className="text-foreground/60 hover:text-foreground focus:text-foreground inline-block whitespace-nowrap py-2" href={href} target="_blank" rel="noreferrer noopener">
		{children}
	</a>
)
