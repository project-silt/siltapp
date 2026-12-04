# Siltapp

Siltapp brings the Silt block explorer, account lookup, subnet directory and Alpha Market into one browser tab. It opens on the network explorer. Read the latest mined block during PoW and compare it with the separately reported finalized height. Choose a recent block or enter a height or hash to inspect its header and extrinsic count.

In **Accounts**, enter a public receiving address to see its SILT balances at the displayed block. In **Subnets**, search the loaded directory by ticker or subnet number. Select a subnet to see its funded liquidity, order lot and trading pair. **Load more subnets** reads another page at the same block. During PoW, the empty directory is expected. Registration opens after the first finalized NPoS block.

## Trade alpha

In **Trade**, select a pair. Prices are SILT per whole alpha. Quantities are in that subnet’s alpha.

* **Simple** quotes a purchase against funded asks, from the cheapest upward. Enter the amount to see the estimated cost, maximum price and network fee. A purchase must fill its entire quantity. A market sale walks funded bids and protects the lowest acceptable price.
* **Advanced** shows cumulative depth and the individual price levels on each side. Choose **Bid** to reserve SILT or **Ask** to reserve alpha at a chosen price. Equal-price passive offers can coexist. Other traders can fill your orders. You can cancel the unfilled portion.
* On live data, **Save order for wallet** downloads an unsigned order ticket. In a wallet build supporting order import, open **Markets**, select the same pair, then **Import Siltapp order**. With the GitHub 3.7.2 wallet, enter market buys, bids and asks manually. Immediate market sells require a supporting wallet build or the chain CLI. Review the wallet’s fresh quote, fee and account before signing. A saved ticket never reserves funds. [Silt Wallet](https://github.com/project-silt/wallet/releases/latest)

The depth chart measures outstanding funded orders at one block. Executed volume and historical prices require an index of fills. The viewer makes no historical-price or volume estimates from resting orders.

## Open the app locally

From this repository, run:

```sh
python3 serve.py
```

Open **http://127.0.0.1:8794/**. The local server opens on the saved localnet data. You may pass a different saved export with `--snapshot path/to/file.json`. Mainnet RPC reads require a host origin accepted by the public observer. To view markets offline or when disconnected, select **Recorded localnet**. VEC and SCI were exported from the same finalized localnet block. **Explorer → Data source** identifies the genesis, block and original record. The recorded books can be used to practice pricing and sizing orders. [Recorded market evidence](https://github.com/project-silt/silt/blob/ea35fd27dfb1fecf54b4baabf96f60da111b71f2/tools/market-ui/verified-depth.json)

For an offline HTML copy, put esbuild on PATH and run:

```sh
python3 offline.py dist/Siltapp.html
```

The resulting file opens directly in a browser with the recorded localnet selected. **Explorer → Open snapshot** accepts a finalized order-book export from another network. To generate one from the [Silt chain checkout](https://github.com/project-silt/silt), point the matching native `silt-wallet` codec and exporter at your observer and pin the network’s genesis hash:

```sh
python3 tools/siltapp/exporter.py --rpc "$SILT_RPC" --genesis "$SILT_GENESIS" --output silt-observer.json
```

A snapshot may have partial market depth. Imported data always stays in preview mode. A public account’s balance requires an observer query.

## Acknowledgments

Taostats inspired the way blocks, accounts and subnets link together. StellarX inspired the progression from a simple trade to an order-book terminal. Siltapp reads Silt’s native funded order books. [Taostats](https://taostats.io/) · [StellarX](https://www.stellarx.com/) · [Silt Alpha Market guide](https://project-silt.github.io/docs/alpha-markets.html)

Run the local tests with `node --test *.test.mjs`. GitHub Pages and loopback provide the recorded preview by default. The mainnet observer accepts browser reads from `https://siltapp.io`.
