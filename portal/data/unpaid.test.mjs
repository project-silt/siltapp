import test from "node:test";
import assert from "node:assert/strict";
import {findUnpaid, PAYOUT_ROUNDS} from "./unpaid.mjs";

const ME = "aa".repeat(32), OTHER = "bb".repeat(32);
// chain: validator V pays 2 pages for every round; pages hold raw bytes that may contain ME
const chain = ({paid = {}, members = {}, nothing = []} = {}) => ({
  overviews: async pairs => pairs.map(([e, v]) => nothing.includes(e) ? 0 : 2),
  claimed: async pairs => pairs.map(([e, v]) => paid[e] ?? []),
  pages: async triples => triples.map(([e, v, p]) => members[e + ":" + p] ? "0x0102" + members[e + ":" + p] + "ff" : "0x0102" + OTHER),
});

test("a round with an unpaid page that holds the account is unpaid", async () => {
  const out = await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 10, read: chain({paid: {5: [0]}, members: {"5:1": ME}})});
  assert.deepEqual(out, [{era: 5, validator: "V", page: 1}]);
});
test("rounds where every page is paid, or the account isn't in the unpaid page, are not listed", async () => {
  const paid = {}; for (let e = 0; e < 10; e++) paid[e] = [0, 1];
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 10, read: chain({paid})}), []);
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 10, read: chain({members: {"4:0": OTHER}})}), []);
});
test("the account being in an already-paid page is not unpaid", async () => {
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 4, read: chain({paid: {3: [0, 1]}, members: {"3:0": ME}})}), []);
});
test("the last 84 rounds are looked at, including the one about to expire, excluding the running round", async () => {
  const seen = [];
  const read = {overviews: async pairs => { seen.push(...pairs.map(p => p[0])); return pairs.map(() => 0); }, claimed: async () => [], pages: async () => []};
  await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 200, read});
  assert.equal(Math.min(...seen), 200 - PAYOUT_ROUNDS); // the chain still pays current - 84
  assert.equal(Math.max(...seen), 199);
  assert.equal(seen.length, PAYOUT_ROUNDS);
});
test("a chain read failure throws so the page can say unknown instead of 'nothing owed'", async () => {
  const read = {overviews: async () => { throw new Error("node down"); }, claimed: async () => [], pages: async () => []};
  await assert.rejects(findUnpaid({accountHex: ME, targets: ["V"], activeEra: 9, read}), /node down/);
});
test("results are oldest first and listed once per round and validator", async () => {
  const out = await findUnpaid({accountHex: ME, targets: ["V", "W"], activeEra: 8, read: chain({members: {"6:0": ME, "6:1": ME, "2:0": ME}})});
  assert.deepEqual(out.map(x => x.era), [2, 2, 6, 6]);
  assert.equal(new Set(out.map(x => x.era + x.validator)).size, 4);
});

test("a validator with no backers (no payout pages) still has its own reward unpaid; others with no pages do not", async () => {
  const read = {overviews: async pairs => pairs.map(() => 0), claimed: async pairs => pairs.map(() => []), pages: async t => t.map(() => null)};
  const out = await findUnpaid({accountHex: ME, targets: ["ME-V", "OTHER-V"], activeEra: 4, self: "ME-V", read});
  assert.deepEqual(out.map(x => [x.era, x.validator]), [[0, "ME-V"], [1, "ME-V"], [2, "ME-V"], [3, "ME-V"]]);
  const paid = {...read, claimed: async pairs => pairs.map(() => [0])};
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["ME-V"], activeEra: 4, self: "ME-V", read: paid}), []);
});
test("a validator that had no stake that round (no overview) is skipped, even for the account itself", async () => {
  const read = {overviews: async pairs => pairs.map(() => null), claimed: async () => [], pages: async () => []};
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["ME-V"], activeEra: 4, self: "ME-V", read}), []);
});
test("the result names the first unpaid page that holds the account", async () => {
  const out = await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 3, read: chain({paid: {2: [0]}, members: {"2:1": ME}})});
  assert.deepEqual(out, [{era: 2, validator: "V", page: 1}]);
});

test("the lower limit counts from CurrentEra when it is ahead of the active era", async () => {
  const seen = [];
  const read = {overviews: async pairs => { seen.push(...pairs.map(p => p[0])); return pairs.map(() => null); }, claimed: async () => [], pages: async () => []};
  await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 200, currentEra: 201, read});
  assert.equal(Math.min(...seen), 201 - PAYOUT_ROUNDS);
  assert.equal(Math.max(...seen), 199);
});
