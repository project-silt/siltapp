// Which daily reward rounds still wait for a payout, worked out from the chain (not from the indexer).
// A round is "unpaid" for an account when one of the validators it backs has a page of payouts for that round
// that nobody has paid yet AND the account is in that page. Rewards can be paid for 84 rounds, then they expire.
export const PAYOUT_ROUNDS = 84;

/**
 * read = {
 *   overviews(pairs)  -> for each [era, validator]: number of payout pages, or null if the validator had no stake that round
 *   claimed(pairs)    -> for each [era, validator]: array of page numbers already paid
 *   pages(triples)    -> for each [era, validator, page]: the page's raw bytes as a hex string, or null
 * }
 * accountHex = the account's 32 raw bytes as lowercase hex (no 0x).
 * Returns [{era, validator, page}] oldest round first (page = the first unpaid page that holds the account). Throws if the chain can't be read (the caller says "unknown").
 */
export async function findUnpaid({accountHex, targets, activeEra, read, rounds = PAYOUT_ROUNDS, self = null, currentEra = null}) {
  // The chain pays rounds from (CurrentEra - 84); CurrentEra runs one ahead of the active era for part of each day, so count from it.
  const first = Math.max(0, (currentEra ?? activeEra) - rounds), pairs = [];
  for (let era = first; era < activeEra; era++) for (const v of targets) pairs.push([era, v]);
  if (!pairs.length) return [];
  const counts = await read.overviews(pairs);
  // A validator with no backers has no payout pages but still has its own reward, paid with page 0 (the payout service counts max(pages, 1)).
  const live = pairs.map((p, i) => ({p, total: counts[i] == null ? 0 : p[1] === self ? Math.max(counts[i], 1) : counts[i]})).filter(x => x.total > 0);
  if (!live.length) return [];
  const claimed = await read.claimed(live.map(x => x.p));
  const wanted = [];
  live.forEach(({p: [era, v], total}, i) => {
    const done = new Set(claimed[i] ?? []);
    for (let page = 0; page < total; page++) if (!done.has(page)) wanted.push([era, v, page]);
  });
  if (!wanted.length) return [];
  const raw = await read.pages(wanted);
  const out = new Map();
  wanted.forEach(([era, v, page], i) => {
    // The account's own validator reward is paid with page 0 whatever the page holds; anyone else must be listed in an unpaid page.
    const mine = v === self ? page === 0 : raw[i] && raw[i].toLowerCase().includes(accountHex);
    if (mine && !out.has(era + ":" + v)) out.set(era + ":" + v, {era, validator: v, page});
  });
  return [...out.values()].sort((a, b) => a.era - b.era);
}
