import { useTheme } from "@emotion/react"
import {
	autoUpdate,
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
import { useEffect, useState } from "react"

import { FloatingPortal } from "./FloatingPortal"
import { palette } from "@/palette"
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

	const { x, y, strategy, refs, context } = useFloating({
		open,
		onOpenChange: setOpen,
		placement,
		strategy: "fixed",
		middleware: [offset({ mainAxis: 8 }), flip(), shift()],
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
							backgroundColor: palette.tooltip.background,
							color: palette.tooltip.foreground,
							border: `1px solid ${palette.outlineVariant}`,
							maxWidth: "min(32rem, calc(100vw - 2rem))",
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
						<Text.Body as="div">{props.content}</Text.Body>
					</motion.div>
				)}
			</FloatingPortal>
		</>
	)
}
