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
  assert.deepEqual(out, [{era: 5, validator: "V"}]);
});
test("rounds where every page is paid, or the account isn't in the unpaid page, are not listed", async () => {
  const paid = {}; for (let e = 0; e < 10; e++) paid[e] = [0, 1];
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 10, read: chain({paid})}), []);
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 10, read: chain({members: {"4:0": OTHER}})}), []);
});
test("the account being in an already-paid page is not unpaid", async () => {
  assert.deepEqual(await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 4, read: chain({paid: {3: [0, 1]}, members: {"3:0": ME}})}), []);
});
test("only the last 84 completed rounds are looked at, newest round excluded", async () => {
  const seen = [];
  const read = {overviews: async pairs => { seen.push(...pairs.map(p => p[0])); return pairs.map(() => 0); }, claimed: async () => [], pages: async () => []};
  await findUnpaid({accountHex: ME, targets: ["V"], activeEra: 200, read});
  assert.equal(Math.min(...seen), 200 - PAYOUT_ROUNDS + 1);
  assert.equal(Math.max(...seen), 199);
  assert.equal(seen.length, PAYOUT_ROUNDS - 1);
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
