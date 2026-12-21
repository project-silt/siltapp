# siltapp market indexer

Follows a Silt v2 node's **finalized** blocks and keeps what the portal needs without asking the
node for history: trades, candles, 24 h market stats, each account's activity in plain words, and
staking rewards. It holds no keys and never writes to the chain. All of it is public chain data and
can be rebuilt by indexing again. Operator guide: [ops/INDEXER.md](../ops/INDEXER.md).

How it reads the chain: every block is decoded from the runtime's own metadata (the metadata of the
runtime that executed that block), so new calls and events need no code change. Signers of Silt's
ML-DSA transactions are read from the signer address (`Address::Raw`, whose first 32 bytes are the
account). Only finalized blocks are indexed, so nothing is ever rolled back.

## Read API (GET, JSON, CORS open)

| Path | Result |
| --- | --- |
| `/v1/status` | indexed height, node's finalized height, chain time of the last indexed block, genesis |
| `/v1/markets` | per subnet: `change24h`, `volume24h` (grains of SILT), `high24h`, `low24h`, `trades24h`, `last` |
| `/v1/trades/{netuid}?limit=50` | newest first: block, time, price `{n, d}`, alpha, silt (grains), taker side, maker, taker |
| `/v1/candles/{netuid}?interval=3600` | time (s), open, high, low, close, volume (SILT), trades; interval 60, 300, 900, 3600, 14400 or 86400; up to 500 candles |
| `/v1/activity/{address}` | the last 100 rows: hash, block, time, kind, summary, fee (grains), failed. Includes your resting orders filled by others and rewards paid to you |
| `/v1/rewards/{address}` | rewards paid, per era and validator (last 84 eras) |
| `/v1/subnet-logo/{netuid}` | the logo the subnet's owner set on the chain, from this indexer's own checked cache: the image (PNG, JPEG, WebP or GIF, up to 256 KB), or 404. The owner's address is fetched once over https by name only (no addresses inside a network, at most 3 redirects, 5 seconds), checked by its first bytes, and kept for an hour. The portal never loads an owner's address itself |
| `/v1/accounts?page=N` | every account that holds SILT, largest total first, 50 a page: `rank`, `address`, `total`, `free`, `staked`, `unlocking`, `reserved` (grains, as strings), `shareBp` (share of all SILT issued, in basis points), and `roles`, only what the chain says the account is: `validator` (`waiting: true` for a candidate not yet in the active set), `subnet-owner`, `subnet-validator` and `subnet-miner` (each with `netuid`: a hotkey the account owns, in `SubtensorModule.Owner`, registered on that subnet, with or without a validator permit) and `stewards`. `/v1/accounts?address=5…` returns that one account's row (or `row: null` if it holds no SILT) from the same snapshot; plus `accounts`, `holders` (at least 1 SILT), `issuance`, `pages` and `updatedAt` (ms). Read from the chain every 5 minutes and served from memory, all from one finalized block (`block`); `503` until the first read is done |
| `/v1/tx/{hash}` | where a signed transaction is: block, index, signer (`null` if not indexed) |

The 24 h window is measured back from the newest indexed block, so a stopped index shows its last
day rather than an empty one. Answers are cached for 2 seconds.

## Configuration

| Variable | Default | |
| --- | --- | --- |
| `SILTAPP_INDEX_RPC` | `http://127.0.0.1:9944` | the node's HTTP JSON-RPC |
| `SILTAPP_INDEX_DB` | `indexer.sqlite` | SQLite file |
| `SILTAPP_INDEX_HOST`, `SILTAPP_INDEX_PORT` | `127.0.0.1`, `8798` | where the API listens |
| `SILTAPP_INDEX_PREFIX` | empty | path prefix to strip when served under one (e.g. `/market`) |
| `SILTAPP_INDEX_FROM` | `1` | first block to index on a new database (v2 mainnet: 400001) |
| `SILTAPP_INDEX_GENESIS` | none | refuse a node whose genesis differs |
| `SILTAPP_INDEX_ACCOUNTS_MS` | `300000` | how often the accounts list is read again |

## Test

`node --test indexer/indexer.test.mjs`; add `SILT_DEV_HTTP=http://127.0.0.1:9944` to decode a dev
node's latest blocks too.
