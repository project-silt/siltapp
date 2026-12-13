import type { ReactNode } from "react"

import GitHub from "@/assets/icons/github.svg?react"
import { cn } from "@/util/cn"

export const SiteFooter = ({ className }: { className?: string }) => (
	<footer className={cn("pb-8", className)}>
		<div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-base">
			<FooterLink href="https://github.com/project-silt">
				<GitHub width="1em" />
			</FooterLink>
			<FooterLink href="https://siltnetwork.org">siltnetwork.org</FooterLink>
			<FooterLink href="https://github.com/project-silt/siltapp">Source (GPL-3.0)</FooterLink>
			<FooterLink href="NOTICE.txt">Credits</FooterLink>
		</div>
	</footer>
)

const FooterLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<a className="text-foreground/60 hover:text-foreground focus:text-foreground inline-block whitespace-nowrap py-2" href={href} target="_blank" rel="noreferrer noopener">
		{children}
	</a>
)
