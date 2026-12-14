# siltapp v2 portal

siltapp.io becomes the trading and staking portal for Silt v2 (plan Track E). It is a window onto
Silt's own on-chain order book and staking. It has no order book of its own, holds no keys and
no funds, and every action is signed in Silt Wallet. The model is StellarX's idea: an interface to
a public on-chain market. The look is siltapp's own; no StellarX branding, assets or code.

Wireframes: open `design/index.html` in a browser (static pages, made-up numbers).
Wallet connection: `design/WALLET-DAPP-API.md` (agreed with the wallet, W3, Dec 10).

## Pages

Top navigation: **Markets · Trade · Stake · Subnets · Portfolio · Activity · Explorer** and
**Connect Silt Wallet**. On a phone: a bottom tab bar (Markets, Trade, Stake, Portfolio, More).

| Page | Shows | Signs (via `silt.submit`) | Reads |
|---|---|---|---|
| Markets | every SILT/alpha pair: subnet (glyph, ticker, netuid), last price, 24 h change, 24 h volume, spread, depth ±2%, market cap (alpha supply × price); search, favourites, sort | — | book + last price (node), 24 h stats (indexer) |
| Trade · Swap | You pay / You get, live estimate, average and best price, price impact, max-price guard, where bought alpha goes, fee | `OrderBook.place_offer` at the guard price with `on_limit: Cancel` (fills up to the guard price; anything left rests on the book as an open order with a refundable deposit) | book (node, per block) |
| Trade · Advanced | candles + volume, order book with depth bars and grouping (click a level to fill the form), order form (limit/market, buy/sell, % buttons), recent trades, depth chart, open orders / history / my trades | `place_offer` (`Rest` for limit), `update_offer`, `cancel_offer` | book, `offers_of` (node); candles, trades, history (indexer) |
| Stake | era and countdown, total staked, SILT paid a day, yearly return (network and per validator, with the launch note), validators (commission, self-stake, backing, era points, status), your stake, rewards per era | `Staking.bond`, `nominate`, `bond_extra`, `unbond` (instant for nominators), `chill`, `set_payee`, `payout_stakers` | Staking storage (node); reward history (indexer) |
| Subnets | list and subnet pages (ticker, glyph, netuid, owner, emission, alpha price, split, ticker history); register at the current burn | `SubtensorModule.register_network {hotkey}` | subnet storage (node); price (book) |
| Portfolio | SILT free/staked/in orders, alpha free/staked/in orders, value in SILT, open orders, staking summary; read-only view of any address | `stake_alpha`, `unstake_alpha`, `cancel_offer` | `System.Account`, alpha, `offers_of` (node, subscribed) |
| Activity | the account's transactions: what, details, fee, block, status (submitted / in block / final / failed) | — | indexer, plus this browser's own pending transactions from the wallet |
| Explorer | kept as today (blocks, accounts, supply, countdowns), moves to v2 reads at block 400,001 | — | existing `chain/` layer |

Rules every page follows:
- Prices are SILT per alpha, exact fractions `{n, d}` on chain; shown to 5 significant figures.
  Amounts are grains (10⁹ per token) in code, tokens on screen.
- Ticker always next to its netuid (`STOCK · SN1`). Untraded pairs show "—", never a guess.
- Fees are SILT only. A banner warns when free SILT is too low for fees.
- Every signing button shows the same status steps: waiting for approval → submitted → in block
  → final (or failed / dropped, in plain words). Toasts let you leave the page.
- Trade and the connect dialog say: "siltapp is an interface to the on-chain order book; your
  wallet signs every order."
- Unstaking says before you sign that unstaking mid-era forfeits that era's reward on the part
  unstaked. Nominators are never slashed.

## Code layout (branch `portal-v2`)

The portal is plain ES modules with no build step, like the explorer.

```
portal/index.html        app shell (nav, connect button, toasts)
portal/portal.css        portal styles on siltapp's tokens
portal/app.mjs           router and page wiring
portal/pages/*.mjs       one module per page, loaded when first opened
portal/lib/units.mjs     grains, prices {n,d}, formatting (BigInt, exact)
portal/lib/book.mjs      quotes, impact, guard price, grouping, depth (pure)
portal/wallet.mjs        Silt Wallet connection (WALLET-DAPP-API.md)
portal/data/index.mjs    data source switch: mock → v2 dev chain → mainnet
portal/data/mock.mjs     deterministic mock chain (book moves every 3 s block)
portal/data/v2.mjs       v2 reader: one WebSocket, subscriptions, runtime-API calls
portal/data/mock-wallet.mjs  a fake Silt Wallet for local work (never shipped to mainnet)
```

### Data layer

One interface, three sources. `portal/data/index.mjs` picks:
1. **v2** when `PORTAL.endpoint` is set in `chain/config.mjs` and the node answers with the
   expected genesis (the dev chain first, then testnet, then mainnet);
2. **mock** otherwise, with a "Demo data" badge in the bar so nobody mistakes it for the chain.

The v2 reader uses one WebSocket and only subscriptions, no polling:
- `chain_subscribeNewHeads` and `chain_subscribeFinalizedHeads` drive everything per block.
- Per new head, the open pair's book is re-read with `state_call OrderBookRuntimeApi_book`
  (bounded depth) and diffed in the page. If that is too heavy at bot traffic (E11), the
  dedicated node adds a custom RPC that pushes book diffs.
- Balances: `state_subscribeStorage` on `System.Account` and the alpha maps for the connected
  account.
- Trades, candles, 24 h stats, order history and activity come from the **indexer** (E9), which
  reads `OrderBook.Trade` and offer events and serves small JSON over HTTP. Until it exists those
  panels say "waiting for the indexer" (mock mode fills them).

### Wallet

`portal/wallet.mjs` implements the agreed API: find `injectedWeb3["silt-wallet"]` (wait ~1 s),
`enable`, follow `accounts.subscribe` and `subscribeNetwork`, and send every action with
`silt.submit` and an `onStatus` callback. siltapp never builds or signs a transaction itself.
The mock wallet (`?wallet=mock`, localhost only) has the same shape and walks through the
statuses, so pages are built and tested before the real build lands (W3 target Dec 12).

## Run it locally

```sh
python3 serve.py              # then open http://127.0.0.1:8794/portal/
```

- On `127.0.0.1` the portal runs on the **mock chain** with a **mock wallet** (a dashed
  "Mock Silt Wallet · local demo" popup approves or rejects). The bar shows "Demo data".
- `http://127.0.0.1:8794/portal/?node=ws://127.0.0.1:9944` reads a v2 dev node instead
  (read-only until the real Silt Wallet build with the agreed API is installed).
- Wireframes: `http://127.0.0.1:8794/design/`.
- Tests: `node --test 'portal/**/*.test.mjs'` (add `SILT_DEV_WS=ws://…` to include a live
  dev-node check). Browser walk-through: `portal/e2e/flows.mjs`.

## Status (Dec 10)

- E1 spec and wireframes: done.
- E2–E8: built on mock data and checked against the NPoS dev chain (spec 500): markets, swap,
  advanced (candles, book, form, trades, depth, my orders), stake (validators, nominate, stake,
  instant unstake, claim), subnets (list, page, register), portfolio, activity.
- Real wallet: checked with the Silt Wallet build (wallet commit 3da06b2) on a private NPoS
  dev chain: connect, limit order resting and cancelled, stake then nominate, a rejected
  request; 11/11 (`portal/e2e/real-wallet.ts`).
- Indexer (E9): built (`indexer/`, operator guide `ops/INDEXER.md`). Checked end to end on a
  dev chain with the real wallet: candles, recent trades, 24 h stats, activity with fees and
  plain words, filled-order rows, rewards; 17/17 (`portal/e2e/real-wallet.ts`). Needs an archive
  node (E10). Runs on the testnet next to its RPC node (W6).
- End to end on the testnet (E12, Dec 11): Silt Wallet 4.0.2 on the re-created testnet (no
  auto-buy), with the testnet's indexer and bot trading: faucet funding, connect, limit order
  resting and cancelled, stake then nominate, a rejected request, a swap, candles, 24 h volume,
  Activity with fees; 17/17. Tickers come from the subnet identity (`ticker=…`) until the chain
  has a ticker call. `ops/build-portal.sh` builds the portal alone for testnet.siltapp.io
  (hosting: `ops/PORTAL-TESTNET.md`, W6). Passes 17/17 again on the deployed
  https://testnet.siltapp.io/portal/ (8b31258) after three fixes found there: the indexer reads
  runtime-upgrade blocks, its queries stay fast on 60k+ bot trades, and the portal no longer
  waits forever on a stuck indexer or misses a just-final transaction in Activity.
- Waiting on: the RPC node and endpoints for mainnet (E10, with H).
- `ops/build-static.sh` (the old root site) is retired and exits with an error. The launch
  build is `ops/build-portal.sh` plus portal-next and the v1 site (decision 1 below).

## Performance (plan targets)

- Static files with compression and long caching; first screen under ~1 s on broadband. Page
  modules load on first visit; the chart library loads only on Advanced.
- Live data over WebSocket subscriptions only. Order flow shows submitted → in block (≤ 3 s) →
  final a few seconds later.
- A dedicated RPC node for siltapp, not the validator, with rate limits (E10, with Track H).
- Bots use the RPC directly; siltapp shows the same book.

## Security (E13)

- Strict CSP: scripts and styles from siltapp's own origin only; `connect-src` limited to
  siltapp's RPC node and indexer. No third-party scripts, fonts or analytics at runtime.
- No keys, seeds or passwords ever. Only connected addresses are stored (localStorage).
- The mock wallet and mock data are not served on siltapp.io mainnet.

## Decisions (Lee, Dec 10)

1. **Home page after launch:** siltapp.io opens on Markets from block 400,001; until then it
   keeps opening on the Explorer with the countdowns. **Yes.**
2. **Charts:** TradingView Lightweight Charts, vendored (Apache-2.0, credited, served from
   siltapp, loaded only on Advanced).
3. **Staking return:** shown as a **yearly figure**, live from chain data, as a simple rate (no
   compounding): (7,200 SILT a day × 365 × (1 − commission)) ÷ total staked, per validator, plus a
   network-wide figure (commission weighted by backing). Total staked is the current era's
   active backing, so the figure updates each era and falls as more SILT is staked. Next to it:
   "High at launch because Silt pays a fixed ~7,200 SILT a day to stakers while supply is still
   small — the same way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked."
   Per-era rewards show in the rewards view ("per 100 SILT staked, per era").
4. **Phones:** browse-only at launch; Silt Wallet is a desktop extension, so phones can't sign.
   **Yes.**
5. **Indexer hosting:** next to the dedicated RPC node (E9/E10; cost comes with H).
6. **No auto-buy, no on-chain TWAP, no gamma credits (Dec 10, 6:30 pm):** auto-buy is removed from
   Silt v2, so siltapp has no auto-buy settings or activity rows. Price statistics (24 h change,
   high/low, volume, candles) come only from siltapp's indexer, never from a TWAP in chain
   storage or RPC.

## Tasks

E1 this spec and the wireframes · E2 wallet connection · E3 Markets · E4 Swap · E5 Advanced ·
E6 Stake · E7 Subnets + register · E8 Portfolio + Activity · E9 indexer · E10 RPC node ·
E11 performance · E12 end-to-end on testnet · E13 security.
Cut order if late: depth chart → candles (line from recent trades) → register form (siltcli does
it).
