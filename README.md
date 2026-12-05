# Siltapp

Siltapp brings the Silt block explorer, account lookup, subnet directory and Alpha Market into one browser tab. The explorer shows the latest mined block during PoW and the separately reported finalized height.

Open **Accounts** to browse addresses with a free SILT balance at the displayed block, or select an address to see its balance and activity. The appearance control supports Light, Dark and System.

Focus the search field or press `/` for lookup examples. A number such as `64` offers both block 64 and subnet 64. Enter opens the block by default. Type `SN64` to open the subnet by ID or `ticker SN64` to look up that exact registered symbol. The search also accepts a Silt address, a full block or extrinsic hash, or a transaction ID. Open a block to see its mining payout and account transaction receipts. Select the payout account to see how much SILT it has mined, how much awaits maturity and the block at which its next reward unlocks. **Accounts** also accepts a 32-byte hex account ID. Filter activity to **Transactions** to find transfers among frequent mining rewards. A receipt links to its block, signer and transfer participants.

**Accounts** opens with every funded wallet ranked by free SILT balance at one block, largest first. Select the balance heading to reverse the order. Each wallet’s share is its percentage of the total free balance in that list. Open an address for its other balances and activity. **Refresh** reads a new snapshot.

Balances come from the observer at the displayed block. Account activity covers the canonical blocks the history service has indexed. Compare **History through** with the observer height when looking for a recent transaction. During proof of work a different branch can replace a mined block. The original block link keeps its hash and can show an orphaned inclusion. The current account history excludes it. Use **Refresh history** to start at the latest indexed block.

Try it with [Silt block 1](https://siltapp.io/#explorer/1). Open its payout address to see the miner’s history. [History API](history/README.md) · [Run the index](ops/HISTORY.md)

## Follow a subnet

Open **Subnets** to search by ticker or subnet number. Choose **All pairs** to see every listed pair in the loaded directory or **With buyers and sellers** to see markets with funded orders on both sides. **Price** shows the midpoint between the highest buy offer and lowest sell offer in SILT per whole subnet token. A one-sided or empty book shows a dash. The available buy quantity sums the tokens offered by sellers. The available sell quantity sums the tokens buyers have funded orders for. A ≥ indicates a lower bound in a partial book. Open a ticker for subnet details or choose **Trade** for a swap quote. A mainnet link such as `#subnets/SN1` identifies the subnet by number. Registration opens after Silt finalizes its first NPoS block. The [Stocktensor localnet replay](https://localnet.siltapp.io/#subnets/recorded/SN1) shows the forecasts, grades and payouts from a completed test on a separate chain. SN1 is its number on that test chain.

The Stocktensor walkthrough lets you choose a forecast horizon, compare the signed NVIDIA forecast with the simulated price feed, and follow the on-chain payout. Open the full recording for the validator’s published weights and settlement receipts. Compare the miner’s position, the validator’s position and commission, the staker’s redeemable alpha, and the owner’s free balance at the settlement block and its parent. The page identifies the network and the block used for the amounts. A subnet can keep its underlying work off-chain. Its published grades and epoch payments remain distinct pieces of evidence.

## Trade alpha

In **Trade**, choose a pair to preview a swap. From the pair, select **Terminal** to inspect the full order book. Prices are SILT per whole alpha. Quantities are in that subnet’s alpha. On the localnet recording, **Try a guided trade** compares a small purchase, a purchase that uses two price levels, and a sale of the same quantity. Each step updates the swap form with the quote from recorded orders.

* **Swap** quotes a purchase against funded asks, from the cheapest upward. Enter the amount to see the estimated cost, maximum price and network fee. A purchase must fill its entire quantity. A market sale walks funded bids and protects the lowest acceptable price.
* **Terminal** shows cumulative depth and the individual price levels on each side. Choose **Bid** to reserve SILT or **Ask** to reserve alpha at a chosen price. Equal-price passive offers can coexist. Other traders can fill your orders. You can cancel the unfilled portion.
* On live data, **Save order for wallet** downloads an unsigned order ticket. In a wallet build supporting order import, open **Markets**, select the same pair, then **Import Siltapp order**. With the GitHub 3.7.2 wallet, enter market buys, bids and asks manually. Immediate market sells require a supporting wallet build or the chain CLI. Review the wallet’s fresh quote, fee and account before signing. A saved ticket never reserves funds. [Silt Wallet](https://github.com/project-silt/wallet/releases/latest)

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

The resulting file opens directly in a browser at the Silt Localnet demo home. **Explorer → Open snapshot** accepts a finalized order-book export from another network. To generate one from the [Silt chain checkout](https://github.com/project-silt/silt), point the matching native `silt-wallet` codec and exporter at your observer and pin the network’s genesis hash:

```sh
python3 tools/siltapp/exporter.py --rpc "$SILT_RPC" --genesis "$SILT_GENESIS" --output silt-observer.json
```

A snapshot may have partial market depth. Imported data always stays in preview mode. A public account’s balance requires an observer query.

## Host Siltapp

The same static release serves two origins. On [Siltapp mainnet](https://siltapp.io/), blocks, balances and markets come from the public observer and indexer. [Silt Localnet](https://localnet.siltapp.io/) reads the saved test recordings. [DigitalOcean setup and cutover](ops/DIGITALOCEAN.md)

## Acknowledgments

Taostats inspired the way blocks, accounts and subnets link together. StellarX inspired the progression from a simple trade to an order-book terminal. Siltapp reads Silt’s native funded order books. [Taostats](https://taostats.io/) · [StellarX](https://www.stellarx.com/) · [Silt Alpha Market guide](https://siltnetwork.org/docs/alpha-markets.html)

Run the local tests with `node --test *.test.mjs`. Legacy GitHub Pages app links redirect to the localnet demo. Loopback opens the demo locally. The mainnet observer accepts browser reads from `https://siltapp.io`.
