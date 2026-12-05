import assert from "node:assert/strict";
import {test} from "node:test";
import {indexCoverage, readHistory, searchMatches, searchTarget} from "./history-ui.mjs";
import {accountId, receivingAddress} from "./vendor/address.mjs";

const hex = "0x" + "01".repeat(32);
const zero = "0x" + "00".repeat(32);

test("hash searches show typed results on mainnet and keep snapshot block lookup offline", () => {
  assert.equal(searchTarget(hex, [], true), "#search/" + hex);
  assert.equal(searchTarget(hex, [], false), "#explorer/" + hex);
  assert.equal(searchTarget(" 101 ", [], true), "#explorer/101");
  assert.equal(searchTarget("sn4", [{netuid:"4",symbol:"VEC"}], true), "#subnets/SN4");
  assert.equal(searchTarget("SN283", [], true), "#subnets/SN283");
  assert.equal(searchTarget("fresh", [], true), "#subnets/FRESH");
  assert.throws(() => searchTarget("bad input", [], true));
});

test("canonical account paths round-trip hex and checked Silt addresses", () => {
  // Substrate's generic SS58 address for AccountId32::ZERO (network prefix 42).
  assert.equal(receivingAddress(zero), "5C4hrfjw9DjXZTzV3MwzrrAr9P1MJhSrvWGWqi1eSuyUpnhM");
  const address = receivingAddress(hex);
  assert.equal("0x" + accountId(address), hex);
  assert.equal(searchTarget(address, [], true), "#accounts/" + address);
  assert.throws(() => searchTarget(address.slice(0,-1) + (address.endsWith("1") ? "2" : "1"), [], true));
});

test("a bare height defaults to the block and offers the subnet with that ID", () => {
  assert.deepEqual(searchMatches("64", [], true).map(({href}) => href), ["#explorer/64", "#subnets/SN64"]);
  assert.equal(searchTarget(" 64 ", [], true), "#explorer/64");
  assert.deepEqual(searchMatches("0", [], true).map(({href}) => href), ["#explorer/0"]);
  assert.deepEqual(searchMatches("4294967296", [], true).map(({href}) => href), ["#subnets/SN4294967296"]);
  assert.equal(searchTarget("18446744073709551615", [], true), "#subnets/SN18446744073709551615");
  assert.throws(() => searchTarget("18446744073709551616", [], true));
});

test("a ticker named SN64 and a subnet numbered 64 remain independently searchable", () => {
  const markets = [{netuid:"7", symbol:"SN64"}, {netuid:"64", symbol:"FIRST"}];
  assert.deepEqual(searchMatches("sn64", markets, true).map(({href}) => href), ["#subnets/SN64", "#subnets/SN7"]);
  assert.equal(searchTarget("ticker sn64", markets, true), "#subnets/SN7");
  assert.equal(searchTarget("ticker sn64", [], true), "#subnets/ticker/SN64");
  assert.equal(searchTarget("first", markets, true), "#subnets/SN64");
  assert.throws(() => searchTarget("SILT", [], true));
});

test("recording suggestions use only the saved block and markets", () => {
  const snapshot = {height:120, hash:hex}, markets = [{netuid:null, symbol:"SCI"}];
  assert.equal(searchTarget("120", markets, false, snapshot), "#explorer/120");
  assert.equal(searchTarget(hex, markets, false, snapshot), "#explorer/" + hex);
  assert.equal(searchTarget("sci", markets, false, snapshot), "#subnets/SCI");
  for (const value of ["64", "SN64", "ticker SN64", zero, receivingAddress(hex)]) {
    assert.throws(() => searchTarget(value, markets, false, snapshot), /recording/);
  }
});

test("index coverage distinguishes page anchor, index tip, observer and stale input", () => {
  assert.equal(indexCoverage({indexedHeight:200, bestHeight:215, stale:true}, 160),
    "History through #160 · Index at #200 · Observer at #215 · Index update delayed");
});

test("history requires expected genesis and preserves a branch-change response", async () => {
  const response = data => async () => Response.json(data);
  await assert.rejects(readHistory("/status", hex, undefined, response({genesis:zero})), /different or unrecognized/);
  let request;
  const data = await readHistory("/status", hex, undefined, async (url,opts) => {
    request = {url,opts}; return Response.json({genesis:hex,indexedHeight:42});
  });
  assert.equal(request.url,"https://rpc.siltnetwork.org/history/v1/status");
  assert.equal(request.opts.credentials,"omit"); assert.equal(data.indexedHeight,42);
  await assert.rejects(readHistory("/accounts/" + hex, hex, undefined, async () => Response.json({error:"Chain history changed."},{status:409})),
    error => error.status === 409 && error.message === "Chain history changed.");
});
