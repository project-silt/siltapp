import {MILESTONES, MINED_SUPPLY_GRAINS, TARGET_BLOCK_MS} from "./config.mjs";

// Estimates for upcoming heights. avgBlockMs comes from on-chain timestamps.
export function milestoneEstimates(height, avgBlockMs, nowMs = Date.now()) {
  const ms = Number.isFinite(avgBlockMs) && avgBlockMs > 0 ? avgBlockMs : TARGET_BLOCK_MS;
  const rows = [
    {key: "bridge", height: MILESTONES.bridge, title: "Network upgrade (version 47)",
      detail: "Anyone running a node needs version 47 by now. Older nodes stop following the chain."},
    {key: "lastMined", height: MILESTONES.lastMined, title: "Last mined block: mining ends",
      detail: "Mining ends after about 100,000 SILT. Silt v2 starts at block 400,001: SILT can then be staked and traded, and balances carry over. It begins with one validator run by the founder; more join after multi-validator testing, target early January."},
  ];
  return rows.map(row => {
    const remaining = Math.max(0, row.height - height);
    return {...row, remaining, reached: remaining === 0, etaMs: nowMs + remaining * ms,
      progress: Math.min(1, Math.max(0, height / row.height))};
  });
}

export function countdownParts(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {days: Math.floor(total / 86400), hours: Math.floor(total / 3600) % 24,
    minutes: Math.floor(total / 60) % 60, seconds: total % 60};
}

// Share of the 100,000 SILT that proof of work issues, as basis points (0 to 10,000).
export function minedShareBps(minedGrains) {
  const mined = BigInt(minedGrains);
  if (mined <= 0n) return 0;
  if (mined >= MINED_SUPPLY_GRAINS) return 10000;
  return Number(mined * 10000n / MINED_SUPPLY_GRAINS);
}

// Average milliseconds per block between two timestamped heights.
export function averageBlockMs(newer, older) {
  if (!newer || !older || !(newer.height > older.height)) return null;
  if (!Number.isSafeInteger(newer.timestampMs) || !Number.isSafeInteger(older.timestampMs)) return null;
  const ms = (newer.timestampMs - older.timestampMs) / (newer.height - older.height);
  return ms > 0 ? ms : null;
}

// Producer counts → sorted shares with the tail folded into "others".
export function distribution(counts, top = 8) {
  const rows = [...counts].map(([account, blocks]) => ({account, blocks}))
    .sort((a, b) => b.blocks - a.blocks || a.account.localeCompare(b.account));
  const total = rows.reduce((sum, row) => sum + row.blocks, 0);
  const shown = rows.slice(0, top);
  const rest = rows.slice(top);
  const others = rest.length ? {accounts: rest.length, blocks: rest.reduce((sum, row) => sum + row.blocks, 0)} : null;
  return {total, active: rows.length, rows: shown, others};
}
