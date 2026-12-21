import { keyframes, useTheme } from "@emotion/react"
import type { ReactNode } from "react"
import { createContext, useCallback, useContext } from "react"
import { X } from "@/icons"
import { IconContext } from "@/icons/utils"
import { Dialog } from "@/ui/atoms/Dialog"
import { useSurfaceColorAtElevation } from "@/ui/atoms/Surface"
import { Text } from "@/ui/atoms/Text"

// The menu covers the page with the page colour: near-black on dark, the light background on light.
const SCRIM = "rgb(var(--c-background) / 0.97)"
const SCRIM_OFF = "rgb(var(--c-background) / 0)"

export type SiteMobileNavProps = {
	open?: boolean
	onRequestDismiss?: () => unknown
	headerIcon?: ReactNode
	footer?: ReactNode
	children?: ReactNode
}

const Context = createContext<Pick<SiteMobileNavProps, "open" | "onRequestDismiss">>({})

const fadeIn = keyframes`
  from {
    opacity: 0;
  }
`

const fadeOut = keyframes`
  to {
    opacity: 0;
  }
`

const backdropKeyframes = keyframes`
  from {
    background: ${SCRIM_OFF};
    backdrop-filter: blur(0);
  }
  to {
    background: ${SCRIM};
    backdrop-filter: blur(32px);
  }
`

const backdropOutKeyframes = keyframes`
  to {
    background: ${SCRIM_OFF};
    backdrop-filter: blur(0);
  }
`

export const SiteMobileNav = Object.assign(
	({ open, onRequestDismiss, headerIcon, children, footer }: SiteMobileNavProps) => (
		<Dialog
			open={open}
			onRequestDismiss={onRequestDismiss}
			css={{
				width: "100%",
				maxWidth: "100%",
				height: "100%",
				maxHeight: "100%",
				border: "none",
				margin: 0,
				padding: 0,
				backgroundColor: "transparent",
				"&[open]": {
					animation: `${fadeIn} .5s ease`,
					"::backdrop": {
						background: SCRIM,
						backdropFilter: "blur(32px)",
						animation: `${backdropKeyframes} .5s ease forwards`,
					},
				},
				"&[data-closing]": {
					animation: `${fadeOut} .3s ease forwards`,
					"::backdrop": {
						animation: `${backdropOutKeyframes} .3s ease forwards`,
					},
				},
			}}
		>
			<Context.Provider value={{ open, onRequestDismiss }}>
				<div className="mx-auto flex h-full w-full max-w-screen-xl flex-col gap-8 overflow-auto px-8" style={{ color: "rgb(var(--c-foreground))" }}>
					<header className="flex h-32 shrink-0 items-center justify-between gap-8">
						{headerIcon}
						<button className="block p-4" type="button" onClick={onRequestDismiss}>
							<X />
						</button>
					</header>
					<ul className="flex flex-grow list-none flex-col gap-4 px-16">{children}</ul>
					{footer}
				</div>
			</Context.Provider>
		</Dialog>
	),
	{ Item: SiteMobileNavItem }
)

function SiteMobileNavItem({
	icon,
	label,
	onClick,
	active,
}: {
	icon: ReactNode
	label: ReactNode
	onClick?: () => void
	active?: boolean
}) {
	const theme = useTheme()
	const context = useContext(Context)

	return (
		<button
			aria-current={active ? "page" : undefined}
			onClick={useCallback(() => {
				onClick?.()
				context.onRequestDismiss?.()
			}, [context, onClick])}
			css={{
				border: "none",
				borderRadius: theme.shape.extraLarge,
				boxShadow: "0px 2px 2px rgba(0, 0, 0, 0.25)",
				width: "100%",
				padding: "2.4rem 4rem",
				backgroundColor: `color-mix(in srgb, ${useSurfaceColorAtElevation((x) => x + 1)}, transparent 60%)`,
				color: "rgb(var(--c-foreground))",
				"html[data-mode=light] &": { backgroundColor: "rgb(var(--c-card))", border: "1px solid rgb(var(--c-border))", boxShadow: active ? "inset 0 0 0 2px rgb(var(--c-link))" : "none" },
				cursor: "pointer",
				...(active ? { boxShadow: "inset 0 0 0 2px rgb(var(--c-primary))" } : {}),
				":hover": { filter: "brightness(1.2)" },
			}}
		>
			<Text.BodyLarge
				alpha="high"
				css={{
					display: "flex",
					alignItems: "center",
					gap: "3.7rem",
					"@media(min-width: 375px)": { fontSize: "2.4rem" },
				}}
			>
				<IconContext.Provider value={{ size: "1em" }}>{icon}</IconContext.Provider>
				{label}
			</Text.BodyLarge>
		</button>
	)
}
