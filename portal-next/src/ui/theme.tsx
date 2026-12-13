import {
	css,
	ThemeProvider as EmotionThemeProvider,
	Global,
	useTheme as useEmotionTheme,
} from "@emotion/react"
import type { PropsWithChildren } from "react"
import { palette, rgb } from "@/palette"
import { createContext, useContext } from "react"

type Typography = {
	fontFamily: string
	fontSize: number
	fontWeight?: string
	margin?: string | number
}

export interface Theme {
	/** @deprecated */
	primary: string
	/** @deprecated */
	secondary: string
	/** @deprecated */
	background: string
	/** @deprecated */
	foreground: string
	/** @deprecated */
	mid: string
	/** @deprecated */
	dim: string
	/** @deprecated */
	light: string
	/** @deprecated */
	dark: string
	/** @deprecated */
	text: string
	/** @deprecated */
	activeBackground: string
	/** @deprecated */
	controlBackground: string

	typography: {
		h1: Typography
		h2: Typography
		h3: Typography
		h4: Typography
		bodyLarge: Typography
		body: Typography
		bodySmall: Typography
	}
	color: {
		primary: string
		onPrimary: string
		primaryContainer: string
		onPrimaryContainer: string
		background: string
		onBackground: string
		surface: string
		onSurface: string
		surfaceTint: string
		outline: string
		outlineVariant: string
		error: string
		onError: string
		errorContainer: string
		onErrorContainer: string
	}
	contentAlpha: {
		disabled: number
		medium: number
		high: number
	}
	shape: {
		none: number | string
		extraSmall: number | string
		small: number | string
		medium: number | string
		large: number | string
		extraLarge: number | string
		full: number | string
	}
}

type TalismanTheme = Theme

declare module "@emotion/react" {
	export interface Theme extends TalismanTheme {}
}

/** The theme in the colours now showing; the app builds it again when the mode changes. */
export const buildTheme = (): Theme => ({
	primary: rgb(palette.primary),
	secondary: "0,0,255",
	background: rgb(palette.background),
	foreground: rgb(palette.gray[400]),
	mid: "150,150,150",
	dim: rgb(palette.gray[600]),
	light: rgb(palette.foreground),
	dark: "0,0,0",
	text: rgb(palette.foreground),
	activeBackground: rgb(palette.activeBackground),
	controlBackground: rgb(palette.controlBackground),

	typography: {
		h1: { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: 56, margin: 0 },
		h2: { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: 32, margin: 0 },
		h3: { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: 24, margin: 0 },
		h4: { fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontSize: 18, margin: 0 },
		bodyLarge: { fontFamily: "'Figtree', system-ui, sans-serif", fontSize: 16, fontWeight: "normal", margin: 0 },
		body: { fontFamily: "'Figtree', system-ui, sans-serif", fontSize: 14, fontWeight: "normal", margin: 0 },
		bodySmall: { fontFamily: "'Figtree', system-ui, sans-serif", fontSize: 12, fontWeight: "normal", margin: 0 },
	},
	color: {
		primary: palette.primary,
		onPrimary: palette.onPrimary,
		primaryContainer: palette.primary,
		onPrimaryContainer: palette.onPrimary,
		background: palette.background,
		onBackground: palette.foreground,
		surface: palette.surface,
		onSurface: palette.foreground,
		surfaceTint: palette.foreground,
		error: palette.error,
		onError: palette.foreground,
		errorContainer: palette.errorContainer,
		onErrorContainer: palette.error,
		outline: palette.foreground,
		outlineVariant: palette.outlineVariant,
	},
	contentAlpha: {
		disabled: 0.5,
		medium: 0.7,
		high: 1,
	},
	shape: {
		none: 0,
		extraSmall: "0.4rem",
		small: "0.8rem",
		medium: "1.2rem",
		large: "1.6rem",
		extraLarge: "2.8rem",
		full: "100dvw",
	},
})

const greenDark = buildTheme()

export type ContentAlpha = keyof Theme["contentAlpha"]

export const theme = { greenDark }

export const useTheme = useEmotionTheme

export type ThemeProviderProps = PropsWithChildren<
	| {
			merge: true
			theme?: {
				typography?: Partial<Theme["typography"]>
				color?: Partial<Theme["color"]>
				contentAlpha?: Partial<Theme["contentAlpha"]>
				shape?: Partial<Theme["shape"]>
			}
	  }
	| { merge?: false | undefined; theme: Theme }
>

const ThemeHasRootContext = createContext(false)

export const ThemeProvider = ({
	theme: propsTheme = greenDark,
	merge = false,
	children,
}: ThemeProviderProps) => {
	const hasRoot = useContext(ThemeHasRootContext)
	const parentTheme = useEmotionTheme()

	const theme: Theme = !merge
		? (propsTheme as Theme)
		: ({
				typography: { ...parentTheme.typography, ...propsTheme.typography },
				color: { ...parentTheme.color, ...propsTheme.color },
				contentAlpha: { ...parentTheme.contentAlpha, ...propsTheme.contentAlpha },
				shape: { ...parentTheme.shape, ...propsTheme.shape },
			} as Theme)

	return (
		<>
			{!hasRoot && theme.color !== undefined && theme.typography !== undefined && (
				<Global
					styles={css`
            :root {
              color: ${theme.color.onBackground};
              font-family: ${theme.typography.body.fontFamily}, sans-serif;
              font-size: 10px;
              font-weight: ${theme.typography.body.fontWeight ?? "revert"};
              background-color: ${theme.color.background};
            }

            body {
              font-size: ${theme.typography.body.fontSize}px;
            }
          `}
				/>
			)}
			{hasRoot ? (
				<EmotionThemeProvider theme={theme}>{children}</EmotionThemeProvider>
			) : (
				<ThemeHasRootContext.Provider value={true}>
					<EmotionThemeProvider theme={theme}>{children}</EmotionThemeProvider>
				</ThemeHasRootContext.Provider>
			)}
		</>
	)
}
