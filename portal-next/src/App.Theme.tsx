import isPropValid from "@emotion/is-prop-valid"
import { css, Global } from "@emotion/react"
import { MotionConfig } from "motion/react"
import type { PropsWithChildren } from "react"
import type { Theme } from "@/ui/theme"
import { useMemo } from "react"
import { palette } from "@/palette"
import { useThemeMode } from "@/hooks/useThemeMode"
import { ThemeProvider, buildTheme } from "@/ui/theme"

/*
  base style definitions
  allow component styling using css variables, defined below
  usage: background: var(--color-primary) or font-size: var(--font-size-large)
*/

// status color defs
const statusColors = (): Record<string, string[]> => ({
	[palette.up.slice(1)]: ["ok", "success", "online", "positive"],
	[palette.concern.slice(1)]: ["concern", "warning"],
	[palette.down.slice(1)]: ["failure", "error", "negative"],
	[palette.neutral.slice(1)]: ["neutral", "default"],
})

// font size defs
const fontSizes = {
	xxxlarge: 5.6,
	xxlarge: 4,
	xlarge: 2.4,
	large: 1.8,
	normal: 1.6,
	small: 1.4,
	xsmall: 1.3,
}

// font weight defs
const fontWeights = {
	regular: 400,
	bold: 700,
}

// base style
const globalStyle = (theme: Theme) => css`
  /*
      define all options as css variables
  */
  :root {
    /* theme colors as css variables */
    ${!!theme && Object.keys(theme).map((name) => css`--color-${name}: rgb(${theme[name as keyof typeof theme]});`)}

    /* status color mappings */
    ${Object.entries(statusColors()).map(([hex, names]) =>
			names.map(
				(status) => css`--color-status-${status}: #${hex};`
			)
		)}

    /* fonts size mappings */
    ${Object.keys(fontSizes).map((name) => css`--font-size-${name}: ${fontSizes[name as keyof typeof fontSizes]}rem;`)}

    /* font weights */
    ${Object.keys(fontWeights).map(
			(name) => css`--font-weight-${name}: ${fontWeights[name as keyof typeof fontWeights]};`
		)}

    /* misc */
    --border: 0.2rem solid var(--color-dark);
    --border-radius: 1.5rem;
    --border-dashed: 0.2rem dashed var(--color-dark);
    --padding: 2.2rem 3rem;
    --padding-large: 4.2rem 4rem;
    --padding-small: 1.1rem 1.5rem;

    /* modal */
    --talisman-connect-modal-gutter: 3.4rem;
    --talisman-connect-border-radius: 2rem;
    --talisman-connect-modal-header-font-size: 2.4rem;

    --talisman-connect-control-background: ${palette.activeBackground};
    --talisman-connect-control-foreground: inherit;
    --talisman-connect-active-background: ${palette.gray[600]};
    --talisman-connect-active-foreground: inherit;
    --talisman-connect-modal-background: #222;
    --talisman-connect-modal-foreground: ${palette.foreground};
    --talisman-connect-button-background: var(--talisman-connect-control-background);
    --talisman-connect-button-foreground: ${palette.foreground};
  }






  * {
    box-sizing: border-box;
    -webkit-font-smoothing: antialiased;
    color: inherit;
  }

  body,
  html {
    font-family: 'Figtree', system-ui, sans-serif;
    padding: 0;
    margin: 0;
    scroll-behavior: smooth;
    font-size: 10px;
    font-weight: var(--font-weight-regular);
  }

  body {
    background: transparent; /* the page colour is on html, so the fixed background art can sit between */
    color: ${theme.color.onBackground};
    font-size: var(--font-size-normal);
  }

  p {
    font-size: var(--font-size-normal);
    line-height: 1.6em;
  }

  a {
    text-decoration: none;
    transition: all 0.15s;
  }

  hr {
    opacity: 0.15;
    height: 0;
    border: none;
    border-bottom: 1px solid currentColor;
  }

  button {
    font: inherit;
  }

  strong {
    font-weight: var(--font-weight-bold);
  }

  @keyframes spin {
    0% {
      transform: rotateZ(0deg);
    }
    100% {
      transform: rotateZ(360deg);
    }
  }

  svg.feather-loader {
    opacity: 0.4;
    animation: spin linear 3s infinite;
  }

  *:focus {
    outline: none;
  }

  ::placeholder {
    color: ${theme.color.onSurface};
  }

  input,
  select {
    font-size: var(--font-size-normal);
  }

  .muted {
    font-size: 0.8em;
    opacity: 0.4;
  }
`

// The theme is Talisman's (ui/theme.tsx), which already reads the palette.
const Provider = ({ children }: PropsWithChildren) => {
	const mode = useThemeMode()
	const appTheme = useMemo(() => buildTheme(), [mode])
	return (
		<ThemeProvider theme={appTheme}>
			<Global styles={globalStyle} />
			<MotionConfig isValidProp={isPropValid}>{children}</MotionConfig>
		</ThemeProvider>
	)
}

export default Provider
