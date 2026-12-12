import { useTheme } from "@emotion/react"

import { palette } from "@/palette"
import { useSurfaceColorAtElevation } from "./Surface"
import { Tooltip } from "./Tooltip"

export type StatusIndicatorProps = {
	className?: string
	status?: "success" | "warning" | "error"
	tooltip?: string
}

export const StatusIndicator = (props: StatusIndicatorProps) => {
	const theme = useTheme()
	const surfaceColor = useSurfaceColorAtElevation((x) => x + 1)
	return (
		<Tooltip content={props.tooltip}>
			<div
				className={props.className}
				css={{
					display: "inline-block",
					width: "0.8rem",
					minWidth: "0.8rem",
					height: "0.8rem",
					borderRadius: theme.shape.extraSmall,
					transition: "0.5s",
					backgroundColor: (() => {
						switch (props.status) {
							case "success":
								return palette.status.ok
							case "warning":
								return palette.status.warn
							case "error":
								return palette.status.error
							case undefined:
								return surfaceColor
						}
					})(),
				}}
			/>
		</Tooltip>
	)
}
