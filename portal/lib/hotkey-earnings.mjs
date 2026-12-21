// What a hotkey earns on a subnet, as plain functions (the same maths and words as Silt Wallet 4.4.3, chain/hotkeyEarnings.ts).
// Amounts are bigint grains. A payout's tokens are repeated for a day: 28,800 blocks a day, one payout every `tempo` blocks.

export const BLOCKS_PER_DAY = 28_800n;

export const perDayFrom = (perPayout, tempo) => (tempo > 0 ? (perPayout * BLOCKS_PER_DAY) / BigInt(tempo) : 0n);

/** Subnet-token grains at a price of n/d SILT per token, rounded down; null if there is no price. */
export const siltValue = (grains, price) => (price && Number(price.d) ? (grains * BigInt(price.n)) / BigInt(price.d) : null);

/** A share out of 65,535 (the chain's u16 fractions) as a fraction 0..1. */
export const perU16 = v => Number(v) / 65535;

/**
 * One hotkey on one subnet from the subnet's vectors (indexed by uid): its role (a validator permit makes it a validator,
 * without one it is a miner), its shares of the last payout, and the day's estimate.
 */
export function earningsOf({netuid, uid, permits, incentives, dividends, emissions, tempo, price}) {
  const perPayout = BigInt(emissions?.[uid] ?? 0n);
  const perDay = perDayFrom(perPayout, tempo);
  return {netuid, uid, role: permits?.[uid] === true ? "validator" : "miner", incentive: perU16(incentives?.[uid] ?? 0), dividends: perU16(dividends?.[uid] ?? 0),
    perPayout, tempo, perDay, perDaySilt: siltValue(perDay, price)};
}

/** "Earning about 12.5000 SN8 a day as a miner." in plain words; `shown` is the amount already formatted. */
export function earningText({role, perDay}, shown, unit) {
  const as = role === "validator" ? "a validator" : "a miner";
  if (!(perDay > 0n)) return `Registered as ${as}. The last payout gave it nothing.`;
  return `Earning about ${shown} ${unit} a day as ${as}.`;
}
