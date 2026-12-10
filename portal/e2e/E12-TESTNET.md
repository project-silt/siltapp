# E12: siltapp end to end on the testnet (Dec 14–16)

Being built: the testnet (B4) is not live yet. This is the run to do once it is. Testnet SILT has no
value; use a wallet made for the test, never a mainnet account.

## Before

1. From the testnet owner: the WSS endpoint, the genesis hash, the faucet, and the indexer URL
   (`https://…/market`, on an archive node: `ops/INDEXER.md`).
2. Fill `NETWORKS.testnet` in `portal/config.mjs` (endpoint, genesis, indexer). Until
   `testnet.siltapp.io` is served, test locally:
   `python3 serve.py`, then
   `http://127.0.0.1:8794/portal/?node=wss://<endpoint>&indexer=https://<indexer>`.
3. Silt Wallet build with the dApp API (wallet `v2-silt-only`, ≥ 3da06b2), Settings → Network →
   the testnet. Create a test account; get SILT from the faucet.

## Run (by hand, with screenshots)

| # | Step | Pass when |
| --- | --- | --- |
| 1 | Open the portal; bar shows the testnet, block and finality moving | no wrong-network banner |
| 2 | Connect Silt Wallet | account and balance shown; the wallet showed "Connect a site" for this origin |
| 3 | Markets | every subnet listed; bot books give spread and depth; 24 h volume from the indexer |
| 4 | Swap: buy alpha for 1 SILT | review in the wallet matches the page; "up to" fee matches; bought amount within the max price; final in a few seconds |
| 5 | Swap back: sell that alpha | as above |
| 6 | Advanced: limit buy below the book; edit it; cancel it | appears in Open orders with the dot in the book; edit and cancel reflect within a block |
| 7 | Advanced: candles, depth chart, recent trades | candles move with bot trades; no console errors |
| 8 | Stake 50 SILT and nominate the validator (two requests) | Your stake and nominations shown; yearly return shown with the note |
| 9 | Unstake 10 SILT mid-era | free at once; the forfeit warning shown before signing |
| 10 | Auto-buy: plan one subnet 10%, save; turn off | plan shown on chain; "off" after an empty plan |
| 11 | Subnets: open a subnet; registration cost shown | cost matches `get_network_registration_cost` |
| 12 | Portfolio: SILT, alpha, orders, staking; another address read-only | values add up |
| 13 | Activity | every step above once, with fee, block and final; filled orders listed |
| 14 | Reject one request in the wallet | "Not sent", nothing on chain |
| 15 | Phone (390 px): browse Markets, Trade, Stake | readable; no signing offered beyond "Connect" |

## Load (with B5 bots on)

Watch the page for 10 minutes on Advanced and Markets: block and book keep up with the chain, memory
in the tab stays flat, and the node sees one WebSocket per tab (E11 measures this properly).

## Report

Pass/fail per row, screenshots, and anything that differs from the wallet's review screen, by task
ID (E12). Fixes go to the portal branch; wallet issues to W3.
