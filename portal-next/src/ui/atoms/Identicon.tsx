// Silt: Talisman's Identicon used @talismn/orb. This draws a small gradient disc from the address
// instead (deterministic, no dependency).
type Size = number | string

export type IdenticonProps = {
	value: string
	size?: Size
	className?: string
}

const hash = (s: string) => {
	let h = 2166136261
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
	return h >>> 0
}

export const Identicon = ({ value, size = "2.4rem", className }: IdenticonProps) => {
	const h = hash(value)
	const a = h % 360
	const b = (a + 40 + ((h >>> 9) % 120)) % 360
	return (
		<span
			aria-hidden
			className={className}
			style={{
				display: "inline-block",
				width: size,
				height: size,
				borderRadius: "50%",
				background: `linear-gradient(${(h >>> 17) % 360}deg, hsl(${a} 55% 60%), hsl(${b} 55% 45%))`,
			}}
		/>
	)
}
