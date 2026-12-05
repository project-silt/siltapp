# Stocktensor subnet record

[View the recorded STOCK subnet](https://localnet.siltapp.io/#subnets/recorded/SN1) or download [the public receipt](stocktensor.json). This localnet ran separate miner, validator, staker and owner accounts. A second registered subnet, QUIET, remained open with an empty roster and an empty order book.

The Stocktensor miner signed three NVDA forecasts at different horizons. The validator compared each forecast with deterministic price observations, signed its audit bundle and submitted a normalized weight to Silt. The prices and application clock belong to the rehearsal. The upstream signatures authenticate the responses and the grader’s report. The finalized weight transaction establishes which validator graded which miner. A signature links the subnet’s off-chain audit commitment to that transaction.

The payouts belong to a complete scoring period. The recorded settlement shows the owner’s free balance and each participant’s redeemable stake immediately before and after payment. The validator’s commission comes from its gross dividend and is included in the validator’s position change. The staker’s deposit and share count remained constant through settlement. The redemption record compares redeemable stake with free alpha on two adjacent blocks, with zero bids and asks on both. All recorded token amounts use integer grains (one billion per token).

## Replay or reproduce

Use the [Stocktensor migration instructions](https://github.com/project-silt/silt/blob/main/docs/bittensor-pilot.md) to prepare the pinned upstream worker, Silt node and host wallet. From the Silt checkout, use the same four-validator command with the additional `--explorer` flag. Write to a new file.

```sh
python substrate/localnet/sdk_stocktensor.py --four-validators --explorer \
  --image silt-stocktensor-node --wallet "$SILT_WALLET_BIN" --output result.json
python substrate/localnet/sdk_stocktensor.py --verify-receipt result.json --wallet "$SILT_WALLET_BIN"
```

To replay this particular run, pass the downloaded `stocktensor.json` to the second command. It checks the signed enrollment, forecast bundle, grade binding and payout arithmetic. Running a fresh chain also verifies canonical block hashes, on-chain weights and wallet state against its observer. Each run uses disposable signers and produces new receipts and block hashes.
