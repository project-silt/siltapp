# Indexed history API

The history service follows one observer from a pinned genesis. It saves mining credits and their unlock heights, signed economic transaction receipts, and direct SILT and alpha transfers in SQLite. A browser query reads this index. It carries no signing key and cannot submit an extrinsic. See the [operator guide](../ops/HISTORY.md) for deployment.

## Public reads

Use GET under `/history/v1`.

| Path | Result |
| --- | --- |
| `/status` | Indexed tip and hash, observed best height, indexed finalized height, stale flag, and eight recent canonical blocks |
| `/overview?blocks=N` | The 12 latest canonical blocks with miner, time and transaction count, and how many of the last N blocks (1 to 2400, default 1200) each miner produced |
| `/search?q=...` | Exact matches for a height, block hash, signed transaction ID, outer extrinsic hash, or Silt receiving address |
| `/blocks/{height-or-hash}` | Block, parent, mining credit and indexed economic transactions. A height follows the canonical chain. A known hash remains accessible after a fork. |
| `/transactions/{id}` | The signed transaction receipt, fee, direct transfers and inclusion status. Accepts either transaction hash. `?block={hash}` selects a specific inclusion. |
| `/accounts/{address-or-id}` | Total mined, pending mining rewards, the next unlock amount and height, and paginated mining and transaction activity |

Account activity accepts `kind=mining`, `kind=transaction` or `kind=all`, and `limit=1` through `50`. Pass the returned `nextCursor` on the next request with the same account and filter. The cursor holds the starting block fixed while paging. If the starting block leaves the canonical chain, the service returns HTTP 409 so the client can restart. `asOfHeight` identifies the activity page anchor. The mining totals, maturity flags and inclusion statuses reflect the current indexed tip in the same response. An unseen but valid account has an empty history.

Monetary amounts are decimal strings in grains. A mining credit uses the amount recorded by the runtime and can include fees. A failed signed call records its actual fee and error. Only successful direct transfers have a recipient and amount in the transfer list. Other economic actions appear under the signer's activity. Fills, per-account staking reward allocations and balance reconstruction are outside this index's coverage.

Branches can change during PoW. Orphaned blocks and receipts keep their direct links and leave the account's canonical totals. The index replaces a branch in a single database transaction, protects previously indexed finality and resumes at the last committed block after a restart. If the observer goes offline, existing indexed results remain available with a stale indication. A new backfill needs block bodies and historical state for actual receipts and rewards. Missing historic data pauses indexing at the last verified block.

## Rehearse locally

From the Siltapp directory, run `node --test history/*.test.mjs` using Node 24 or newer. The HTTP tests bind only to loopback. The fixture exercises a backfill interrupted by restart, branch replacement in both directions, finality protection, reward maturity, transaction pagination, 64-bit monetary amounts and 25 simultaneous account queries. A pinned archive is needed to independently verify live totals.
