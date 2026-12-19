import { useEffect, useRef, useState } from "react"
import { countable, countAt } from "@/lib/countText"

const MS = 400
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * A formatted number that counts to its new value in 0.4 s when it changes (not on first show, and not for people who asked for
 * less motion). Digits are tabular, and the box never gets narrower than it has been, so the text beside it does not shuffle.
 */
export const Live = ({ children }: { children: string }) => {
	const [shown, setShown] = useState(children)
	const target = useRef(children)
	const raf = useRef(0)
	const width = useRef(0)
	const box = useRef<HTMLSpanElement>(null)
	useEffect(() => {
		const from = target.current
		target.current = children
		cancelAnimationFrame(raf.current)
		if (from === children) return
		if (reduced() || !countable(from, children)) { setShown(children); return }
		const t0 = performance.now()
		const step = (now: number) => {
			const t = Math.min(1, (now - t0) / MS)
			const eased = 1 - (1 - t) ** 3
			setShown(countAt(from, children, eased))
			if (t < 1) raf.current = requestAnimationFrame(step)
		}
		raf.current = requestAnimationFrame(step)
		return () => cancelAnimationFrame(raf.current)
	}, [children])
	useEffect(() => {
		const w = box.current?.offsetWidth ?? 0
		if (w > width.current) { width.current = w; if (box.current) box.current.style.minWidth = w + "px" }
	})
	return <span ref={box} className="inline-block tabular-nums" style={{ textAlign: "inherit" }}>{shown}</span>
}
