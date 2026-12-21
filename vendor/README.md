The read-only client in wallet-network.mjs comes from the Silt chain project's tools/browser-extension/network.js (Apache-2.0). The explorer calls only the block, storage and public state read methods.

The address decoder validates Silt prefix 42 and the SS58 checksum. address.mjs bundles address-source.mjs with @scure/base 2.2.0 and @noble/hashes 2.2.0. Both licenses are included. To regenerate just that file in a temporary directory with Node and npm:

```sh
cp path/to/vendor/address-source.mjs .
npm install --ignore-scripts --save-exact @scure/base@2.2.0 @noble/hashes@2.2.0 esbuild@0.28.1
./node_modules/.bin/esbuild address-source.mjs --bundle --format=esm --target=es2022 --outfile=address.mjs
```

The site ships the resulting local module. Opening an account does not contact a package registry.

## Lightweight Charts (portal candles)

`lightweight-charts/lightweight-charts.standalone.production.mjs` is TradingView Lightweight Charts™ 4.2.3, unmodified, from the npm package `lightweight-charts@4.2.3` (`dist/`). License: Apache-2.0 (`lightweight-charts/LICENSE`). SHA-256 `5e5922fbe6cf35ee72252965277b8f5089595c196b3e6c23781a6c5350a9e768`. The portal loads it only on the advanced trade view, from siltapp's own origin, and shows the required attribution with a link to https://www.tradingview.com/. To check it: `npm pack lightweight-charts@4.2.3`, unpack, and compare the hash.
