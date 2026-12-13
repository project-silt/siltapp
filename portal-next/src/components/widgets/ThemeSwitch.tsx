import { setThemeChoice, themeChoice } from "@/palette"
import { cn } from "@/util/cn"

const OPTIONS = [
	["light", "Light", "☀"],
	["dark", "Dark", "☾"],
	["system", "System", "◐"],
] as const

// System / Light / Dark, kept on this device. The colours are read once at load, so a change reloads the page (same address).
export const ThemeSwitch = ({ className }: { className?: string }) => {
	const now = themeChoice()
	return (
		<div role="group" aria-label="Appearance" className={cn("border-control flex items-center rounded-full border p-0.5", className)}>
			{OPTIONS.map(([value, label, glyph]) => (
				<button
					key={value}
					type="button"
					aria-label={label}
					aria-pressed={now === value}
					title={label}
					onClick={() => { if (value !== now) { setThemeChoice(value); location.reload() } }}
					className={cn("grid h-[2.4rem] w-[2.4rem] place-items-center rounded-full text-sm", now === value ? "bg-primary text-primary-foreground" : "text-foreground/70")}
				>
					<span aria-hidden>{glyph}</span>
				</button>
			))}
		</div>
	)
}
