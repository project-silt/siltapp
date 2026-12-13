import { useSyncExternalStore } from "react"
import { setThemeChoice, themeChoice } from "@/palette"
import { cn } from "@/util/cn"

const subscribe = (cb: () => void) => { window.addEventListener("silt-theme", cb); return () => window.removeEventListener("silt-theme", cb) }
const OPTIONS = [
	["light", "Light", "☀"],
	["dark", "Dark", "☾"],
	["system", "System", "◐"],
] as const

// System / Light / Dark, kept on this device. The change applies at once, without reloading.
export const ThemeSwitch = ({ className }: { className?: string }) => {
	const now = useSyncExternalStore(subscribe, themeChoice, () => "system" as const)
	return (
		<div role="group" aria-label="Appearance" className={cn("border-control flex items-center rounded-full border p-0.5", className)}>
			{OPTIONS.map(([value, label, glyph]) => (
				<button
					key={value}
					type="button"
					aria-label={label}
					aria-pressed={now === value}
					title={label}
					onClick={() => { if (value !== now) setThemeChoice(value) }}
					className={cn("grid h-[3.2rem] w-[3.2rem] place-items-center rounded-full text-base", now === value ? "bg-primary text-primary-foreground" : "text-foreground/70")}
				>
					<span aria-hidden>{glyph}</span>
				</button>
			))}
		</div>
	)
}
