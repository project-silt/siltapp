# siltapp design blueprint: StellarX + taostats, built Silt's way (Dec 11, 2026)

**Goal:** someone coming from StellarX or taostats finds everything where they expect it and reads it as fast, but on a site that looks like Silt, not a copy.

**Rule:** copy structure, density, behaviour and conventions. Never copy branding, logos, fonts or exact colors.

**Sources**
- StellarX: measured live (Markets, the XLM/USDC market page, Swap) at 1440×900, Dec 11.
- taostats: blocks automated browsers behind Cloudflare, so its section comes from UX-PASS.md §1 (your own study) plus well-known conventions.
- siltapp: measured live at testnet.siltapp.io the same day.

---

## 1. What StellarX does, measured

| Thing | StellarX | siltapp today |
|---|---|---|
| Page background | flat #0F0F14; panels #181821; hairline borders #313147 | #101614; panels #1A2520 / #202A26; tinted mint fills on many elements |
| Text colors | 2 only: body #D0CFCC, muted #83848F; white for emphasis | #EEF4EF and #AEBFB5, plus mint used for text in many places |
| Up / down | cyan #3FCBE0 up, orange #FF8B61 down (readable for red-green colour blindness) | green / red-ish |
| Numbers | every number in a monospace face, 12 px / 500, tabular | SF Mono for some, Inter for others |
| Labels | small condensed uppercase for column heads and panel titles | sentence case |
| Table row | 52 px; two-line cells (pair + issuer; price + converted price in grey) | 52 px; mostly one line |
| Header | 80 px; logo, 3 nav items (Markets, Swap, AMM); the wallet button is a full-height coloured block in the corner | 59 px; 8 nav items; pill button |
| Accent colour | one colour (yellow), used only for the wallet / primary action block | mint used for buttons, links, badges, numbers, fills |
| Markets | table plus a right sidebar with **Top gainers / Top losers**; a filter bar of quote tabs (Top volume, USD, EUR, XLM…), "Starred" and search on one line | stat cards on top, then the table; no gainers/losers |
| Market page (Advanced) | **fills the screen, no page scroll.** Left column: order book (with totals), then market history. Centre: a big chart with Candlestick / Line chart / Market depth tabs, intervals, indicators, drawing tools, volume pane. Top strip: pair picker, both assets, volume, big last price, 24 h change. Order form on the right once connected | page scrolls; the chart is a narrow column with clipped candles; history at the bottom |
| Swap | one centred card: From, To (estimated), a gear for slippage, one big button. Nothing else until you type an amount | swap card plus 6 detail rows, a chart and a "How a swap works" panel, all shown at once |

## 2. What taostats does (from UX-PASS §1)

- **Header:** a live ticker strip (price, market cap, volume, block); search is always reachable; nav by subject (Subnets, Validators, Blockchain…).
- **Every list is a dense, sortable table** with rows-per-page (25/50/100), "Showing 1–100 of 138", and pagination. Sort and page live in the URL.
- **Every id is a link,** shortened (5GKH9…TrP1) with a copy button. Hovering shows the full value.
- **Detail pages:** a summary card (balances with a free/staked breakdown, key facts), then tabs (Transactions, Transfers, Stake, Extrinsics, Events…).
- **Subnets table:** price, 1 h / 1 d / 1 w change, market cap, volume, emission, and a 7-day sparkline in each row.
- **Validators table:** rank, name or address, share of stake, nominators, 24 h change, return. Click opens the validator page with tabs.
- **Live data updates in place**, no reload.

## 3. Silt's own look (keep the brand, add discipline)

Keep Silt's colours, logo and Inter. Change how they're used:
- **Accent for actions only.** Mint is for the primary button and the active nav item. Not for numbers, badges, links in tables, or fills. Links in tables are plain text, underlined on hover.
- **Two text colours plus white,** like StellarX. Drop the tinted fills behind cards and badges; panels are flat.
- **Up/down colours that colour-blind users can read,** always paired with an arrow (▲ ▼). For example, a Silt teal for up and a warm amber/orange for down. Never red vs green alone.
- **One monospace face for every number,** with tabular digits, right-aligned, and the same decimals within a column. Prices to 4 significant places; SILT amounts to 2 decimals in tables, full precision on hover.
- **Column heads and panel titles: small, medium weight, muted colour.** Don't copy StellarX's all-caps labels; that's their identity.
- **Two-line cells** wherever there's a natural second fact: "QUIL / SILT" with "SN12 · QUIL test subnet" below; price with "≈ x SILT" or the 24 h move below.
- **Type sizes:** body 14 px; table numbers 13–14 px mono; page titles 24 px; big price 28 px. Line height 1.4 for text, 1.2 for numbers.
- **Spacing:** an 8 px grid. Table rows 48–52 px; dense tables (blocks, trades) 36–40 px.

## 4. Page by page

### Header (every page)
```
[Silt logo] Markets  Trade  Stake  Validators  Subnets  Explorer   [ / Search…        ]  [TESTNET] [● #17,938]  [Connect wallet]
```
- At most 6 top items. Portfolio and Activity go under the account menu once connected. A "More" item covers the rest on small screens.
- Search is always visible above 1024 px (an icon below that) and opens on "/".
- The TESTNET badge is impossible to miss: a solid fill, not grey text.
- Block status is a dot plus the block number; hovering shows "final #… · 3 s ago".
- The wallet button is the one strong accent element in the header.

### Markets (home)
```
[ All | ★ Starred | New ]                         [ Search ticker, name or SN ]
┌───────────────────────────────────────────────┐ ┌──────────────┐
│ ★  Pair            Last      24h ▲▼   Vol 24h │ │ Top gainers  │
│    QUIL / SILT     2.4230    ▲16.1%   11,626  │ │ BYTE ▲16723% │
│    SN12 · Quil     ≈ ...     spread .9%       │ │ ...          │
│ ...                                            │ ├──────────────┤
│                                                │ │ Top losers   │
└───────────────────────────────────────────────┘ └──────────────┘
```
- Drop the four stat cards at the top. Totals go in one thin line under the title ("13 pairs · 30,020 SILT volume 24 h · 64,772 trades").
- Add a 7-day sparkline column.
- Clicking a row opens the market page (Advanced).

### Trade, Swap (simple)
```
            ┌─────────────────────────────┐
            │ Swap                    ⚙   │   ⚙ = price limit (0.5 / 1 / 2 / 5 %)
            │ You pay   [ 0      ][SILT▾] │
            │              ⇅              │
            │ You get   [ ≈ 0    ][QUIL▾] │
            │ [         Swap            ] │
            └─────────────────────────────┘
```
- Price limit moves into the gear.
- Detail rows (average price, impact, network fee) appear only after an amount is typed, collapsed into one line ("1 QUIL = 2.4230 SILT · impact 0.3% · fee ≤ 0.0188") that expands on click.
- The chart and the "How a swap works" panel come off this page. Keep a "Learn how swaps work" link.

### Trade, Advanced (market page): full screen, no page scroll
```
┌ QUIL/SILT ▾ │ Last 2.4230  ▲17.45% │ 24h high/low │ Vol │ Spread │ [Swap|Advanced] ┐
├──────────────┬─────────────────────────────────────────────┬──────────────────┤
│ Order book   │ [Candles | Line | Depth]   1h 4h 1d          │ Buy | Sell        │
│ (asks)       │                                              │ Limit | Market    │
│ ── spread ── │            CHART (wide, fills)               │ Price / Amount    │
│ (bids)       │                                              │ 25 50 75 100%     │
├──────────────┤                                              │ [ Buy QUIL ]      │
│ Trades       ├──────────────────────────────────────────────┤──────────────────┤
│ price amt age│ Open orders (n) | Order history               │ Balances          │
└──────────────┴──────────────────────────────────────────────┴──────────────────┘
```
- The chart gets the widest column, at least 50% of the width.
- Trades show the age ("9 s"), not the block number.
- The order book gets a grouping control that defaults to the price size. Depth bars stay.
- Open orders are always visible under the chart, never below the fold.

### Stake
- Top line: "Era 0 · next era in 8 h 54 m", total staked, paid to stakers per day, return now.
- The validator table works like taostats: sortable, with a checkbox column for choosing nominations.
- A sticky bar shows "3 selected · Nominate".
- "Your stake" sits on the right once connected.

### Validators, Subnets, Explorer, Account, Block, Transaction
- Follow taostats exactly: dense sortable tables, rows-per-page, pagination, a summary card then tabs on detail pages, every id linked and copyable, live rows sliding in at the top of Blocks/Transactions (one quiet highlight, no animation elsewhere).
- Subnets gains price changes, market cap, volume and a sparkline (merging what Markets shows).
- Validators: the name is the link; drop the extra View button.

## 5. Behaviour rules
1. **Loading shows skeleton rows, never "No subnets yet".** Empty states say what to do next.
2. **Sorting, filters, tabs and page number are in the URL,** so every view can be shared.
3. **Relative times** ("12 s ago") with the exact time on hover; block numbers link to the block.
4. **Long ids are shortened with a copy button,** and the full value shows on hover.
5. **Live updates change the number in place** with one brief highlight. No layout shift.
6. **Keyboard:** "/" for search, visible focus rings, Esc closes dialogs.
7. **Respect reduced-motion settings.** Contrast at least 4.5:1 for text.
8. **On phones,** every table becomes card rows. The bottom bar gets a "More" sheet, and Advanced becomes tabs (Chart / Book / Trades / Order).

## 6. Order of work (biggest visible difference first)
1. Advanced page: full-screen layout and a wide chart.
2. Swap: stripped to the StellarX card.
3. Global styling pass: accent for actions only, flat panels, mono numbers, up/down colours plus arrows, header with ≤6 items, search and a TESTNET badge.
4. Markets: one-line totals, gainers/losers sidebar, sparklines.
5. Tables everywhere: taostats conventions (sorting in the URL, rows-per-page, pagination, copyable ids, skeletons).
6. Subnets and Validators tables completed; Stake top line and selection bar.
7. Phone layouts.

**Check each step against fresh StellarX/taostats screenshots side by side,** and show Lee before/after.
