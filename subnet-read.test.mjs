import test from "node:test";
import assert from "node:assert/strict";
import { resolveSubnet, subnetDetail, subnetPosition } from "./subnet-read.mjs";
import { fromHex, toHex } from "./vendor/wallet-network.mjs";

const id = (n) => "0x" + n.repeat(64);
const owner = id("1"),
  miner = id("2"),
  validator = id("3"),
  staker = id("4");
const genesis = id("0"),
  block = (h) => "0x" + h.toString(16).padStart(64, "0");
const raw = (hex) => Buffer.from(hex.slice(2), "hex");
const pack = (...values) => Buffer.concat(values.map((v) => (typeof v === "number" ? Buffer.from([v]) : v)));
function le(value, width) {
  const bytes = Buffer.alloc(width);
  let n = BigInt.asUintN(width * 8, BigInt(value));
  for (let i = 0; i < width; i++) {
    bytes[i] = Number(n & 255n);
    n >>= 8n;
  }
  return bytes;
}
const u16 = (n) => le(n, 2),
  u32 = (n) => le(n, 4),
  u64 = (n) => le(n, 8),
  u128 = (n) => le(n, 16);
const asWire = (...a) => "0x" + pack(...a).toString("hex");
const vec = (...items) => pack(4 * items.length, ...items);
const cfg = pack(0, u32(10), u16(1), u32(100), u32(0), u16(32767), u16(65535));
const split = pack(u16(4100), u16(4100), u16(1800));
const signer = raw(validator),
  worker = raw(miner),
  symbol = pack(20, Buffer.from("STOCK"));
const at = 42,
  cutoff = 38,
  settled = 40;
function subnetBody({ objective = false } = {}) {
  const task = pack(
    1,
    u64(1),
    u32(1),
    worker,
    u32(42),
    0,
    vec(le(2, 4)),
    vec(le(3, 4)),
    u64(0),
    u64(0),
    u64(0),
    1,
    0,
    le(6, 16),
    0
  );
  const completed = pack(
    1,
    u64(2),
    u32(1),
    worker,
    1,
    0,
    le(-7, 16),
    0,
    u32(39),
    u64(250),
    u64(0),
    u64(200),
    u64(0),
    u64(50),
    u64(0)
  );
  return asWire(
    3,
    raw(owner),
    u32(3),
    u64(100),
    u64(1),
    0,
    u32(1),
    objective ? pack(0) : pack(3, cfg),
    objective ? pack(u16(8000), u16(0), u16(2000)) : split,
    0,
    u32(2),
    u64(900),
    u64(2),
    objective ? task : pack(0),
    objective ? completed : pack(0),
    0,
    0,
    u64(0),
    u64(0)
  );
}
function epoch() {
  const m = pack(1, worker, u32(20), u32(20), 0, 0, 0);
  const v = pack(1, signer, u32(20), u32(35), 1, vec(pack(u16(0), u16(100)), pack(u16(65535), u16(200))), 0);
  const receipt = pack(
    1,
    u32(cutoff),
    u64(100),
    u64(100),
    u64(18),
    vec(pack(worker, u64(41), u64(0)), pack(signer, u64(0), u64(41)))
  );
  return asWire(91, 1, 0, cfg, u32(cutoff), 0, vec(m, v), receipt);
}
function archive({ missing = false, pruned = false, objective = false, mixed = false, none = false } = {}) {
  const calls = [];
  const call = async (method, ...args) => {
    calls.push([method, ...args]);
    if (method === "chain_getBlockHash") return block(args[0]);
    if (method === "chain_getBlock") return { block: { extrinsics: mixed ? ["stage", "signed"] : ["stage"] } };
    if (method === "chain_getHeader")
      return { number: "0x" + Number(BigInt(args[0])).toString(16), parentHash: block(Number(BigInt(args[0])) - 1) };
    const h = Number(BigInt(args.at(-1)));
    if (pruned && h < at) throw new Error("Historical state is not available");
    if (method === "state_getStorage") {
      assert.match(args[0], /^0x103ee8456b2bd0d2bfa2115482b2ddc44c72016d74b63ae83d79b02efdb5528e[0-9a-f]+$/);
      return asWire(u16(7282), u32(23), u64(100000), u128(120), u64(h >= settled ? 17 : 13));
    }
    assert.equal(method, "state_call");
    assert.equal(args[0], "SiltApi_holder_query");
    const bytes = fromHex(args[1]),
      q = bytes[0];
    if (q === 23) {
      assert.equal(toHex(bytes.slice(1)), toHex(u64(1)));
      return missing ? asWire(24, 0) : asWire(24, 1, symbol);
    }
    if (q === 22) return missing ? asWire(23, 0) : asWire(23, 1, u64(1));
    if (q === 3) return subnetBody({ objective });
    if (q === 21) return asWire(22, u64(900), u64(30), u64(870), u64(0));
    if (q === 90) return asWire(90, vec(u16(65535)), 0);
    if (q === 91) return epoch();
    if (q === 14) {
      assert.equal(toHex(bytes.slice(-64, -32)), staker);
      assert.equal(toHex(bytes.slice(-32)), validator);
      const n = (1n << 57n) + BigInt(h >= settled ? 5 : 0);
      return asWire(15, u64(100), u128(150), u128(49), u128(12), u128(n), u64(99));
    }
    if (q === 29)
      return none
        ? asWire(30, 0)
        : asWire(30, 1, u32(h >= settled ? cutoff : 28), u64(100), u64(100), u64(18), u64(0), u64(82), u64(0));
    throw new Error("Unexpected query " + q);
  };
  return { s: { call, genesis, at: block(at), height: at }, calls };
}
test("numeric subnet identities resolve beyond the directory with lossless SCALE lookup; absent ID returns null", async () => {
  const { s } = archive();
  assert.deepEqual(await resolveSubnet(s, "SN1"), { symbol: "STOCK", netuid: "1" });
  assert.deepEqual(await resolveSubnet(s, "STOCK"), { symbol: "STOCK", netuid: "1" });
  assert.deepEqual(await resolveSubnet(s, "SN64", true), { symbol: "SN64", netuid: "1" });
  assert.equal(await resolveSubnet(archive({ missing: true }).s, "1"), null);
  assert.equal(await resolveSubnet(s, "18446744073709551616"), null);
});
test("published weights, burn target and actual delayed settlement differentiate source heights and role earnings", async () => {
  const { s } = archive();
  const d = await subnetDetail(s, { netuid: "1", symbol: "STOCK" });
  assert.equal(d.mode, "Yuma");
  assert.equal(d.genesis, genesis);
  assert.deepEqual(d.splitBps, { miner: 4100, validator: 4100, owner: 1800 });
  assert.deepEqual([d.issuedGrains, d.circulatingGrains, d.burnedGrains], ["900", "870", "30"]);
  assert.deepEqual(
    d.grades.map((g) => [g.miner, g.weight, g.block]),
    [
      [miner, 100, 35],
      [null, 200, 35],
    ]
  );
  assert.equal(d.grades[1].label, "Burn target");
  assert.deepEqual(d.work, []);
  assert.deepEqual(d.settlement, {
    height: settled,
    through: cutoff,
    hash: block(settled),
    parentHash: block(settled - 1),
  });
  assert.deepEqual(
    d.rewards.map((r) => [r.role, r.account, r.amountGrains]),
    [
      ["miner", miner, "41"],
      ["validator", validator, "41"],
      ["owner", owner, "18"],
    ]
  );
  assert.ok(d.rewards.every((r) => r.settlementHash === block(settled)));
  const mixed = await subnetDetail(archive({ mixed: true }).s, { netuid: "1", symbol: "STOCK" });
  assert.equal(mixed.rewards.find((r) => r.role === "owner").account, null);
});
test("objective task submission and signed result are shown directly without invented validator grades", async () => {
  const d = await subnetDetail(archive({ objective: true }).s, { netuid: "1", symbol: "STOCK" });
  assert.equal(d.mode, "Dot product");
  assert.equal(d.epochThrough, null);
  assert.equal(d.grades.length, 0);
  assert.deepEqual(
    d.work.map((r) => r.submission),
    ["6", "-7"]
  );
  assert.match(d.work[0].label, /\[2\] and \[3\]/);
  assert.equal(d.work[1].block, 39);
  assert.equal(d.rewards[0].amountGrains, "200");
});
test("commission and staker counters use the actual settlement block and its parent; unavailable history differs from zero", async () => {
  const lookup = (s) => subnetPosition(s, "STOCK", staker, validator);
  const v = await lookup(archive().s);
  assert.equal(v.commissionEarnedGrains, "17");
  assert.equal(v.earnedGrains, String((1n << 57n) + 5n));
  assert.equal(v.window.stakeEarnedChangeGrains, "5");
  assert.equal(v.window.commissionChangeGrains, "4");
  assert.equal(v.window.height, settled);
  assert.equal(v.window.hash, block(settled));
  const pruned = await lookup(archive({ pruned: true }).s);
  assert.equal(pruned.window, null);
  assert.equal(pruned.windowUnavailable, true);
  const empty = await lookup(archive({ none: true }).s);
  assert.equal(empty.window, null);
  assert.equal(empty.windowUnavailable, false);
  await assert.rejects(() => lookup(archive({ missing: true }).s), /not registered/);
});
