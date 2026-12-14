# Silt design tokens 1.0.0: Estuary

Lee picked direction A, Estuary, on 2026-12-12: "silt is sediment; A is the closest thing to it".
Estuary is the identity for siltnetwork.org, the docs, siltapp and the wallet (colours only, see Wallet). In the wallet, Opal and
Lagoon are also selectable in Settings → Appearance. Mock-ups: `../directions/`.

## Files
- `silt-tokens.json`: the source. Three themes, light and dark, fonts, radius, shadows, hero gradient.
- `silt-tokens.css`: the same as `--silt-*` custom properties. Estuary on `:root`; `data-theme="light|dark"`
  forces a mode; `data-silt-theme="opal|lagoon"` switches theme. Imports `fonts/fonts.css`.
- `fonts/`: self-hosted woff2 (Latin and Latin Extended) with each SIL OFL 1.1 licence. Ship the licence
  files with the fonts and name them in NOTICE. Do not load fonts from Google or another CDN.
  Other scripts (Chinese, Russian and so on) fall back to the system font.
- `art/`: `*-hero-*` (landing), `*-banner-*` (app page header), `*-strip-*` (a low app page header, about 96 px tall: place it at the right with
  `background: right center / auto 100% no-repeat`), `*-card-*` (wallet balance card), `*-mark.svg`.
  The official logo files are in `../logo/`.
  Use them as `<img>` or CSS background files. The art is a first pass drawn in code.
- `adapters/`: the same values under each product's existing variable names.

Copy these files into your repo as they are. To change a value, ask W8: it is changed here and regenerated,
so the products do not drift.
`tokens.mjs` holds the chosen colours; `gen.mjs` writes everything else and fails on a contrast or colour-blind
miss (`npm i @fontsource-variable/{bricolage-grotesque,figtree,fraunces,plus-jakarta-sans,sora,instrument-sans}`,
then `node gen.mjs`).

## Type
| | Estuary | Opal | Lagoon |
|---|---|---|---|
| Display (headlines, big numbers) | Bricolage Grotesque 650–700 | Fraunces 560 | Sora 650–700 |
| Text and tables | Figtree | Plus Jakarta Sans | Instrument Sans |

Addresses and hashes stay in the system monospace. Use `font-variant-numeric: tabular-nums` in tables and
prices, and check in your build that the digits line up.

## Shape
Estuary: cards 16 px, controls and inputs 10 px, small 8 px, chips and primary buttons in apps may stay
pills. Shadow only on cards and floating layers (`--silt-shadow`), never on table cells.

## Colour rules
1. `primary` is a **fill** (with `onPrimary` text). For coloured text and links use `link`. In light mode
   apricot text on white fails contrast.
2. Links are `link` and underlined in running text.
3. Up and down always carry ▲ ▼ or + −. Filled Buy/Sell buttons use `up`/`down` with `onUp`/`onDown`.
4. Input, checkbox and toggle outlines use `borderControl` (3:1). `border` is only for dividers and cards.
5. Focus ring: 2 px `focus`, 2 px offset.
6. Do not fade text with opacity. Secondary text is `muted`; only disabled controls use `disabled`.
7. No text directly on the art. Put a veil of the surface colour behind it
   (`linear-gradient(90deg, card 24%, transparent 80%)`), and give buttons on the art a solid `card` fill.
8. Art appears in three places: the landing hero, the app page header, the wallet balance card. Data
   screens stay plain.
9. The mark is `primary` with `onPrimary` strata (`art/estuary-mark.svg`), including favicons and icons.

Checked by the generator, all themes and modes: text 4.5:1 on page, card and raised; control outlines,
focus and chart series 3:1; up and down stay apart in a red-weak and green-weak simulation. Text over art is
not covered and needs a look on screen.

## Per product

### siltnetwork.org and docs
| Today | Token |
|---|---|
| `--paper`, `--hero` | `bg` |
| `--ink` / `--muted` | `fg` / `muted` |
| `--accent`, `--focus` | `link` |
| `--line`, `--rule` | `border` (`borderControl` for the appearance switch) |
| `--panel` | `card` |
| `--button` / `--button-ink` | `primary` / `onPrimary` |
| `--menu-surface` | `bg` |

The hero's dark-green art box, its dot grid and `strata.svg` go; use `art/estuary-hero-{dark,light}.svg`
full height on the right, about 56% wide, faded on its left edge, never under the text. Keep the existing
light / dark / system switch. Keep the page's words.

### siltapp: portal-next, then portal/ if it ships at launch
`adapters/portal-palette.estuary-{dark,light}.js` replaces the values in `portal-next/src/palette.js`.
Also needed, because the palette file does not cover it: the two fonts, `--radius`, the logo in
`SiteLogo`, the banner art behind the page title, and `text-primary` → the `link` colour (rule 1).
portal-next is dark only today: ship Estuary dark; light is ready in the tokens if a switch is added.

### Wallet (after Talisman parity rules, keep Talisman's layout)
`adapters/wallet-colors.css` sets the wallet's `--color-*` variables for every theme and mode.
- Settings → Appearance: **Estuary (default), Opal, Lagoon**. Store the choice and set `data-silt-theme`
  on the root element of popup, dashboard and onboarding; Estuary is no attribute.
- **Scope: colours and the Appearance choice.** Lee told the wallet window on Dec 12: "Only colours change;
  Talisman's layout and components stay exactly as they are." Theme fonts, radius and card art are not in the
  wallet unless Lee says so. If he does: bundle the fonts (the CSP allows `font-src 'self' data:` only).
- The wallet is dark only today. Lee asked for the three themes, not for a light mode.
- Still hard-coded in the mock-ups: the balance card's own gradient, token icons, account avatars.
