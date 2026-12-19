// "Return now" on the Stake page, as plain functions so the wallet can run the same numbers (portal/lib/return-now-vectors.json).
// Amounts are bigint grains (1 SILT = 1e9). A commission is a fraction (0.05 = 5%).

/** Stake-weighted average commission over the ACTIVE validators that have stake behind them. 0 if there are none. */
export function avgCommission(validators) {
  const act = validators.filter(v => v.active && v.backing > 0n);
  const total = act.reduce((s, v) => s + v.backing, 0n);
  return total > 0n ? act.reduce((s, v) => s + v.commission * Number(v.backing), 0) / Number(total) : 0;
}

/** The whole network's return now, as a yearly fraction (the page shows it per day: yearly / 365). null if nothing is staked. */
export function networkYearly({rewardPerDay, totalStaked, validators}) {
  if (!(totalStaked > 0n)) return null;
  return Number(rewardPerDay) * 365 * (1 - avgCommission(validators)) / Number(totalStaked);
}

/**
 * What `amount` would earn each day at today's numbers: the daily reward x its share of the pool (it counts in the pool),
 * after commission. `picks` are the chosen validators (their PLAIN mean commission is used); with none, the stake-weighted average.
 * Returns {perDay (grains, rounded), pct (a day, as a fraction of the amount), yearly (pct x 365)} or null.
 */
export function amountReturn({rewardPerDay, totalStaked, amount, validators, picks = []}) {
  if (!amount || !(amount > 0n) || !(rewardPerDay > 0n)) return null;
  const chosen = picks.length ? picks.map(c => validators.find(v => v.stash === c)).filter(Boolean) : [];
  const c = chosen.length ? chosen.reduce((x, v) => x + v.commission, 0) / chosen.length : avgCommission(validators);
  const perDay = (Number(rewardPerDay) * Number(amount) / (Number(totalStaked) + Number(amount))) * (1 - c);
  const pct = perDay / Number(amount);
  return {perDay: BigInt(Math.round(perDay)), pct, yearly: pct * 365};
}
