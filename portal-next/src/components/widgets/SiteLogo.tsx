import Logo from "@/assets/logo.svg?react"
import { cn } from "@/util/cn"

// Talisman Portal's SiteLogo layout, with Silt's mark and name.
export const SiteLogo = ({ responsive }: { responsive?: boolean }) => (
	<div className="flex select-none items-center gap-2">
		<Logo className="max-[359px]:!h-[2.4rem] max-[359px]:!w-[2.4rem]" width="2rem" height="2rem" />
		<div className="text-foreground flex items-center gap-1">
			<div className="font-surtexpanded text-3xl leading-none max-[399px]:text-2xl max-[359px]:text-[2rem]">
				Silt<span className="text-foreground/60">app</span>
			</div>
		</div>
	</div>
)
