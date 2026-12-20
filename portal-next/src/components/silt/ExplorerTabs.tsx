import { Link } from "@tanstack/react-router"
import { cn } from "@/util/cn"

const TABS = [["/explorer", "Overview"], ["/network", "Network"], ["/accounts", "Accounts"]] as const

/** The Explorer sections: overview, network charts and the accounts list. */
export const ExplorerTabs = ({ current }: { current: string }) => (
	<nav aria-label="Explorer sections" className="mb-4 flex gap-1 overflow-x-auto">
		{TABS.map(([to, text]) => (
			<Link key={to} to={to} aria-current={current === to ? "page" : undefined} className={cn("whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-bold", current === to ? "bg-primary text-primary-foreground" : "text-foreground/60 hover:text-foreground")}>{text}</Link>
		))}
	</nav>
)
