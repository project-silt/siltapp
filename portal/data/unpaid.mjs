// Which daily reward rounds still wait for a payout, worked out from the chain (not from the indexer).
// A round is "unpaid" for an account when one of the validators it backs has a page of payouts for that round
// that nobody has paid yet AND the account is in that page. Rewards can be paid for 84 rounds, then they expire.
export const PAYOUT_ROUNDS = 84;

/**
 * read = {
 *   overviews(pairs)  -> for each [era, validator]: number of payout pages (0 or null: validator had nothing that round)
 *   claimed(pairs)    -> for each [era, validator]: array of page numbers already paid
 *   pages(triples)    -> for each [era, validator, page]: the page's raw bytes as a hex string, or null
 * }
 * accountHex = the account's 32 raw bytes as lowercase hex (no 0x).
 * Returns [{era, validator}] oldest round first. Throws if the chain can't be read (the caller says "unknown").
 */
export async function findUnpaid({accountHex, targets, activeEra, read, rounds = PAYOUT_ROUNDS}) {
  const first = Math.max(0, activeEra - rounds + 1), pairs = [];
  for (let era = first; era < activeEra; era++) for (const v of targets) pairs.push([era, v]);
  if (!pairs.length) return [];
  const counts = await read.overviews(pairs);
  const live = pairs.map((p, i) => ({p, total: counts[i] ?? 0})).filter(x => x.total > 0);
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
  wanted.forEach(([era, v], i) => { if (raw[i] && raw[i].toLowerCase().includes(accountHex)) out.set(era + ":" + v, {era, validator: v}); });
  return [...out.values()].sort((a, b) => a.era - b.era);
}
