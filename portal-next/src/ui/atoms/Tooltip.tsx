import { useTheme } from "@emotion/react"
import {
	arrow,
	autoUpdate,
	FloatingArrow,
	flip,
	offset,
	shift,
	useClick,
	useDismiss,
	useFloating,
	useFocus,
	useHover,
	useInteractions,
	useRole,
} from "@floating-ui/react"
import { motion } from "motion/react"
import type { PropsWithChildren, ReactNode } from "react"
import { useEffect, useRef, useState } from "react"

import { FloatingPortal } from "./FloatingPortal"
import { cv } from "@/palette"
import { Text } from "./Text"

export type TooltipProps = PropsWithChildren<{
	content: ReactNode
	placement?: "bottom" | "left" | "right" | "top"
	disabled?: boolean
}>

export const Tooltip = ({ placement = "top", ...props }: TooltipProps) => {
	const theme = useTheme()

	const [open, setOpen] = useState(false)
	// The wrapper is display: contents (it has no box), so position against its first child instead.
	const [anchor, setAnchor] = useState<Element | null>(null)
	const arrowRef = useRef<SVGSVGElement>(null)

	const { x, y, strategy, refs, context } = useFloating({
		open,
		onOpenChange: setOpen,
		placement,
		strategy: "fixed",
		middleware: [offset({ mainAxis: 10 }), flip(), shift({ padding: 8 }), arrow({ element: arrowRef })],
		whileElementsMounted: autoUpdate,
	})

	useEffect(() => {
		if (anchor) refs.setPositionReference(anchor)
	}, [anchor, refs])

	const { getReferenceProps, getFloatingProps } = useInteractions([
		useHover(context, { move: false }),
		// Silt change: a tap opens it on touch screens (hover never fires there); Enter/Space on the focused term too.
		useClick(context, { ignoreMouse: true }),
		useFocus(context),
		useDismiss(context),
		useRole(context, { role: "tooltip" }),
	])

	if (props.disabled) {
		return <>{props.children}</>
	}

	return (
		<>
			<div
				ref={(el) => {
					refs.setReference(el)
					setAnchor(el?.firstElementChild ?? null)
				}}
				css={{ display: "contents" }} {...getReferenceProps()}>
				{props.children}
			</div>
			<FloatingPortal>
				{open && Boolean(props.content) && (
					<motion.div
						ref={refs.setFloating}
						css={{
							pointerEvents: "none",
							backgroundColor: cv("tooltipBackground"),
							color: cv("tooltipForeground"),
							border: `1px solid ${cv("outlineVariant")}`,
							maxWidth: "min(32rem, calc(100vw - 2rem))",
							overflowWrap: "anywhere", // a long unbroken string (an address, a hash) wraps inside the box instead of running out of it
							padding: "0.6rem 0.8rem",
							borderRadius: theme.shape.extraSmall,
							zIndex: 50,
						}}
						style={{
							position: strategy,
							top: y ?? 0,
							left: x ?? 0,
							width: "fit-content",
						}}
						{...getFloatingProps()}
					>
						<FloatingArrow ref={arrowRef} context={context} width={14} height={7} fill={cv("tooltipBackground")} stroke={cv("outlineVariant")} strokeWidth={1} />
						<Text.Body as="div">{props.content}</Text.Body>
					</motion.div>
				)}
			</FloatingPortal>
		</>
	)
}
