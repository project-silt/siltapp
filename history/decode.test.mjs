import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {decodeBlock} from "./decode.mjs";

// Synthetic block with the same wire format and 100-block maturity as the founding runtime.
const hash = "0x" + "61".repeat(32);
const miner = "0x" + "22".repeat(32);
const params = "0x801a060040e205002610330104000300000000ac23fc0600000000e40b540200000064000000";
const stage = "0x9005020000" + miner.slice(2);
const recipient = "0x" + "11".repeat(32);
const digest = ["0x0653494c543024429d42a201000026103301", "0x0553494c5420e87cc60000000000"];
const fee = "1000000";

function u64(n) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(n));
  return buf.toString("hex");
}

function block(extrinsics = [stage]) {
  return {block: {header: {number: "0x1", digest: {logs: digest}}, extrinsics}};
}

function client({reward = 250_000_000n, receipt, payee = miner} = {}) {
  return async (method, key, ...args) => {
    assert.equal(args.at(-1), hash);
    if (method === "state_getStorage") {
      assert.equal(key, "0x0934b225d29c10c315cd2a2b1fea992b9a6912ecfeb5c6102fecac8201de0a8f");
      return params;
    }
    assert.equal(method, "state_call");
    assert.equal(key, "SiltApi_holder_query");
    if (args[0] === "0x0c65000000") return reward === null ? "0x0c00" : "0x0c01" + payee.slice(2) + u64(reward);
    assert.equal(args[0], "0x05" + receipt.id);
    return receipt.raw;
  };
}

function receipt(id, account, error = "") {
  const message = Buffer.from(error);
  return {id, raw: "0x0501" + id + account + u64(7) + u64(fee) + u64(0) + u64(0) +
    (error ? "01" + (message.length * 4).toString(16).padStart(2, "0") + message.toString("hex") : "00")};
}

test("genesis and first mining reward with its block clock and maturity", async () => {
  assert.deepEqual(await decodeBlock(client(), hash, {block: {header: {number: "0x0"}, extrinsics: []}}),
    {reward: null, transactions: []});
  assert.deepEqual(await decodeBlock(client(), hash, block()), {
    reward: {account: miner, amount: "250000000", unlockHeight: 101}, timestampMs: 1796413932068, transactions: [],
  });
});

test("incomplete archival state and inconsistent blocks fail before indexing", async () => {
  await assert.rejects(decodeBlock(client({reward: null}), hash, block()), /Missing mining reward/);
  await assert.rejects(decodeBlock(client({payee: recipient}), hash, block()), /differs from the stage/);
  await assert.rejects(decodeBlock(client(), hash, block([stage + "00"])), /extrinsic length/);
  await assert.rejects(decodeBlock(client(), hash, block([stage, stage])), /Unknown block call/);
  const corrupted = block();
  corrupted.block.header.digest.logs = [];
  await assert.rejects(decodeBlock(client(), hash, corrupted), /time digest/);
});

// Python hashlib.blake2b(..., digest_size=32) reference for the flat wire body and SignedTx.
// Authentication bytes are placeholders here. The optional Rust-wallet test uses a real signature.
const wire = "0xe0050201070000000000000002" + "11".repeat(32) + "feffffffffffffff04410442";
const txId = "4c5d49015a0899553b17a06808f93340e0f95d1edf8184369e0db6f9fb072b6e";
const extrinsicHash = "0x12c25cb3bb1bfcce509726f4c862688ec027bbe7e01a507656326165e0583717";

test("exact inner and outer IDs, u64 transfer amount, original signer and fee-inclusive coinbase", async () => {
  const read = client({receipt: receipt(txId, miner.slice(2)), reward: 251_000_000n});
  const {transactions, reward} = await decodeBlock(read, hash, block([stage, wire]));
  assert.equal(reward.amount, "251000000");
  assert.deepEqual(transactions, [{extrinsicIndex: 1, extrinsicHash, txId: "0x" + txId, account: miner,
    fee, action: "transfer", recipient, amount: "18446744073709551614", asset: "SILT", success: true}]);
});

test("included failures retain signer and actual fee without crediting the attempted recipient", async () => {
  const failure = receipt(txId, miner.slice(2), "insufficient balance");
  const {transactions} = await decodeBlock(client({receipt: failure}), hash, block([stage, wire]));
  assert.deepEqual(transactions, [{extrinsicIndex: 1, extrinsicHash, txId: "0x" + txId, account: miner,
    fee, action: "transfer", success: false, error: "insufficient balance"}]);
  await assert.rejects(decodeBlock(client({receipt: {id: txId, raw: "0x0500"}}), hash, block([stage, wire])), /receipt/);
  const wrongNonce = {...failure, raw: failure.raw.slice(0, 134) + u64(8) + failure.raw.slice(150)};
  await assert.rejects(decodeBlock(client({receipt: wrongNonce}), hash, block([stage, wire])), /nonce mismatch/);
});

test("native PQ wallet signs SILT and alpha transfers matching both independent Rust hashes", {
  skip: !process.env.SILT_TEST_WALLET_BIN,
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "silt-history-fixture-"));
  try {
    const key = join(dir, "test.key");
    const run = (args, req) => JSON.parse(execFileSync(process.env.SILT_TEST_WALLET_BIN, args,
      {input: req ? JSON.stringify(req) : "", encoding: "utf8"}));
    const {account} = run(["keygen", key]);
    const to = Array(32).fill(17), amount = 123456789, id = [...Buffer.from("VECTOR")];
    const book = {asset: id, min_price: 1, max_tokens: 100, max_change: 5, valid_until: 99};
    for (const [action, asset] of [
      [{Transfer: {to, amount}}, "SILT"],
      [{Paid: {fee: "Native", call: {Transfer: {to, amount}}}}, "SILT"],
      [{Paid: {fee: {Book: book}, call: {Subnet: {Transfer: {id, to, amount}}}}}, "VECTOR"],
    ]) {
      const signed = run(["sign", key], {genesis: "00".repeat(32), nonce: 7, action});
      // This is an offline wire-format cross-check. Only the two included statuses are simulated.
      for (const error of ["", "insufficient balance"]) {
        const read = client({receipt: receipt(signed.tx_id, account, error)});
        const {transactions: [row]} = await decodeBlock(read, hash, block([stage, signed.extrinsic]));
        assert.equal(row.extrinsicHash, signed.extrinsic_hash);
        assert.equal(row.txId, "0x" + signed.tx_id);
        assert.equal(row.account, "0x" + account);
        assert.equal(row.success, !error);
        assert.equal(row.recipient, error ? undefined : recipient);
        assert.equal(row.amount, error ? undefined : String(amount));
        assert.equal(row.asset, error ? undefined : asset);
      }
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
