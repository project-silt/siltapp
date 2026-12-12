// Amounts and prices for the portal. Exact: amounts are BigInt grains (10^9 per SILT or alpha),
// prices are fractions {n, d} (u32 each) of SILT per alpha, as `Price` in pallet-silt-orderbook.
// Both tokens have 9 decimals, so the grain ratio equals the token ratio.

export const DECIMALS = 9;
export const GRAIN = 10n ** 9n;
export const U32 = 0xffffffffn;

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

/** Parse a decimal token amount ("12.5") into grains. Returns null when invalid or negative. */
export function parseAmount(text) {
  const s = String(text ?? "").trim().replace(/[,_\s]/g, "");
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2]) || (m[2] ?? "").length > DECIMALS) return null;
  return BigInt(m[1] || "0") * GRAIN + BigInt((m[2] ?? "").padEnd(DECIMALS, "0") || "0");
}

/** Grains → decimal string. `dp` caps the decimals shown (rounded down); separators optional. */
export function formatAmount(grains, {dp = 4, group = true, min = 0} = {}) {
  const g = BigInt(grains);
  const neg = g < 0n, v = neg ? -g : g;
  let whole = (v / GRAIN).toString();
  let frac = (v % GRAIN).toString().padStart(DECIMALS, "0").slice(0, dp).replace(/0+$/, "");
  if (frac.length < min) frac = frac.padEnd(min, "0");
  if (group) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "−" : "") + whole + (frac ? "." + frac : "");
}

/** Short form for big totals: 18,402 · 1.2M. */
export function formatCompact(grains) {
  const tokens = Number(BigInt(grains) / (GRAIN / 1000n)) / 1000;
  if (Math.abs(tokens) >= 1e6) return (tokens / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (Math.abs(tokens) >= 1e4) return Math.round(tokens).toLocaleString("en-US");
  return formatAmount(grains, {dp: Math.abs(tokens) >= 1 ? 2 : 4, min: Math.abs(tokens) >= 1 ? 2 : 0});
}

export function price(n, d) {
  const N = BigInt(n), D = BigInt(d);
  if (N <= 0n || D <= 0n || N > U32 || D > U32) throw new RangeError("Price out of range.");
  const g = gcd(N, D);
  return {n: Number(N / g), d: Number(D / g)};
}

export const priceValue = p => p.n / p.d;
export const samePrice = (a, b) => BigInt(a.n) * BigInt(b.d) === BigInt(b.n) * BigInt(a.d);
/** -1, 0 or 1. */
export function comparePrice(a, b) {
  const l = BigInt(a.n) * BigInt(b.d), r = BigInt(b.n) * BigInt(a.d);
  return l < r ? -1 : l > r ? 1 : 0;
}

/**
 * Best u32 fraction for the exact rational num/den, never above it when `round` is "down" and
 * never below it when "up" (so a guard price never loosens). Uses continued fractions.
 */
export function fitPrice(num, den, round = "nearest") {
  let N = BigInt(num), D = BigInt(den);
  if (N <= 0n || D <= 0n) throw new RangeError("Price must be positive.");
  const g = gcd(N, D); N /= g; D /= g;
  if (N <= U32 && D <= U32) return {n: Number(N), d: Number(D)};
  // Convergents of N/D, stopping before either term leaves u32.
  let [p0, q0, p1, q1] = [0n, 1n, 1n, 0n], a = N, b = D;
  const cands = [];
  while (b) {
    const t = a / b;
    const p2 = t * p1 + p0, q2 = t * q1 + q0;
    if (p2 > U32 || q2 > U32) {
      // Best semiconvergent that still fits.
      const k = [p2 > U32 ? (U32 - p0) / p1 : t, q2 > U32 ? (U32 - q0) / q1 : t].reduce((x, y) => x < y ? x : y);
      if (k > 0n) cands.push([k * p1 + p0, k * q1 + q0]);
      break;
    }
    cands.push([p2, q2]);
    [p0, q0, p1, q1] = [p1, q1, p2, q2];
    [a, b] = [b, a % b];
  }
  if (!cands.length) throw new RangeError("Price out of range.");
  const cmp = ([p, q]) => { const l = p * D, r = N * q; return l < r ? -1 : l > r ? 1 : 0; };
  let ok = cands.filter(c => c[0] > 0n && (round === "down" ? cmp(c) <= 0 : round === "up" ? cmp(c) >= 0 : true));
  if (!ok.length) {
    // Fall back to the coarsest one-sided bound.
    if (round === "up") ok = [[(N + D - 1n) / D || 1n, 1n]].filter(c => c[0] <= U32);
    else ok = [[1n, (D + N - 1n) / N]].filter(c => c[1] <= U32);
    if (!ok.length) throw new RangeError("Price out of range.");
  }
  const err = ([p, q]) => { const e = p * D - N * q; return (e < 0n ? -e : e) * 1n; };
  ok.sort((x, y) => { const ex = err(x) * y[1], ey = err(y) * x[1]; return ex < ey ? -1 : ex > ey ? 1 : 0; });
  const [p, q] = ok[0];
  return {n: Number(p), d: Number(q)};
}

/** "0.0512" → {n: 64, d: 1250}. Null when invalid or zero. */
export function parsePrice(text, round = "nearest") {
  const g = parseAmount(text);
  if (g === null || g === 0n) return null;
  try { return fitPrice(g, GRAIN, round); } catch { return null; }
}

/** Price × factor (bps, 10000 = ×1) rounded in the given direction. */
export function scalePrice(p, bps, round) {
  return fitPrice(BigInt(p.n) * BigInt(bps), BigInt(p.d) * 10000n, round);
}

/** Display a price with `sig` significant figures (at least 2 decimals). */
export function formatPrice(p, sig = 5) {
  if (!p) return "—";
  const v = priceValue(p);
  if (v === 0) return "0";
  const decimals = Math.max(2, Math.min(9, sig - 1 - Math.floor(Math.log10(Math.abs(v)))));
  return v.toLocaleString("en-US", {minimumFractionDigits: decimals, maximumFractionDigits: decimals});
}

/** SILT grains for `alpha` grains at price p. */
export const siltFor = (alpha, p, round = "down") => {
  const x = BigInt(alpha) * BigInt(p.n), d = BigInt(p.d);
  return round === "up" ? (x + d - 1n) / d : x / d;
};
/** Alpha grains bought with `silt` grains at price p. */
export const alphaFor = (silt, p, round = "down") => {
  const x = BigInt(silt) * BigInt(p.d), n = BigInt(p.n);
  return round === "up" ? (x + n - 1n) / n : x / n;
};

export const formatPercent = (x, dp = 2) => (x === null || x === undefined || !isFinite(x)) ? "—" :
  (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(dp) + "%";

// ADDRESS-WORDING.md: silt_AgQH…7Q4q / 5EPaW…kA3Yo (hashes use the 5…5 form too).
export const shortAddress = a => !a ? "" : a.startsWith("silt_") ? a.slice(0, 9) + "…" + a.slice(-4) : a.length > 14 ? a.slice(0, 5) + "…" + a.slice(-5) : a;

// Subnet names are set by their owners on the chain. Shown as "SN12 · Name", so a netuid typed into the
// name ("Cast C SN12") is dropped, and the icon is a plain letter (Greek-letter glyphs read as noise).
export const cleanSubnetName = (name, netuid) => String(name ?? "").replace(new RegExp(`\\s*\\b(?:SN|subnet)\\s*#?${netuid ?? "\\d+"}\\b`, "gi"), "").replace(/\s{2,}/g, " ").trim();
export const subnetLetter = m => (String(m?.ticker ?? cleanSubnetName(m?.name, m?.netuid) ?? "").match(/[A-Za-z0-9]/)?.[0] ?? "#").toUpperCase();

// Staking return as a simple yearly rate (no compounding): what the fixed daily staking reward
// pays over a year, after the validator's commission, spread over everything staked now.
// Falls as more SILT is staked. Returns a fraction (12.5 = 1,250%), or null with nothing staked.
export function yearlyRate(dailyReward, totalStaked, commission = 0) {
  if (!(totalStaked > 0n)) return null;
  return Number(dailyReward) * 365 * (1 - commission) / Number(totalStaked);
}
// 0.071 → "7.1%", 42.8 → "4,280%".
// Above 1,000% a year the figure only reads as a scam (very little is staked), so it shows "—" and says why.
export const RATE_TOO_HIGH = "Not meaningful while little SILT is staked.";
export const rateTooHigh = x => x !== null && x !== undefined && isFinite(x) && x > 10;
export const formatRate = x => x === null || x === undefined || !isFinite(x) || rateTooHigh(x) ? "—"
  : (x * 100).toLocaleString("en-US", {maximumFractionDigits: x * 100 >= 100 ? 0 : 1}) + "%";
