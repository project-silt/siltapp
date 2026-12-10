# Siltapp

**Mainnet explorer.** Follow live proof-of-work blocks, check mining rewards and look up SILT balances. The explorer reports mined and finalized heights separately. Subnet registration hasn’t launched on mainnet yet. [Explore mainnet](https://siltapp.io/#explorer)

**Localnet demos.** Follow Stocktensor’s forecast through its payout in test STOCK, or preview swaps against the recorded VEC and SCI order books. These are two separate test runs. [Stocktensor replay](https://localnet.siltapp.io/#subnets/recorded/SN1) · [Trading simulation](https://localnet.siltapp.io/#trade)

Open **Accounts** to browse addresses with a free SILT balance at the displayed block, or select an address to see its balance and activity. The appearance control supports Light, Dark and System.

Focus the search field or press `/` for lookup examples. A number such as `64` offers both block 64 and subnet 64. Enter opens the block by default. Type `SN64` to open the subnet by ID or `ticker SN64` to look up that exact registered symbol. The search also accepts a Silt address, a full block or extrinsic hash, or a transaction ID. Open a block to see its mining payout and account transaction receipts. Select the payout account to see how much SILT it has mined, how much awaits maturity and the block at which its next reward unlocks. **Accounts** also accepts a 32-byte hex account ID. Filter activity to **Transactions** to find transfers among frequent mining rewards. A receipt links to its block, signer and transfer participants.

**Accounts** opens with every funded wallet ranked by free SILT balance at one block, largest first. Select the balance heading to reverse the order. Each wallet’s share is its percentage of the total free balance in that list. Open an address for its other balances and activity. **Refresh** reads a new snapshot.

Balances come from the observer at the displayed block. Account activity covers the canonical blocks the history service has indexed. Compare **History through** with the observer height when looking for a recent transaction. During proof of work a different branch can replace a mined block. The original block link keeps its hash and can show an orphaned inclusion. The current account history excludes it. Use **Refresh history** to start at the latest indexed block.

Try it with [Silt block 1](https://siltapp.io/#explorer/1). Open its payout address to see the miner’s history. [History API](history/README.md) · [Run the index](ops/HISTORY.md)

## Countdowns and Silt v2

The explorer shows the latest block, average block time, active miners and their share of recent blocks, recent blocks with miner and transaction count, and SILT mined out of the 100,000 SILT that mining issues. Two countdowns estimate when the chain reaches the next milestones, using the average block time over the last day.

* **Block 300,000.** The chain installs the v47 rules. Nodes on v46 or older stop following it.
* **Block 400,000.** The last mined block, after about 100,000 SILT. From block 400,001, Silt v2, a fork of Bittensor’s Subtensor, takes over with nominated proof of stake, modeled closely on Polkadot’s current staking. Chain validators run nodes and bond SILT, and anyone can nominate them with their SILT. Nominators can’t be slashed and unstake instantly; a chain validator’s own stake is slashed for double-signing. Elections pick the chain validator set. New SILT, 0.25 per block, goes to the chain validators and nominators, paid per 24-hour era and shared by stake after each chain validator’s commission. v2 starts with one chain validator, run by the founder; more are added after multi-validator testing, target early January. Siltapp shows the validator count and total staked once v2 serves them. [Silt v2 consensus](https://siltnetwork.org/docs/silt-consensus.html) · [SILT supply](https://siltnetwork.org/docs/tokenomics.html)

All chain reads go through [`chain/`](chain/). `chain/legacy.mjs` reads the proof-of-work chain and its history index. `chain/v2.mjs` reads the Subtensor-based v2 chain: block producers come from Silt slot digests and supply from `Balances.TotalIssuance`. Staking totals come from Polkadot’s standard storage: the validator count from `Session.Validators` and total staked from `Staking.ErasTotalStake` for `Staking.CurrentEra`. Until the chain serves them, the page says “Staking totals being built”. No seat counts are read or shown. To switch the site to v2, set `V2.endpoint` and the signed `V2.genesis` in [`chain/config.mjs`](chain/config.mjs) and release. Siltapp keeps reading the proof-of-work chain until the v2 observer answers with that genesis, then moves every read to v2. Account, subnet and market pages report that they aren’t available on v2 yet until their v2 readers land.

The history index serves `/history/v1/overview?blocks=N` (recent blocks, miner counts over the last N blocks). Until the index is updated, the explorer falls back to reading the last 60 blocks one by one.

## Follow a subnet

Open **Subnets** on mainnet to browse registered subnet IDs and tickers. Localnet opens the Stocktensor and QUIET recordings. Open **Trade** to compare pairs, available quantities and reference prices. A mainnet link such as `#subnets/SN1` identifies the subnet by number. Subnet registration hasn’t launched on mainnet yet. The [Stocktensor localnet replay](https://localnet.siltapp.io/#subnets/recorded/SN1) shows the forecasts, grades and payouts from a completed test on a separate chain. SN1 is its number on that test chain.

The Stocktensor walkthrough lets you choose a forecast horizon, compare the signed NVIDIA forecast with the simulated price feed, and follow the on-chain payout. Open the full recording for the validator’s published weights and settlement receipts. Compare the miner’s position, the validator’s position and commission, the staker’s redeemable alpha, and the owner’s free balance at the settlement block and its parent. The page identifies the network and the block used for the amounts. A subnet can keep its underlying work off-chain. Its published grades and epoch payments remain distinct pieces of evidence.

## Trade alpha

To try this during mainnet mining, open **Trade** on the localnet demo and choose a recorded pair. From the pair, select **Terminal** to inspect the full order book. Prices are SILT per whole alpha. Quantities are in that subnet’s alpha. On the localnet recording, **Try a guided trade** compares a small purchase, a purchase that uses two price levels, and a sale of the same quantity. Each step updates the swap form with the quote from recorded orders.

* **Swap** quotes a purchase against funded asks, from the cheapest upward. Enter the amount to see the estimated cost, maximum price and network fee. A purchase must fill its entire quantity. A market sale walks funded bids and protects the lowest acceptable price.
* **Terminal** shows cumulative depth and the individual price levels on each side. Choose **Bid** or **Ask** to preview a limit order. On a chain with active markets, submitting the signed order reserves SILT for a bid or alpha for an ask. Other traders can fill it, and the owner can cancel the unfilled portion.
* Once mainnet has a funded market, **Save order for wallet** downloads an unsigned ticket from a fresh live quote. The localnet demo shows **Preview only**. In Silt Wallet 3.7.7, enter a market buy, limit bid or limit ask manually and review the wallet’s quote before signing. [Signed wallet release](https://github.com/project-silt/wallet/releases/tag/v3.7.7)

The depth chart measures outstanding funded orders at one block. Executed volume and historical prices require an index of fills. The viewer makes no historical-price or volume estimates from resting orders.

## Open the app locally

From this repository, run:

```sh
python3 serve.py
```

Open **http://127.0.0.1:8794/**. The local server opens the Silt Localnet demo home. You may pass a different saved export with `--snapshot path/to/file.json`. Mainnet RPC reads require a host origin accepted by the public observer. The [Silt Localnet demo](https://localnet.siltapp.io/) plays two separate recorded test runs. Open **Trading simulation** for a read-only quote or **Stocktensor subnet** for the work and payout recording. VEC and SCI were exported from the same finalized localnet block. **Explorer → Data source** identifies the genesis, block and original record. The recorded books can be used to practice pricing and sizing orders. [Recorded market evidence](https://github.com/project-silt/silt/blob/ea35fd27dfb1fecf54b4baabf96f60da111b71f2/tools/market-ui/verified-depth.json)

For an offline HTML copy, put esbuild on PATH and run:

```sh
python3 offline.py dist/Siltapp.html
```

The resulting file opens at the localnet demo home. To inspect another snapshot, open **Explorer → Data source → Open snapshot** and select its JSON file. The bundled [snapshot.json](snapshot.json) contains the recorded VEC and SCI books at localnet block 120.

### Export a snapshot from an observer

Run the following commands from the root of the [public Silt chain checkout](https://github.com/project-silt/silt). Use Python 3.9 or later with TLS 1.3 support for the public HTTPS endpoint, and put the matching native `silt-wallet` codec on your PATH (or pass its path with `--wallet`). Set `SILT_RPC` to the observer and `SILT_GENESIS` to the expected block-zero hash from the verified release for that chain. [Mainnet endpoint, genesis and release verification](https://siltnetwork.org/docs/join.html)

```sh
python3 tools/siltapp/exporter.py --rpc "$SILT_RPC" --genesis "$SILT_GENESIS" --output silt-observer.json
```

The exporter checks genesis and reads the order books at one finalized block. A mainnet export during the mining phase can therefore show height zero and no markets while the live explorer shows new mined blocks. To reproduce the shipped demo snapshot from the checked-in rehearsal data, run this command.

```sh
python3 tools/siltapp/exporter.py --recorded --output silt-recorded.json
```

Open either output in Siltapp to preview its contents. Large books can have partial depth. Use the live mainnet explorer for current public balances. [Exporter source](https://github.com/project-silt/silt/blob/main/tools/siltapp/exporter.py)

## Host Siltapp

The same static release serves two origins. On [Siltapp mainnet](https://siltapp.io/), blocks, balances and markets come from the public observer and indexer. [Silt Localnet](https://localnet.siltapp.io/) reads the saved test recordings. [DigitalOcean setup and cutover](ops/DIGITALOCEAN.md)

## Acknowledgments

Taostats inspired the way blocks, accounts and subnets link together. StellarX inspired the progression from a simple trade to an order-book terminal. Siltapp reads Silt’s native funded order books. [Taostats](https://taostats.io/) · [StellarX](https://www.stellarx.com/) · [Silt Alpha Market guide](https://siltnetwork.org/docs/alpha-markets.html)

Run the local tests with `node --test *.test.mjs`. Legacy GitHub Pages app links redirect to the localnet demo. Loopback opens the demo locally. The mainnet observer accepts browser reads from `https://siltapp.io`.
