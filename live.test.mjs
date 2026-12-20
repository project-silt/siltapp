import assert from "node:assert/strict";
import test from "node:test";
import {createExplorer} from "./live.mjs";

const block = height => "0x" + height.toString(16).padStart(64, "0");

function testNetwork(storage = {}) {
  let best = 10;
  const headers = [];
  async function observer(_endpoint, method, ...params) {
    if (Object.hasOwn(storage, method)) return storage[method](...params);
    switch (method) {
      case "chain_getBlockHash": return block(params[0] ?? best);
      case "system_chain": return "Test network";
      case "state_getRuntimeVersion": return {specVersion: 30, specName: "silt-sdk"};
      case "chain_getFinalizedHead": return block(0);
      case "chain_getHeader": {
        const height = Number(BigInt(params[0]));
        headers.push(height);
        return {number: "0x" + height.toString(16), parentHash: block(Math.max(0, height - 1))};
      }
      case "state_call":
        if (params[0] === "SiltApi_consensus_state") return "0x000000";
        if (params[0] === "SiltApi_holder_query" && params[1] === "0x00") return "0x" + "00".repeat(66);
        if (params[0] === "SiltApi_holder_query" && params[1].startsWith("0x04")) return "0x040000";
    }
    throw new Error("Unexpected observer call " + method);
  }

  const explorer = createExplorer({endpoint: "test", genesis: block(0)}, observer);
  return {explorer, headers, advance() { best++; }};
}

test("market snapshots can skip ancestry and Explorer later reads the same pinned head", async () => {
  const {explorer, headers, advance} = testNetwork();
  const view = await explorer.loadNetwork(null, null, false);
  assert.deepEqual(headers, [0, 10]);
  assert.deepEqual(view.recentBlocks, []);
  advance();
  const recent = await explorer.readRecentBlocks(view);
  assert.deepEqual(recent.map(row => row.hash), [10, 9, 8, 7, 6].map(block));
  assert.deepEqual(headers, [0, 10, 10, 9, 8, 7, 6]);
});

test("funded ranks include later storage pages, skip zeroes and preserve u64 precision", async () => {
  const max = (1n << 64n) - 1n;
  const balances = Array.from({length: 140}, (_, i) => BigInt(i));
  balances[138] = max; balances[139] = max; balances[6] = max - 1n;
  const cursors = [];
  const keyFor = (prefix, i) => prefix + "0".repeat(32) + block(i).slice(2);
  let failLast = false;
  const {explorer} = testNetwork({
    state_getKeysPaged(prefix, count, cursor, at) {
      assert.equal(at, block(10));
      cursors.push(cursor);
      const start = cursor ? Number(BigInt("0x" + cursor.slice(-64))) + 1 : 0;
      if (failLast && cursor) throw new Error("Last storage page unavailable");
      return balances.slice(start, start + count).map((_, i) => keyFor(prefix, start + i));
    },
    state_queryStorageAt(keys, at) {
      assert.equal(at, block(10));
      const changes = keys.map(key => {
        const bytes = Buffer.alloc(8);
        bytes.writeBigUInt64LE(balances[Number(BigInt("0x" + key.slice(-64)))]);
        return [key, "0x" + bytes.toString("hex")];
      });
      return [{block: at, changes: changes.reverse()}];
    },
  });
  const view = await explorer.loadNetwork(null, null, false);
  const {rows, total} = await explorer.readRankedAccounts(view);
  assert.equal(rows.length, balances.length - 1);
  assert.ok(cursors.length > 1);
  assert.deepEqual(rows.slice(0, 3).map(r => r.id), [138, 139, 6].map(block));
  assert.ok(rows.every((r, i) => r.free > 0n && (i === 0 || rows[i - 1].free >= r.free)));
  assert.equal(total, balances.reduce((sum, n) => sum + n, 0n));
  failLast = true;
  await assert.rejects(explorer.readRankedAccounts(view), /Last storage page unavailable/);
});

import {supportsSpec, supportsRuntime, MAX_SPEC} from "./vendor/wallet-network.mjs";
test("runtime check: silt-pq through spec 47 (in force from block 300,000) is read; anything newer waits until it is checked", () => {
  assert.equal(MAX_SPEC, 47);
  assert.equal(supportsSpec({specVersion: 33, specName: "silt-pq"}, 10), true);   // block 299,999
  assert.equal(supportsSpec({specVersion: 47, specName: "silt-pq"}, 10), true);   // block 300,000 on
  assert.equal(supportsSpec({specVersion: 30, specName: "silt-sdk"}, 10), true);  // older history
  assert.equal(supportsSpec({specVersion: 48, specName: "silt-pq"}, 10), false);
  assert.equal(supportsSpec({specVersion: 47, specName: "silt-sdk"}, 10), false);
  assert.equal(supportsRuntime(9, 10), false);
});

import {GENESIS_MESSAGE_KEY} from "./chain/config.mjs";
test("the genesis message is read at the genesis block as plain text only", async () => {
  const text = "Fortune favors the Brave. — only the strength";
  const hex = "0x" + Buffer.from(text, "utf8").toString("hex");
  const mk = value => createExplorer({endpoint: "https://x/", genesis: "0x" + "ab".repeat(32)}, async (_e, method, ...args) => {
    assert.equal(method, "state_getStorage");
    assert.equal(args[0], GENESIS_MESSAGE_KEY);          // ASCII "silt:genesis:message"
    assert.equal(args[1], "0x" + "ab".repeat(32));       // read at the genesis block
    return value;
  });
  assert.equal(GENESIS_MESSAGE_KEY, "0x" + Buffer.from("silt:genesis:message").toString("hex"));
  assert.equal(await mk(hex).readGenesisMessage(), text);
  assert.equal(await mk(null).readGenesisMessage(), null);                                  // not stored
  assert.equal(await mk("0xff80").readGenesisMessage(), null);                              // not UTF-8
  assert.equal(await mk("0x" + Buffer.from("a\u0000b").toString("hex")).readGenesisMessage(), null); // control characters
  assert.equal(await mk("0x" + "61".repeat(2049)).readGenesisMessage(), null);              // too long
  for (const bad of ["\u200b", "\u202e", "\u2067", "\ufeff", "\u0085", "\u009f"])        // invisible or reordering characters, C1 controls
    assert.equal(await mk("0x" + Buffer.from("a" + bad + "b").toString("hex")).readGenesisMessage(), null);
  assert.equal(await mk("0x" + Buffer.from("a\nb — c").toString("hex")).readGenesisMessage(), "a\nb — c"); // newline and a dash are fine
});

test("retryingRpc: one more try after a network error, none for HTTP/RPC errors, and never for author_*", async () => {
  const {retryingRpc} = await import("./live.mjs");
  const net = () => new TypeError("Failed to fetch");
  let n = 0;
  assert.equal(await retryingRpc(async () => { if (n++ === 0) throw net(); return "ok"; })("e", "chain_getHeader"), "ok"); assert.equal(n, 2);
  n = 0; await assert.rejects(retryingRpc(async () => { n++; throw net(); })("e", "chain_getHeader")); assert.equal(n, 2);
  n = 0; await assert.rejects(retryingRpc(async () => { n++; throw new Error("RPC request failed (HTTP 500)."); })("e", "chain_getHeader")); assert.equal(n, 1);
  n = 0; await assert.rejects(retryingRpc(async () => { n++; throw net(); })("e", "author_submitExtrinsic", "0x00")); assert.equal(n, 1);
  n = 0; await assert.rejects(retryingRpc(async () => { n++; throw net(); })("e", "author_submitAndWatchExtrinsic", "0x00")); assert.equal(n, 1);
});
