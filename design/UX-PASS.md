# siltapp UI/UX pass (Dec 11–19)

Goal: someone used to StellarX (trading) or taostats (explorer, staking, validators, subnets) feels at
home in siltapp, and siltapp matches taostats' standard across the board, on mainnet and testnet.
Changes go in the shared portal code. Silt's own look; nothing copied from either site's branding.

## 1. What the benchmarks do well

**StellarX (trading)**
- Markets: one dense table (pair, price, 24 h change, 24 h volume), star to favourite, quote-asset
  tabs, search, top gainers and losers beside it. Click a row to trade.
- Simple mode is "Swap": from, to (estimated), one button. Nothing else on screen.
- Advanced mode is the market page: order book with running totals and the spread on the left,
  candles / line / depth in the middle, market history (price, amount, seconds ago) under the book,
  the pair's volume, price and 24 h change in a strip on top, the order form beside it once connected.
- Live: trades tick in with "9s" ages; nothing needs a reload.

**taostats (everything else)**
- One search box for anything on the chain (block, hash, account, subnet, validator).
- Top navigation by subject (Subnets, Blockchain, Validators), each a dense sortable table with a
  rows-per-page control, then a detail page per item with tabs.
- Blockchain: blocks (height, spec version, hash, events, extrinsics, time, auto-refresh), transfers,
  extrinsics, events, accounts. Block page: extrinsics and events tabs.
- Account page: balance with a free / staked breakdown, public key, first seen, then tabs for
  balances (stake per validator), transactions, transfers, extrinsics.
- Validators: rank, name or address, share of stake, nominators, 24 h change, total weight; validator
  page with staked, rewards, nominators and extrinsics tabs.
- Subnets: price, 1 h / 1 d / 1 w changes, market cap, volume, emission, a 7-day sparkline; subnet
  page with chart, buy / sell box, transactions and holders.
- Yield: stake totals and returns per validator, with a calculator.
- Live counters in the header; addresses shortened with copy; every id is a link.

**Doesn't apply to Silt:** USD prices and fiat on-ramps (no USD market yet), AMM pools, root vs alpha
stake, metagraph / weights / miner stats (Silt subnets aren't Bittensor's), tax reports, paid plans,
sign-in, the TAO-specific "eTao split".

## 2. New-user walkthrough (testnet.siltapp.io, Dec 11)

Install wallet → connect → test SILT → stake → swap (Simple) → limit order and cancel (Advanced) →
rewards → look up an account, a block, a validator → browse subnets. Screenshots:
`scratchpad/ux/before/` (desktop and phone) and the E12 run.

## 3. Friction and gaps, ranked by impact on a first-time user

| # | Where | Problem | Benchmark |
| - | ----- | ------- | --------- |
| 1 | Connect | No wallet installed: the dialog says "Open Silt Wallet" and then only "isn't installed". No link to get it. | both: connect explains and links |
| 2 | Testnet | No way to find test SILT: no faucet link anywhere; a new account sees 0 and stops. | — |
| 3 | Explorer | "Explorer" leads back to the portal (testnet) or to the old chain's explorer (mainnet). No block, transaction or account pages for v2, no search. A user can't look up anything. | taostats' core |
| 4 | Search | No global search; Markets search only filters pairs. | taostats |
| 5 | Validators | Only a table inside Stake; no validator page (nominators, commission, points and rewards history). Validators show as "Unnamed". | taostats Validators |
| 6 | Subnets | No subnet page; emission "—"; rows don't open anything. | taostats subnet page |
| 7 | Words | "Max price (guard)", "Deposit (refunded)", "Bought alpha: staked to your auto-stake validator, else free", "alpha in circulation", "era points", a 262,800 % yearly return without context in the stat itself. | plain labels + tooltips |
| 8 | Advanced | Open orders and history sit below the fold; after placing an order nothing on screen points to it except the book's •. | StellarX keeps orders in view |
| 9 | Feedback | Toasts only; the swap and stake forms don't show the result in place ("You got 0.0054 ORCA"). Empty states don't say what to do next. | both |
| 10 | Markets | No 7-day sparkline, no top gainers / losers, no sort on every column. | both |
| 11 | Mobile | Browse-only by decision; the block / finality status and most columns drop; explorer pages will need card layouts. | taostats is usable on a phone |
| 12 | Account | Portfolio's "view any address" is hidden behind a button; no first-seen, no public key, no shareable URL per account. | taostats account page |

## 4. Plan (order, rough size)

1. **Onboarding** (S): install link (one `STORE_URL` setting; GitHub releases until the store listing),
   testnet faucet built into the page ("Get test SILT"), empty states that say the next step. 
2. **Explorer and search** (L): header search (block number or hash, transaction hash, address,
   subnet, ticker, validator); Blocks (live), Block page (extrinsics and events in plain words),
   Transaction page, Account page (balances, stake, orders, activity; shareable URL). Indexer: a
   lookup from transaction hash to block. The Explorer link goes here.
3. **Validators** (M): Validators page and validator page (nominators, commission, self-stake,
   points and rewards per era), linked from Stake and search.
4. **Subnets** (M): subnet page (price chart, book summary, owner, identity, emission, recent trades,
   Trade button); rows link to it.
5. **Plain words** (S): relabel the jargon, short explanations on hover, stat context.
6. **Trading polish** (S–M): Advanced keeps open orders in view with a tab bar; results shown in
   place after a swap, order or stake; Markets sparklines, gainers / losers, sortable columns.
7. **Mobile** (M): status in the header, card layouts for the new pages, check every page at 390 px.

Each batch: unit and mock checks, the E12 run, before / after screenshots, a commit, a report.

## 5. Progress

- Batch 1, onboarding: done (48b9144, live on testnet.siltapp.io). Install steps up front; testnet
  "Get 10 test SILT" claims in the page (checked live: 0 → 10 SILT) and then points to the next step.
- Batch 2, explorer and search: done. Explorer (live blocks and transactions, issuance, staked),
  block, transaction and account pages; search in the header and on Explorer. Block and
  transaction decoding moved to `portal/lib` (shared with the indexer); the indexer answers
  `/v1/tx/{hash}`. Plain words for batches, root calls (runtime upgrade), block time and transfers.
- Batch 3, validators: done. Validators page (rank, status, share, backing, self-stake, commission,
  era points, yearly return; sortable; rows open the validator), validator page (identity from
  Subtensor's IdentitiesV2, nominators with their stake, era points for 14 eras, rewards paid,
  Nominate → Stake with it selected). Unnamed validators show their short address, as taostats
  does. The header fits from 900 px up (search hides below 1380 px; status becomes a dot).
- Batch 4, subnets: done. The subnet page (it existed but rows didn't look clickable) now has live
  market figures, a 1 d / 7 d / 30 d price line, order book summary, recent trades, owner and
  registration links, and alpha emission read from chain (SubnetAlphaOutEmission). Subnet names on
  Markets and Subnets link to it; `#subnet/N` and search by ticker or name land there.
- Batch 5, plain words: done. Swap: "Price limit", "Highest price you pay" / "Lowest price you
  accept" (was "Max/Min price (guard)"), "Goes to: your account" (was "staked to your auto-stake
  validator, else free"); Advanced: "Order deposit … returned" (was "Deposit (refunded)"); Stake:
  "Yearly return now". Jargon that stays (price impact, era points, depth) explains itself on
  hover (dotted underline).
- Batch 6, trading polish: done. Swap, Advanced (place, change, cancel) and Stake show each
  transaction's outcome in place beside the form ("Sold 100 VEC for 1.83 SILT · block · View
  transaction"), as well as the toast. Markets gains a 7-day price line per pair and a movers
  strip (biggest gain, biggest drop, most traded). Columns were already sortable; Advanced already
  had open orders and history in tabs. Sparklines fetch per market, lazily, 4 at a time, cached
  5 min; a single batch endpoint belongs with E11 if mainnet has many subnets.


## 6. Sweep of Dec 11, 12:20 (Lee's list), ranked and folded into batches 6–7

Lee's sweep of the live testnet at 1280 px and 375 px, against this plan. "S" numbers are this
section's ranks; "#" is the sweep's own number. Done in this order; batch 7 (phones) absorbs the
phone items.

| S | # | Item | Size | Where |
|---|---|------|------|-------|
| 1 | 4 | Text too small (tables 12.5–13 px). Use about 14 px, as taostats does. | S | all pages |
| 2 | 16 | Phone bottom bar: Validators, Activity, Explorer unreachable. Add "More". | S | batch 7 |
| 3 | 17 | Phone tables scroll sideways with cut-off columns. Card rows. | M | batch 7 |
| 4 | 18 | Phone header: block counter cut off; Connect takes half the bar. Short "Connect". | S | batch 7 |
| 5 | 3 | Markets shows "Pairs 0 · No subnets yet" while loading. Loading state. | S | Markets |
| 6 | 6 | Network is small grey text. A clear TESTNET badge, as in the wallet. | S | header |
| 7 | 5 | Header search hides below 1380 px (most laptops). Keep a search icon. | S | header |
| 8 | 8 | Advanced: chart squeezed into a narrow column, top candles clipped. Wide middle. | M | Advanced |
| 9 | 19, 11 | Big mono numbers wrap ("0 · 8 h 53 m / left"); split Era into "Era 0" and "Next era in 8 h 54 m". | S | Stake, Validators |
| 10 | 12 | Validators: name link and a View button on every row. Keep one. | S | Validators |
| 11 | 14 | "Alpha emission / day" reads like SILT. Say alpha; explain on hover. | S | Subnets |
| 12 | 15 | Subnets table lacks price change, volume, market cap, sparkline. | S | Subnets |
| 13 | 13 | SN1 shows with no ticker, owner or price (testnet only). Explain or hide. | S | Subnets |
| 14 | 9 | Advanced recent trades show block. Show age ("9 s ago"), block on hover. | S | Advanced |
| 15 | 10 | Order book defaults to 5 decimals at "exact". Default grouping to fit the price. | S | Advanced |
| 16 | 7 | Footer has no X or GitHub links. Check the docs window's footer task covers the portal. | S | footer |
| 17 | 2 | Install link → Chrome Web Store, but only once wallet 4.0.3 is out (Lee will say). Built behind a switch, off. | S | connect dialog |
| — | 1 | Batches 4 and 5 not deployed. Lee: deploy each batch as it lands (asked W6, 825f9be). | — | ops |
- S1, text size: done. Body cells were already 14 px; the 12.5–12.8 px text around them (column
  headers, subnet sub-labels, stat labels, book and trades tables, form labels, chips) is now
  13–14 px.
- Batch 7, phones (with sweep S2, S3, S4, S6, S9, S10): done. Bottom bar gains "More"
  (Validators, Activity, Explorer, Docs). Every table built with ui.table becomes card rows under
  640 px (a title line, then labelled values; less useful columns hidden), so nothing scrolls
  sideways. Phone header: a short "Connect", a TESTNET badge and a live dot (no cut-off counter).
  The TESTNET badge also shows on desktop. Era card reads "Era 0 / Next era in 8 h 44 m"; big
  numbers no longer wrap mid-value. Validators rows lose the extra View button (the name and the
  row open the page). Walkthrough's phone step checks More, cards and no sideways scroll.
- Sweep S5, S7, S8, S11–S17: done.
  S5: Markets shows "Loading markets…" with placeholder stats, not "Pairs 0 · No subnets yet".
  S7: below 1380 px the header search is a magnifier that opens the box over the nav (phones too).
  S8: Advanced puts the chart in the wide middle (book and trades left, form right, as StellarX);
  the price axis shows about five significant figures, not six decimals.
  S11–S13: Subnets table gains 24 h change, 7 d line, 24 h volume, market cap; emission is
  labelled "(alpha)" and explained; SN1 reads "made with the chain · no market yet".
  S14: recent trades show age ("1 m ago"), block on hover. S15: book groups to four significant
  figures by default (0.001 at a price of 1.8). S16: footer links GitHub, X and siltnetwork.org.
  S17: config.mjs WALLET_IN_STORE switches the install link to the Chrome Web Store; it is off
  until Lee says Silt Wallet 4.0.3 is published.

## 7. Building to design/BENCHMARK-SPEC.md (Lee, Dec 11), in its §6 order
- Step 1, Advanced full screen: done. On desktop (≥1181 × 680 px) the market page fills the
  window with no page scroll: book and trades left, chart in the wide middle (≥55% at 1440 px)
  with open orders under it, form and a new Balances panel right. Big last price in the top
  strip; Candles / Line / Depth; the book shows as many levels as fit, spread always in view.
  Narrower screens keep the stacked layout. (Also: the phone pair picker no longer clips.)
- Step 2, Swap as the StellarX card: done. One centred card: You pay, flip, You get, one button.
  Price limit sits behind a gear. Details appear only after an amount is typed, as one line
  ("1 ORCA = 1.8707 SILT · impact 0.44% · fee ≤ 0.0188 SILT") that expands to the full rows.
  The chart and the "How a swap works" panel are gone; "Learn how swaps work" folds out below.
- Step 3, global styling: done. Up is teal and down amber everywhere (book, chart, changes,
  buy/sell), and every price change carries ▲/▼ (ui.change()). Panels are flat (no shadow, no
  tinted page gradient). Mint is now the primary button and the active nav item only: notices,
  banners, chips, glyphs, tabs, results and table links are neutral (table links plain text,
  underlined on hover). One monospace stack for every number, tabular digits. Panel titles and
  column heads are small and muted. Header: six items (Markets, Trade, Stake, Validators,
  Subnets, Explorer); Portfolio and Activity moved to the account menu (and the phone bar / More
  sheet); search visible from 1024 px, "/" focuses it; a solid TESTNET badge; status is "● #18,542"
  with latest, final and age on hover.
- Step 4, Markets: done. The four stat cards became one line under the title ("13 pairs ·
  31,234 SILT volume 24 h · 67,286 trades"). A filter bar (All / ★ Starred / New, search) sits
  over the table; Top gainers and Top losers sit beside it (StellarX's layout). Two-line cells:
  "QUIL / SILT" over "SN12 · QUIL test subnet" (links to the subnet); price over its spread
  (depth on hover). 7-day line per row. A row opens the market page (Advanced). "New" = registered
  in the last 7 days.
- Step 5, table conventions: done, in the shared ui.table so every list gets them. A table with
  an id keeps its sort and page in the URL (e.g. #validators?va.s=commission&va.d=-1, survives
  reload, shareable); lists over 25 rows page with "Showing 26–50 of 223", Rows 25/50/100 and
  Prev/Next; skeleton rows while loading. Addresses and hashes are shortened with the full value
  on hover and a copy button beside them. Times read "12 s ago" with the exact UTC time on hover.
  Ids on: Markets, Subnets, Validators, Stake, validator nominators/eras/rewards, Activity,
  Account history (no longer capped at 25), block transactions/events, tx events, order history.
- Step 6, Subnets / Validators / Stake: done. Subnets: 1 h, 24 h and 7 d change (▲/▼), the 7-day
  line, volume, market cap and emission in each row; owner is a copyable id; Owner and 1 h hide
  below 1360 px so nothing scrolls sideways. Validators and Stake: a Nominators column (counted
  for active validators, from the era's exposure; "—" with an explanation for waiting ones), and
  every Stake column sorts. Stake's four cards became one line ("Era 0 · next era in 8 h 14 m ·
  1,000.00 SILT staked · ≈ 7,200 SILT a day to stakers · return now ≈ 262,800%"); a selection
  bar ("2 selected · Clear · Nominate") sticks to the bottom of the screen while picking.
- Step 7, phones: done. Advanced becomes tabs (Chart / Book / Trades / Order) under 900 px; all
  10 main pages fit at 375 px with no sideways scroll; card cells stack the label over the value;
  the header fits from 320 px (wordmark gives way to the logo, smaller badge and Connect).
- Palette (Lee, Dec 11, replaces §3's mint): the landing page's and Silt Wallet 4.1's colours,
  copied from the wallet's styles: bg #171D18, panels #252E24, raised #2E382C, lines #465041,
  text #EFF2E4 / #C1CBBB, actions in logo yellow #D9E6A4 with dark text (#192019), highlights and
  the TESTNET badge in gold #EFD093, up teal #5FD0BE, down coral #FF8A7A (always with ▲/▼). The
  portal is now dark only, like the wallet and the landing page.
- Silt addresses (ADDRESS-WORDING.md, Dec 11): portal/lib/address.mjs reads and writes `silt_…`
  (checked against Silt Wallet 4.1's core) and `5…`. Other people's addresses show `silt_…` when
  the chain holds the account's key (HashedAccounts), otherwise `5…`, shortened with copy and the
  full value on hover; v1 accounts (key algorithm 11) carry a "v1 account" label. Search and the
  Portfolio box take either form; tao_, other SS58 prefixes, raw hex and 0x… are refused, never
  converted. The subnet owner field follows the sending rules (✓ Silt account; stop screen with a
  required tick and Go back as default; typo message). The alpha-stake validator field checks the
  address and marks known ones without the stop screen (a stake isn't a send). "hotkey" and
  "v1 legacy" are gone from the screens.

## 8. What taostats shows that we didn't (Lee, Dec 11; due Monday Dec 14)
All data is read from the chain's own storage through the runtime metadata (portal/data/chain-read.mjs);
history (split changes, daily totals) comes from the indexer.
- 1) Registration cost: Subnets header and Register page show the exact cost now, the fall per block
  and per hour, when it reaches the 1 SILT floor, and the price after the next registration (runtime
  formula max(2 × paid − paid × elapsed ÷ interval, floor)). A "Reg. cost" column shows each subnet's
  miner/validator registration burn.
- 2) Subnet page tabs: Miners & validators (UID, hotkey, stake, trust, incentive, dividends, emission,
  last active), Settings (tempo, max UIDs, immunity, commit-reveal, weights rate limit and more).
  "Trust" is V-trust for validators and consensus for miners: Silt's runtime has no single trust figure.
- 3) Emission tab: on/off, owner cut, the real split (replaces a hard-coded one), pending payouts,
  next payout, history of split changes (indexer).
- 4) Validators on a subnet: delegated stake (total less the owner's own), take, child keys, and a
  Stake button that opens the alpha stake form for that validator.
- 5) Holders tab per subnet (staked + free alpha); SILT rich list (below).
- 5) Explorer gains a tab strip: Overview · Rich list · Network. The rich list shows each account's free and
  locked SILT and its share of everything issued. Per-subnet alpha holders are on the subnet's Holders tab.
- 6) Network page: supply, total staked, staking return (a year's reward at today's daily reward ÷ staked,
  before commission), transactions a day and active accounts a day, plus a staking calculator.
  History needs the indexer: it now records per-day transaction/account counts, hourly supply and
  staked samples (/v1/network) and subnet emission-split changes (/v1/subnet/N/changes). The indexer
  needs a new image from W6 and fills in from the day it starts (re-index from block 1 for full history).

## 9. Plain-language pass (Lee, Dec 11)
Both sites must make sense to a newcomer. Portal: Explorer tiles are Latest block (with how long ago), Confirmed,
Time per block, SILT issued, Staked, each with a one-line tooltip; "final/finalized" shows as "Confirmed", and a
block not yet confirmed says how many blocks to go. Stake says "Stake your SILT behind validators" and "Reward
period" (the chain's "era"). Block numbers carry an approximate date where it helps (subnet registered, next
subnet allowed). Search and lookup say "Silt address" (ADDRESS-WORDING.md). Technical terms (hotkey, trust,
consensus) stay on detail pages, with tooltips. The siltapp.io changes (tiles, "Confirmed", the "What happens on
Dec 19" notice, plain milestone and v2 copy, "Practice demo" link) are in draft PR #7, not deployed.
