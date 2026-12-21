// Order book maths for the portal (pure). A book is
//   {bids: [{price, amount, offers}], asks: [{price, amount, offers}]}
// as OrderBookRuntimeApi.book returns it: bids best (highest) first with `amount` in SILT grains
// (the escrow), asks best (lowest) first with `amount` in alpha grains. Prices are {n, d}.
import {alphaFor, siltFor, priceValue, scalePrice, comparePrice} from "./units.mjs";

export const bestBid = book => book?.bids?.[0]?.price ?? null;
export const bestAsk = book => book?.asks?.[0]?.price ?? null;

export function midPrice(book) {
  const b = bestBid(book), a = bestAsk(book);
  if (b && a) return (priceValue(b) + priceValue(a)) / 2;
  return null;
}

/** Spread as a fraction of the mid price, or null when a side is empty. */
export function spread(book) {
  const b = bestBid(book), a = bestAsk(book), m = midPrice(book);
  return b && a && m ? (priceValue(a) - priceValue(b)) / m : null;
}

/** SILT grains resting within ±pct of the mid price, per side: {bid, ask}. */
export function depthWithin(book, pct = 0.02) {
  const m = midPrice(book) ?? (bestBid(book) ? priceValue(bestBid(book)) : bestAsk(book) ? priceValue(bestAsk(book)) : null);
  if (m === null) return {bid: 0n, ask: 0n};
  let bid = 0n, ask = 0n;
  for (const l of book.bids) if (priceValue(l.price) >= m * (1 - pct)) bid += BigInt(l.amount);
  for (const l of book.asks) if (priceValue(l.price) <= m * (1 + pct)) ask += siltFor(l.amount, l.price);
  return {bid, ask};
}

/**
 * Quote a market buy against the asks. Give `spend` (SILT grains) or `receive` (alpha grains).
 * Returns {silt, alpha, best, worst, average, impact, complete, levels}.
 */
export function quoteBuy(book, {spend = null, receive = null}) {
  let left = BigInt(spend ?? receive ?? 0), silt = 0n, alpha = 0n, worst = null, levels = 0;
  const best = bestAsk(book);
  for (const l of book?.asks ?? []) {
    if (left <= 0n) break;
    const amount = BigInt(l.amount);
    let takeAlpha;
    if (spend !== null) {
      const cost = siltFor(amount, l.price, "up");
      takeAlpha = left >= cost ? amount : alphaFor(left, l.price);
      if (takeAlpha === 0n) break;
      const paid = left >= cost ? cost : left;
      silt += paid; left -= paid;
    } else {
      takeAlpha = left < amount ? left : amount;
      silt += siltFor(takeAlpha, l.price, "up");
      left -= takeAlpha;
    }
    alpha += takeAlpha; worst = l.price; levels++;
  }
  return summary({silt, alpha, best, worst, levels, complete: left <= 0n, side: "buy"});
}

/** Quote a market sell into the bids. Give `spend` (alpha grains) or `receive` (SILT grains). */
export function quoteSell(book, {spend = null, receive = null}) {
  let left = BigInt(spend ?? receive ?? 0), silt = 0n, alpha = 0n, worst = null, levels = 0;
  const best = bestBid(book);
  for (const l of book?.bids ?? []) {
    if (left <= 0n) break;
    const capacity = alphaFor(l.amount, l.price); // alpha this level can absorb
    if (capacity === 0n) continue;
    let takeAlpha;
    if (spend !== null) {
      takeAlpha = left < capacity ? left : capacity;
      left -= takeAlpha;
    } else {
      const levelSilt = siltFor(capacity, l.price);
      if (left >= levelSilt) { takeAlpha = capacity; left -= levelSilt; }
      else { takeAlpha = alphaFor(left, l.price, "up"); left = 0n; }
    }
    silt += siltFor(takeAlpha, l.price); alpha += takeAlpha; worst = l.price; levels++;
  }
  return summary({silt, alpha, best, worst, levels, complete: left <= 0n, side: "sell"});
}

function summary(q) {
  const average = q.alpha > 0n ? Number(q.silt) / Number(q.alpha) : null;
  const best = q.best ? priceValue(q.best) : null;
  const impact = average !== null && best ? Math.abs(average - best) / best : null;
  return {...q, average, impact};
}

/**
 * The guard (limit) price for a fill-or-cancel market order: the worst level the quote touches,
 * moved by `toleranceBps` against the trader. Rounded so it never tightens below the tolerance.
 */
export function guardPrice(quote, toleranceBps, side) {
  if (!quote?.worst) return null;
  return side === "buy" ? scalePrice(quote.worst, 10000 + toleranceBps, "up")
    : scalePrice(quote.worst, Math.max(1, 10000 - toleranceBps), "down");
}

/**
 * The chain never trades an account against its own offers: it cancels and refunds them instead.
 * So a quote must come from the book WITHOUT the account's own offers. `own` is the account's open
 * offers on this market; `takerSide` is "buy" or "sell". Subtracts them per price level.
 */
export function excludeOwn(book, takerSide, own) {
  if (!book || !own?.length) return book;
  const key = takerSide === "buy" ? "asks" : "bids", ownSide = takerSide === "buy" ? "Sell" : "Buy";
  const levels = [];
  for (const l of book[key] ?? []) {
    const mine = own.filter(o => o.side === ownSide && comparePrice(o.price, l.price) === 0);
    const amount = BigInt(l.amount) - mine.reduce((t, o) => t + BigInt(o.amount), 0n);
    if (amount > 0n) levels.push({...l, amount, offers: Math.max(1, (l.offers ?? 1) - mine.length)});
  }
  return {...book, [key]: levels};
}

/** Own offers an order at `guard` would run into, and so cancel (the chain refunds them). */
export function ownCrossed(own, takerSide, guard) {
  if (!guard || !own?.length) return [];
  return own.filter(o => takerSide === "buy" ? o.side === "Sell" && comparePrice(o.price, guard) <= 0 : o.side === "Buy" && comparePrice(o.price, guard) >= 0);
}

/**
 * How far the average price is from the best price AND from the last trade price, whichever is
 * worse. A lone offer at any price shows 0% against the book, so the last trade is the second check.
 */
export function effectiveImpact(q, last) {
  const vsBook = q?.impact ?? null;
  const l = last ? priceValue(last) : null;
  // Signed against the trader: positive = worse than the last trade, negative = better.
  const vsLast = q?.average != null && l ? (q.side === "sell" ? l - q.average : q.average - l) / l : null;
  if (vsBook === null && vsLast === null) return {impact: null, vsLast: null};
  return {impact: Math.max(vsBook ?? 0, vsLast ?? 0), vsLast};
}

/** Impact level for colour and confirmation: "low" < 1%, "medium" < 5%, else "high". */
export const impactLevel = i => i === null ? "low" : i < 0.01 ? "low" : i < 0.05 ? "medium" : "high";

/**
 * Group levels into price buckets of `step` (a number, SILT). Bids round down, asks round up.
 * Returns [{price (number), alpha (grains), silt (grains), offers, cumAlpha, cumSilt}] best first.
 */
export function groupLevels(levels, side, step = 0) {
  const out = [];
  let cumAlpha = 0n, cumSilt = 0n;
  for (const l of levels ?? []) {
    const v = priceValue(l.price);
    const bucket = step > 0 ? (side === "bid" ? Math.floor(v / step + 1e-9) : Math.ceil(v / step - 1e-9)) * step : v;
    const alpha = side === "bid" ? alphaFor(l.amount, l.price) : BigInt(l.amount);
    const silt = side === "bid" ? BigInt(l.amount) : siltFor(l.amount, l.price);
    const last = out[out.length - 1];
    if (last && Math.abs(last.price - bucket) < Math.max(step, 1e-12) / 2) {
      last.alpha += alpha; last.silt += silt; last.offers += l.offers ?? 1;
      last.exact = last.exact ?? l.price;
    } else out.push({price: bucket, exact: l.price, alpha, silt, offers: l.offers ?? 1});
  }
  for (const g of out) { cumAlpha += g.alpha; cumSilt += g.silt; g.cumAlpha = cumAlpha; g.cumSilt = cumSilt; }
  return out;
}

/** Sensible grouping steps for a price: [exact, 1e-k…]. */
export function groupingSteps(p) {
  if (!p) return [0];
  const mag = Math.floor(Math.log10(priceValue(p)));
  return [0, 10 ** (mag - 3), 10 ** (mag - 2), 10 ** (mag - 1)];
}

/** Cumulative depth for a chart: {bids: [[price, siltCum]], asks: [[price, siltCum]]}, as numbers. */
export function depthCurve(book, maxLevels = 60) {
  const toTokens = g => Number(g) / 1e9;
  const bids = groupLevels(book?.bids?.slice(0, maxLevels), "bid").map(g => [g.price, toTokens(g.cumSilt)]);
  const asks = groupLevels(book?.asks?.slice(0, maxLevels), "ask").map(g => [g.price, toTokens(g.cumSilt)]);
  return {bids, asks};
}

/** Insert or sort-check helper used by the mock and tests: is the book well ordered? */
export function isOrdered(book) {
  for (let i = 1; i < book.bids.length; i++) if (comparePrice(book.bids[i - 1].price, book.bids[i].price) <= 0) return false;
  for (let i = 1; i < book.asks.length; i++) if (comparePrice(book.asks[i - 1].price, book.asks[i].price) >= 0) return false;
  return true;
}

/** Per-level change between two books, for flashing rows: Map key "side:n/d" → "up" | "down" | "new". */
export function bookChanges(prev, next) {
  const changes = new Map();
  if (!prev) return changes;
  for (const side of ["bids", "asks"]) {
    const before = new Map(prev[side].map(l => [l.price.n + "/" + l.price.d, BigInt(l.amount)]));
    for (const l of next[side]) {
      const k = l.price.n + "/" + l.price.d, was = before.get(k), now = BigInt(l.amount);
      if (was === undefined) changes.set(side + ":" + k, "new");
      else if (now > was) changes.set(side + ":" + k, "up");
      else if (now < was) changes.set(side + ":" + k, "down");
    }
  }
  return changes;
}
