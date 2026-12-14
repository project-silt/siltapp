# Portal rebuild on open-source code: what we take, from where, and what we remove

Status: PLAN, sent to Lee Dec 11. No rebuild code has been written. The current portal stays live on testnet.siltapp.io and siltapp.io as the fallback.

## 1. Sources, pinned (checked on GitHub today)

| Source | Repo and pin | Licence | Stack |
|---|---|---|---|
| Talisman Portal | `TalismanSociety/talisman-web`, tag `production-2026-11-02-050301` (commit `adbe6ae`, `apps/portal` v2.2.13) | GPL-3.0 | React 19, TypeScript, Vite, TanStack Router/Query/Table, Tailwind, `@talismn/*` packages, pnpm monorepo, Cloudflare Worker (`wrangler`) |
| Taostats explorer | **Not found as an official repo.** The only copy is `sb732/bittensor-explorer-ui` at commit `679b47d` (README: "built by Taostats"; Apache-2.0; last push Apr 2024; a personal account, 0 stars, no tags) | Apache-2.0 (as declared in that copy) | React 18, TypeScript, Create React App, MUI 5, emotion, Subsquid-style GraphQL |
| StellarTerm | `stellarterm/stellarterm` commit `a9014a0` (Nov 30 2026; no releases) | Apache-2.0 (`LICENSE-2.0.txt`, package.json) | React 16.9, SCSS, webpack 5, stellar-sdk/Horizon |

## 2. Three things Lee must decide first

1. **Taostats source.** I cannot verify that `sb732/bittensor-explorer-ui` is Taostats' own code, and it is an old explorer (2024): no dTAO, alpha, holders, emission or registration screens. It still gives us the real explorer layout (blocks, extrinsics, events, accounts, subnets, validators, search). Options: (a) use it as the pinned base and say so in NOTICE; (b) ask Taostats for their source or written permission; (c) use only its look and screen structure and rewrite the code. **Decided by Lee (Dec 12): option (a), no contact with Taostats.** Use the pinned copy, keep the Apache-2.0 headers, credit Taostats in NOTICE.
2. **One framework, one build.** The three sources use three stacks (React 19 / React 18 + MUI / React 16 + SCSS). We cannot mix them in one page. Plan: one new app on **Talisman's stack** (React 19, TypeScript, Vite, TanStack Router/Query/Table, Tailwind). Explorer pages are ported to it (their logic is TanStack-friendly; MUI is dropped). StellarTerm trading components are ported from React 16 class components to React 19. This means a **build step and a bundler**, where the current portal has none. The site still deploys as static files in a release folder, built locally, with the same CSP (no inline scripts; hashed bundles).
3. **Licence.** Taking Talisman code makes the portal GPL-3.0. Apache-2.0 code (ours, StellarTerm, the explorer) can go into a GPL-3.0 work, not the other way around. Plan: `portal/` gets its own `LICENSE` (GPL-3.0) and a `NOTICE` listing Talisman, the explorer and StellarTerm with versions and their copyright lines. The indexer, site, chain code and docs stay Apache-2.0. The repo is public, so the "offer the source" duty is met by a source link in the portal footer.

## 3. Page by page

Current Silt pages are on the left. "Wire" means: replace their data layer (Talisman: Substrate/Polkadot chain list and Nova GraphQL; explorer: Subsquid GraphQL; StellarTerm: Horizon) with our RPC reader (`chain-read.mjs`, `v2.mjs`) and the indexer REST API (`/market/v1/*`). That data code is ours and is kept as plain modules.

| Silt page | Taken from | Take | Remove / replace |
|---|---|---|---|
| App shell, nav, footer, network pill, connect button | Talisman `apps/portal` `app-shell`, `_app.tsx`, `__root.tsx`, `ui` | layout, header, side nav, theme tokens, toasts, dialogs | Polkadot chain list, Talisman wallet/extension connect (replaced by Silt wallet 4.x connect from `wallet.mjs`), NFTs, admin, analytics, Cloudflare Worker/SSR |
| Portfolio (`#portfolio`) | Talisman `routes/_app/portfolio` | balance header, asset table, positions list, empty and loading states | multichain balances, fiat prices from Talisman token-rates (we show SILT and alpha only), NFTs |
| Stake / unstake / take, Validators list | Talisman `routes/_app/staking` (index, positions, providers) | staking dashboard, providers table, positions, stake dialog flow | nomination pools, liquid staking, DeFi providers; wired to our `addStake` / `removeStake` / hotkeys |
| Validator detail | Explorer `screens/validator.tsx` + Talisman staking provider card | account header, stake chart, delegators | Subsquid queries |
| Home (explorer), search | Explorer `screens/home.tsx`, `SearchInput`, `Header` | stat tiles, latest blocks and extrinsics tables, search | its network switcher and Rollbar; keep our plain-language wording and tooltips (UX-PASS §9) |
| Block, Transaction, Event | Explorer `screens/block.tsx`, `extrinsic.tsx`, `event.tsx` + `DataViewer`, `InfoTable` | detail layouts, collapsible JSON/parsed data, copy buttons | GraphQL; wire to RPC block reads and indexer |
| Account / Activity | Explorer `screens/account.tsx` + `components/account`, `transfers`, `balances` | account header, balances, transfers table with filters | extrinsic-only views we lack data for; add our Received rows |
| Subnets, Subnet detail (Market, Miners and validators, Emission, Settings, Holders, Register) | Explorer `screens/subnets.tsx`, `subnet.tsx` + `components/subnets` | subnet table, subnet header, neuron table pattern | its pre-dTAO model; our registration-cost strip, emission split, holders and settings tabs are re-built in the new framework |
| SILT rich list, Network charts and staking calculator | Explorer `DonutChart`, `PieChart`, `ItemsTable`, `TablePagination` + Talisman Tailwind tables | tables, pagination, donut | the explorer has no network/metrics page: the five charts and calculator are ported from our current code |
| Markets list | StellarTerm `components/Markets` | markets table | Stellar asset directory and federation |
| Swap | StellarTerm `components/Swap` + Talisman `transport/swap.tsx` layout | swap card, route, slippage and preview | Stellar paths and Horizon; wire to the `OrderBook` pallet, alpha/SILT pairs |
| Advanced trading (trade, depth, offers) | StellarTerm `components/Exchange` (`DepthChart`, `LightweightChart`, `OfferTables`, `ManageOffers`, `MarketsHistory`, `OfferMakers`) | order book tables, depth chart, candles, my offers, trade history | Stellar-specific offer/liquidity-pool code; wire to `OrderBook.place/cancel` and indexer trades |
| Faucet and Register-subnet screens | None (Silt-only) | rebuilt with Talisman form/dialog components | n/a |

Removed everywhere: crowdloans, NFTs, DeFi/bridge (transport), multichain, Polkadot/Kusama chain data, third-party trackers and error-reporting, CRA, MUI, the Cloudflare Worker.

Kept from the current portal (our code, ported not rewritten): `chain-read`, `v2`, `scale`, `meta`, address/vector tests, wallet signing, indexer client, `explain` error text, plain-language copy, hash-route deep links, and the E2E flows as the acceptance test.

## 4. Order of work and checkpoints

1. Shell and design tokens, connect, network pill, deploy pipeline (build to a release folder, CSP check): Dec 12.
2. Explorer pages (Home, Block, Tx, Account, Subnets): Dec 12-14, each reviewed by W8 with real testnet data and states: loading, empty, error, long numbers, phone.
3. Portfolio, Stake, Validators, Network: Dec 14-15.
4. Markets, Swap, Advanced: Dec 15-16.
5. E12 and W7 on the rebuilt portal on testnet: Dec 16-17.
6. **Dec 17 decision:** ships at launch only if it passes E12 and W7's check; otherwise launch on the current portal and switch after.

Honest risk: the three bases are written for other chains, and the rebuild is a port into one new framework, with trading the heaviest part (React 16 to 19, Stellar data model). Expect the explorer and portfolio to be ready for review first and Advanced trading last. The fallback is the reason the current portal stays untouched.

Each evening: before/after screenshots for Lee. Each page: W8 review before it counts as done.

## 5. Open questions I need answered before coding

- Taostats source: option (a), (b) or (c) above?
- OK to introduce a build step and a bundler (Vite) for the portal?
- Where does the rebuild live while it is in progress: a new folder `portal-next/` on the same branch, served on a separate testnet path, so the current portal is never touched? (My recommendation.)
