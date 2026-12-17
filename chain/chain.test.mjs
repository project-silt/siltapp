import test from "node:test";
import assert from "node:assert/strict";
import {twox128, storageKey, siltPreDigest, signedCount, createV2, erasTotalStakeKey} from "./v2.mjs";
import {milestoneEstimates, countdownParts, minedShareBps, averageBlockMs, distribution} from "./milestones.mjs";
import {createChain} from "./index.mjs";
import {createLegacy} from "./legacy.mjs";

const H = n => "0x" + n.toString(16).padStart(64, "0");
const le = (n, bytes) => BigInt(n).toString(16).padStart(bytes * 2, "0").match(/../g).reverse().join("");

test("twox128 matches Substrate storage prefixes", () => {
  assert.equal(twox128("System"), "26aa394eea5630e07c48ae0c9558cef7");
  assert.equal(twox128("Account"), "b99d880ec681799c0cf30e8886371da9");
  assert.equal(storageKey("Balances", "TotalIssuance"), "0xc2261276cc9d1f8598ea4b6a74b15c2f57c875e4cff74148e4628f264b974c80");
});

test("milestones, countdowns and supply share", () => {
  const [bridge, last] = milestoneEstimates(100_000, 3000, 0);
  assert.equal(bridge.remaining, 200_000);
  assert.equal(bridge.etaMs, 600_000_000);
  assert.equal(last.remaining, 300_000);
  assert.equal(milestoneEstimates(400_123, 3000, 0)[1].reached, true);
  assert.deepEqual(countdownParts(90_061_000), {days: 1, hours: 1, minutes: 1, seconds: 1});
  assert.equal(minedShareBps("25000000000000"), 2500);
  assert.equal(minedShareBps("200000000000000"), 10000);
  assert.equal(averageBlockMs({height: 100, timestampMs: 400_000}, {height: 0, timestampMs: 100_000}), 3000);
  assert.equal(averageBlockMs({height: 1, timestampMs: 1}, {height: 1, timestampMs: 0}), null);
  const d = distribution(new Map([["a", 5], ["b", 3], ["c", 1], ["d", 1]]), 2);
  assert.deepEqual(d, {total: 10, active: 4, rows: [{account: "a", blocks: 5}, {account: "b", blocks: 3}], others: {accounts: 2, blocks: 2}});
});

test("v2 slot digest and signed extrinsic count", () => {
  // slot 1000, authority 7, key generation 2
  const log = "0x0653494c5438" + "e803000000000000" + "07000000" + "0200";
  assert.deepEqual(siltPreDigest(["0x0442414245", log]), {slot: 1000n, authority: 7, keyGen: 2});
  assert.equal(siltPreDigest(["0x0653494c5430" + "00".repeat(12)]), null); // A PoW time digest is not a slot digest.
  assert.equal(signedCount(["0x1004" + "00".repeat(3), "0x1084" + "00".repeat(3)]), 1);
});

function fakeV2({staking = true} = {}) {
  const headers = new Map();
  for (let n = 0; n <= 20; n++) headers.set(H(n), {number: "0x" + n.toString(16), parentHash: n ? H(n - 1) : H(0),
    stateRoot: H(1), extrinsicsRoot: H(2),
    digest: {logs: n ? ["0x0653494c5438" + le(1000 + n, 8) + le(n % 3, 4) + le(0, 2)] : []}});
  return async (endpoint, method, ...args) => {
    if (method === "chain_getBlockHash") return args.length ? H(args[0]) : H(20);
    if (method === "chain_getFinalizedHead") return H(18);
    if (method === "chain_getHeader") return headers.get(args[0]);
    if (method === "chain_getBlock") return {block: {header: headers.get(args[0]), extrinsics: ["0x1004000000", "0x1084000000"]}};
    if (method === "state_getStorage") {
      if (args[0] === storageKey("Balances", "TotalIssuance")) return "0x00e40b5402000000";
      if (args[0] === storageKey("Session", "Validators")) return staking ? "0x0c" + "11".repeat(96) : null;
      if (args[0] === storageKey("Staking", "CurrentEra")) return staking ? "0x05000000" : null;
      if (args[0] === erasTotalStakeKey(5)) return staking ? "0x" + le(5_000_000_000_000n, 8) : null;
      return null;
    }
    throw new Error("unexpected " + method);
  };
}

test("v2 adapter reads height, validators, block time and issuance", async () => {
  const v2 = createV2({name: "Silt v2", endpoint: "https://v2.example/", genesis: H(0), slotMs: 3000, heightOffset: null}, {request: fakeV2()});
  const view = await v2.loadNetwork();
  assert.equal(view.height, 20);
  assert.equal(view.finalizedHeight, 18);
  assert.equal(view.issuance.total, "10000000000");
  const stats = await v2.readNetworkStats(view);
  assert.equal(stats.avgBlockMs, 3000);
  assert.equal(stats.recent[0].producer, "Validator 2");
  assert.equal(stats.producers.label, "validator");
  assert.equal(stats.recent[0].txCount, 1);
  assert.equal(stats.recent[0].status, "provisional");
  assert.equal(stats.recent[2].status, "finalized");
  assert.equal(stats.producers.active, 3);
  assert.equal(stats.producers.validators, 3);
  assert.equal(stats.producers.totalStakedGrains, "5000000000000");
  await assert.rejects(v2.readAccount("x"), /isn’t available on Silt v2/);
});

test("v2 staking totals are null until the chain serves them", async () => {
  const v2 = createV2({name: "Silt v2", endpoint: "https://v2.example/", genesis: H(0), slotMs: 3000, heightOffset: null}, {request: fakeV2({staking: false})});
  const stats = await v2.readNetworkStats(await v2.loadNetwork());
  assert.equal(stats.producers.validators, null);
  assert.equal(stats.producers.totalStakedGrains, null);
});

test("ErasTotalStake uses a Twox64Concat key", () => {
  const key = erasTotalStakeKey(5);
  assert.ok(key.startsWith(storageKey("Staking", "ErasTotalStake")));
  assert.ok(key.endsWith("05000000"));
  assert.equal(key.length, 2 + 64 + 16 + 8);
});

test("the chain stays on proof of work until v2 serves its genesis, then switches", async () => {
  const legacy = {era: "pow", loadNetwork: async () => ({height: 5, era: "pow"}), readBlock: async () => "pow block"};
  let live = false;
  const v2 = {era: "v2", configured: true, loadNetwork: async () => { if (!live) throw new Error("down"); return {height: 3}; },
    readBlock: async () => "v2 block"};
  const chain = createChain({legacy, v2});
  assert.equal((await chain.loadNetwork()).era, "pow");
  assert.equal(chain.era(), "pow");
  assert.equal(await chain.readBlock(1), "pow block");
  live = true;
  assert.equal((await chain.loadNetwork()).height, 3);
  assert.equal(chain.era(), "v2");
  assert.equal(await chain.readBlock(400_001), "v2 block");
  const unset = createChain({legacy, v2: {configured: false}});
  assert.equal((await unset.loadNetwork()).era, "pow");
});

test("legacy stats fall back to per-block history reads when /overview is missing", async () => {
  const miner = n => H(n % 2 ? 0xa : 0xb);
  const history = async path => {
    if (path.startsWith("/overview")) throw Object.assign(new Error("Unknown history endpoint."), {status: 404});
    if (path === "/status") return {indexedHeight: 70};
    const h = Number(path.split("/")[2]);
    return {block: {height: h, hash: H(h), status: "provisional", timestampMs: h * 3000, reward: {account: miner(h)}, transactions: h === 70 ? [{}] : []}};
  };
  const request = async (endpoint, method, ...args) => {
    if (method === "chain_getBlockHash") return H(args[0]);
    const n = Number(BigInt(args[0]));
    const millis = BigInt(n * 3000).toString(16).padStart(16, "0").match(/../g).reverse().join("");
    return {digest: {logs: ["0x0653494c5430" + millis + "01000000"]}};
  };
  const legacy = createLegacy(undefined, {request, history});
  const stats = await legacy.readNetworkStats({height: 70, hash: H(70), issuance: {mining: "17500000000", staking: "0", burned: "0"}});
  assert.equal(stats.recent.length, 12);
  assert.equal(stats.recent[0].producer, H(0xb));
  assert.equal(stats.recent[0].txCount, 1);
  assert.equal(stats.producers.window, 60);
  assert.equal(stats.producers.active, 2);
  assert.equal(stats.avgBlockMs, 3000);
});

test("after the switch heights 0 to 400,000 and first-chain hashes still read the first chain; v2's genesis is not a second #400,000", async () => {
  const H = n => "0x" + n.toString(16).padStart(64, "0");
  const seen = [];
  const legacy = {era: "pow", loadNetwork: async () => ({height: 405, hash: H(9), era: "pow"}),
    readBlock: async (q, view) => { seen.push(["pow", String(q), view.hash]); if (String(q) === H(7) || /^\d+$/.test(String(q))) return {height: Number(q) || 7, hash: H(7)}; throw new Error("Block unavailable."); }};
  const v2 = {era: "v2", configured: true, loadNetwork: async () => ({height: 3}),
    readBlock: async q => { seen.push(["v2", String(q)]); if (String(q) === "400001" || String(q) === H(1)) return {height: 400_001}; if (String(q) === H(0)) return {height: null, genesis: true}; throw new Error("Block unavailable."); }};
  const chain = createChain({legacy, v2});
  await chain.loadNetwork();
  assert.equal(chain.era(), "v2");
  for (const n of ["0", "1", "399999", "400000"]) assert.equal((await chain.readBlock(n, {hash: H(2)})).height, Number(n) || 7);  // the first chain, whatever the page's view is
  assert.deepEqual(seen.at(-1), ["pow", "400000", H(9)]);                  // read through a view of the first chain, not the page's v2 view
  assert.equal((await chain.readBlock("400001", {})).height, 400_001);      // v2's first produced block
  assert.equal((await chain.readBlock(H(0), {})).genesis, true);            // v2's genesis: no height of its own
  assert.equal((await chain.readBlock(H(7), {})).hash, H(7));               // a hash v2 doesn't know: the first chain
  await assert.rejects(chain.readBlock(H(99), {}), /Block unavailable/);    // unknown to both
});

test("v2 with a height offset: block 1 is #400,001 and the genesis block has no height of its own", async () => {
  const v2 = createV2({name: "Silt v2", endpoint: "https://v2.example/", genesis: H(0), slotMs: 3000, heightOffset: 400_000}, {request: fakeV2()});
  const view = await v2.loadNetwork();
  assert.equal(view.height, 400_020);
  assert.equal((await v2.readBlock("400001", view)).height, 400_001);
  const genesis = await v2.readBlock(H(0), view);
  assert.equal(genesis.genesis, true);
  assert.equal(genesis.height, null);                // never a second #400,000
  await assert.rejects(v2.readBlock("400000", view), /proof-of-work chain/); // #400,000 is the first chain's last block
});

test("the boundary between the chains is v2's own offset when it has one (a rehearsal starts from an earlier v1 block)", async () => {
  const legacy = {era: "pow", loadNetwork: async () => ({height: 9, hash: "0x" + "9".repeat(64)}), readBlock: async q => ({from: "pow", q})};
  const v2 = {era: "v2", configured: true, network: {heightOffset: 339_000}, loadNetwork: async () => ({height: 3}), readBlock: async q => ({from: "v2", q})};
  const chain = createChain({legacy, v2});
  await chain.loadNetwork();
  assert.equal((await chain.readBlock("339000", {})).from, "pow");
  assert.equal((await chain.readBlock("339001", {})).from, "v2");
});
