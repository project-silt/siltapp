import assert from "node:assert/strict";
import test from "node:test";
import {parseAmount, formatAmount, fitPrice, parsePrice, scalePrice, formatPrice, siltFor, alphaFor, comparePrice, U32, formatPercent} from "./units.mjs";
import {quoteBuy, quoteSell, guardPrice, spread, depthWithin, groupLevels, isOrdered, impactLevel, bookChanges, effectiveImpact, excludeOwn, ownCrossed} from "./book.mjs";

const G = 10n ** 9n;
const p = (n, d) => ({n, d});
// Asks: 100 α at 0.05, 200 α at 0.06. Bids: 10 SILT at 0.04, 20 SILT at 0.03.
const book = {
  asks: [{price: p(1, 20), amount: 100n * G, offers: 1}, {price: p(3, 50), amount: 200n * G, offers: 2}],
  bids: [{price: p(1, 25), amount: 10n * G, offers: 1}, {price: p(3, 100), amount: 20n * G, offers: 1}],
};

test("amounts parse and format exactly", () => {
  assert.equal(parseAmount("1.5"), 1_500_000_000n);
  assert.equal(parseAmount("0.000000001"), 1n);
  assert.equal(parseAmount("1,000"), 1000n * G);
  assert.equal(parseAmount("0.0000000001"), null);
  assert.equal(parseAmount("-1"), null);
  assert.equal(parseAmount("."), null);
  assert.equal(formatAmount(1234567_890000000n, {dp: 2}), "1,234,567.89");
  assert.equal(formatAmount(5n * G), "5");
  assert.equal(formatAmount(5n * G, {min: 2}), "5.00");
});

test("prices fit u32 and round in the asked direction", () => {
  assert.deepEqual(parsePrice("0.05"), {n: 1, d: 20});
  assert.deepEqual(fitPrice(6, 4), {n: 3, d: 2});
  // 1/3 shown as 0.333333333 must not round up past 1/3 when rounding down.
  const big = fitPrice(10n ** 12n + 7n, 3n * 10n ** 12n, "down");
  assert.ok(big.n <= Number(U32) && big.d <= Number(U32));
  assert.ok(comparePrice(big, p(10 ** 12 + 7, 3 * 10 ** 12)) <= 0 || BigInt(big.n) * (3n * 10n ** 12n) <= BigInt(big.d) * (10n ** 12n + 7n));
  const up = fitPrice(10n ** 12n + 7n, 3n * 10n ** 12n, "up");
  assert.ok(BigInt(up.n) * (3n * 10n ** 12n) >= BigInt(up.d) * (10n ** 12n + 7n));
  assert.deepEqual(scalePrice(p(1, 20), 10100, "up"), {n: 101, d: 2000});
  assert.equal(formatPrice(p(1, 20)), "0.050000");
  assert.equal(formatPrice(p(64, 1250)), "0.051200");
});

test("conversions round as asked", () => {
  assert.equal(siltFor(3n, p(1, 2)), 1n);
  assert.equal(siltFor(3n, p(1, 2), "up"), 2n);
  assert.equal(alphaFor(10n, p(3, 1)), 3n);
  assert.equal(formatPercent(0.0043), "+0.43%");
});

test("buy quote walks the asks from the cheapest", () => {
  const q = quoteBuy(book, {spend: 5n * G});
  assert.equal(q.alpha, 100n * G);
  assert.equal(q.silt, 5n * G);
  assert.equal(q.levels, 1);
  assert.equal(q.complete, true);
  const q2 = quoteBuy(book, {spend: 11n * G}); // 5 SILT for 100 α, then 6 SILT for 100 α at 0.06
  assert.equal(q2.alpha, 200n * G);
  assert.deepEqual(q2.worst, p(3, 50));
  assert.ok(Math.abs(q2.average - 0.055) < 1e-12);
  assert.ok(Math.abs(q2.impact - 0.1) < 1e-9);
  const q3 = quoteBuy(book, {receive: 150n * G});
  assert.equal(q3.silt, 8n * G);
  const all = quoteBuy(book, {spend: 1000n * G});
  assert.equal(all.complete, false);
  assert.equal(all.alpha, 300n * G);
});

test("sell quote walks the bids from the highest", () => {
  const q = quoteSell(book, {spend: 250n * G}); // 10 SILT buys 250 α at 0.04
  assert.equal(q.silt, 10n * G);
  assert.equal(q.levels, 1);
  const q2 = quoteSell(book, {spend: 300n * G});
  assert.equal(q2.silt, 10n * G + (50n * G * 3n) / 100n);
  assert.deepEqual(q2.worst, p(3, 100));
  const q3 = quoteSell(book, {receive: 11n * G});
  assert.equal(q3.complete, true);
  assert.equal(quoteSell({bids: [], asks: []}, {spend: 1n}).complete, false);
});

test("guard price loosens by the tolerance against the trader", () => {
  const buy = guardPrice(quoteBuy(book, {spend: 11n * G}), 100, "buy");
  assert.ok(buy.n / buy.d >= 0.06 * 1.01 - 1e-12);
  const sell = guardPrice(quoteSell(book, {spend: 300n * G}), 100, "sell");
  assert.ok(sell.n / sell.d <= 0.03 * 0.99 + 1e-12);
  assert.equal(guardPrice(quoteBuy({asks: [], bids: []}, {spend: 1n}), 100, "buy"), null);
  assert.equal(impactLevel(0.002), "low");
  assert.equal(impactLevel(0.02), "medium");
  assert.equal(impactLevel(0.2), "high");
});

test("spread, depth and grouping", () => {
  assert.ok(Math.abs(spread(book) - 0.01 / 0.045) < 1e-12);
  const d = depthWithin(book, 0.2); // mid 0.045 → bids ≥ 0.036, asks ≤ 0.054
  assert.equal(d.bid, 10n * G);
  assert.equal(d.ask, 5n * G);
  const g = groupLevels(book.asks, "ask", 0.1);
  assert.equal(g.length, 1);
  assert.equal(g[0].alpha, 300n * G);
  assert.equal(g[0].cumSilt, 17n * G);
  assert.ok(isOrdered(book));
  assert.ok(!isOrdered({bids: [...book.bids].reverse(), asks: book.asks}));
  const next = {bids: [{...book.bids[0], amount: 12n * G}, book.bids[1]], asks: book.asks.slice(1)};
  assert.equal(bookChanges(book, next).get("bids:1/25"), "up");
});

test("yearly staking rate: simple, after commission, falls as stake grows", async () => {
  const {yearlyRate, formatRate} = await import("./units.mjs");
  const G = 1_000_000_000n, day = 7_200n * G;
  assert.equal(yearlyRate(day, 0n), null);
  const a = yearlyRate(day, 61_402n * G, 0.05);
  assert.ok(Math.abs(a - 7200 * 365 * 0.95 / 61402) < 1e-9);
  assert.equal(formatRate(a), "—"); // above 1,000% is not shown
  assert.equal(formatRate(9.99), "999%");
  assert.ok(yearlyRate(day, 1_000_000n * G) < yearlyRate(day, 100_000n * G));
  assert.equal(formatRate(yearlyRate(day, 40_000_000n * G)), "6.6%");
  assert.ok(yearlyRate(day, 1000n * G, 0.1) < yearlyRate(day, 1000n * G, 0));
});

test("a lone offer far from the last trade price is flagged even though book impact is 0%", () => {
  const G = 1_000_000_000n;
  const book = {asks: [{price: {n: 100, d: 1}, amount: String(5n * G)}], bids: []};
  const q = quoteBuy(book, {receive: 2n * G});
  assert.equal(q.impact, 0);
  const e = effectiveImpact(q, {n: 1, d: 1});
  assert.ok(e.impact > 50);
  assert.equal(impactLevel(e.impact), "high");
  assert.equal(effectiveImpact(q, null).impact, 0);
});

test("price impact keeps its sign against the last trade: better than last is not worse", () => {
  const G = 1_000_000_000n;
  const asks = {asks: [{price: {n: 1, d: 1}, amount: String(5n * G)}], bids: []};
  const buy = quoteBuy(asks, {receive: 2n * G});
  assert.ok(effectiveImpact(buy, {n: 2, d: 1}).vsLast < 0);   // buying at 1 when the last trade was 2: better
  assert.equal(effectiveImpact(buy, {n: 2, d: 1}).impact, 0);
  assert.ok(effectiveImpact(buy, {n: 1, d: 2}).vsLast > 0);   // worse
  const bids = {asks: [], bids: [{price: {n: 1, d: 1}, amount: String(5n * G)}]};
  const sell = quoteSell(bids, {spend: 2n * G});
  assert.ok(effectiveImpact(sell, {n: 2, d: 1}).vsLast > 0);  // selling at 1 when last was 2: worse
  assert.ok(effectiveImpact(sell, {n: 1, d: 2}).vsLast < 0);
});

test("own offers are removed from the book before quoting; they are named as cancelled", () => {
  const G = 1_000_000_000n, p1 = {n: 1, d: 1}, p2 = {n: 2, d: 1};
  const book = {asks: [{price: p1, amount: String(3n * G), offers: 2}, {price: p2, amount: String(5n * G), offers: 1}], bids: []};
  const mine = [{id: 7, netuid: 1, side: "Sell", price: p1, amount: String(3n * G)}];
  assert.equal(quoteBuy(book, {receive: 3n * G}).worst.n, 1);          // counting your own offer would quote too low a price
  const own = excludeOwn(book, "buy", mine);
  assert.equal(own.asks.length, 1);                                    // the whole level was mine
  assert.equal(quoteBuy(own, {receive: 3n * G}).worst.n, 2);
  assert.equal(excludeOwn(book, "buy", [{...mine[0], amount: String(1n * G)}]).asks[0].amount, 2n * G);
  assert.deepEqual(excludeOwn(book, "sell", mine).asks, book.asks);   // a sell order trades against bids; asks are untouched
  assert.equal(ownCrossed(mine, "buy", p2).length, 1);
  assert.equal(ownCrossed(mine, "buy", {n: 1, d: 2}).length, 0);
});

test("subnet names: the netuid typed into a name is dropped, and the icon is a plain letter", async () => {
  const {cleanSubnetName, subnetLetter} = await import("./units.mjs");
  assert.equal(cleanSubnetName("Cast C SN12", 12), "Cast C");
  assert.equal(cleanSubnetName("Stocktensor", 1), "Stocktensor");
  assert.equal(cleanSubnetName("SN3 Science", 3), "Science");
  assert.equal(subnetLetter({ticker: "FERN"}), "F");
  assert.equal(subnetLetter({ticker: null, name: "Cast C", netuid: 12}), "C");
  assert.equal(subnetLetter({ticker: null, name: "", netuid: 4}), "#");
});
