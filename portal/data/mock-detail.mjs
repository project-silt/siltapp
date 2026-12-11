// Mock-chain data for the taostats-style pages: neurons, settings, emission, registration costs,
// holders and the rich list. Deterministic per subnet, so the walkthrough and screenshots are stable.
const addr = (tag, i) => ("5Mock" + tag + String(i).padStart(2, "0") + "x".repeat(48)).slice(0, 48);

export function mockDetail({G, head, markets, validators, burn, blockMs}) {
  const rnd = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const detail = netuid => {
    const r = rnd(netuid * 7919 + 13), m = markets.get(netuid);
    const count = 12, vcount = 3, block = head().best;
    const neurons = Array.from({length: count}, (_, uid) => {
      const validator = uid < vcount, stake = validator ? BigInt(Math.round((9000 - uid * 2500) * r() + 800)) * G : BigInt(Math.round(40 * r())) * G;
      const own = validator ? stake * BigInt(30 + Math.round(r() * 40)) / 100n : null;
      return {uid, hotkey: validator && validators[uid] ? validators[uid].stash : addr("hk" + netuid + "u", uid), coldkey: addr("ck" + netuid + "u", uid), validator, active: uid !== 7,
        stake, incentive: validator ? 0 : (uid === 7 ? 0 : 0.02 + r() * 0.2), dividends: validator ? 0.1 + r() * 0.3 : 0, consensus: validator ? 0 : 0.1 + r() * 0.8, vtrust: validator ? 0.8 + r() * 0.2 : 0,
        emission: BigInt(Math.round((validator ? 210 : 60) * r() + 20)) * G, lastUpdate: block - Math.round(r() * (uid === 7 ? 25000 : 900)),
        take: validator ? [18, 9, 5][uid] : null, childTake: validator ? 0 : null,
        children: uid === 1 ? [{proportion: 40, hotkey: validators[0]?.stash ?? addr("hk" + netuid + "u", 0)}] : [], parents: uid === 0 ? [{proportion: 40, hotkey: addr("hk" + netuid + "u", 1)}] : [],
        own, delegated: validator ? stake - own : null};
    });
    return {netuid, block,
      settings: {tempo: 360, maxUids: 256, uids: count, immunity: 5000, commitReveal: netuid % 2 === 0, weightsRateLimit: 100, kappa: 0.5, activityCutoff: 5000, minWeights: 1, maxWeights: 1,
        burn: 500_000n, minBurn: 500_000n, maxBurn: 100n * G, burnHalfLife: 1440, minNonImmune: 10},
      emission: {enabled: netuid !== 6, ownerCutEnabled: true, split: {burn: 0, recycle: 0, owner: 18, validators: 41, miners: 41}, ownerCut: 18, lastEpochBlock: block - 130, tempo: 360, pendingValidator: 52n * G, pendingOwner: 22n * G},
      neurons, ticker: m?.ticker};
  };
  const holders = new Map();
  const holdersFor = netuid => {
    const r = rnd(netuid * 104729 + 7);
    return Array.from({length: 15}, (_, i) => { const staked = BigInt(Math.round((60000 / (i + 1) ** 1.3) * (0.6 + r() * 0.8))) * G, free = BigInt(Math.round(r() * 3000)) * G;
      return {address: i === 0 ? "5Fh3pXq9LmMockMainAccountxxxxxxxxxxxxxxxxxxxxxxx".slice(0, 48) : addr("hold" + netuid + "n", i), staked, free, total: staked + free}; }).sort((a, b) => (b.total > a.total) - (b.total < a.total));
  };
  return {
    registrationSchedule: () => ({paid: 8n * G, lastBlock: head().best - 5000, interval: 201_600, floor: G, spacing: 28_800, block: head().best, blockMs}),
    neuronCosts: async () => new Map([...markets.keys()].map(n => [n, {burn: BigInt(250_000 + (n % 5) * 125_000), min: 250_000n, max: 100n * G, open: n !== 6}])),
    networkSeries: async (n = 90) => {
      const DAY = 86_400_000, today = Math.floor(Date.now() / DAY), days = [], snapshots = [];
      for (let i = n - 1; i >= 0; i--) { const k = n - i; days.push({day: today - i, txs: 300 + k * 9 + (k * 37) % 90, active: 40 + k + (k * 11) % 17}); }
      for (let i = n * 24 - 1; i >= 0; i--) { const k = n * 24 - i; snapshots.push({time: Date.now() - i * 3_600_000, block: head().best - i * 1200, issuance: (2_000_000n + BigInt(k) * 55n) * G, staked: (500_000n + BigInt(k) * 40n + BigInt((k * 7) % 300)) * G}); }
      return {days, snapshots};
    },
    emissionHistory: async netuid => { const t = Date.now(), b = head().best; return markets.has(netuid) ? [
      {kind: "split", block: b - 61000, time: t - 61000 * blockMs, split: {burn: 0, recycle: 0, owner: 18, validators: 41, miners: 41}},
      {kind: "split", block: b - 22000, time: t - 22000 * blockMs, split: {burn: 0, recycle: 0, owner: 10, validators: 45, miners: 45}},
      {kind: "enabled", block: b - 9000, time: t - 9000 * blockMs, enabled: false}, {kind: "enabled", block: b - 8800, time: t - 8800 * blockMs, enabled: true}] : []; },
    subnetDetail: async netuid => markets.has(netuid) ? detail(netuid) : null,
    alphaHolders: async () => { for (const n of markets.keys()) if (!holders.has(n)) holders.set(n, holdersFor(n)); return holders; },
    richList: async () => { const r = rnd(99); const rows = Array.from({length: 40}, (_, i) => { const total = BigInt(Math.round(2_500_000 / (i + 1) ** 1.1 * (0.7 + r() * 0.6))) * G;
        return {address: i === 0 ? "5Fh3pXq9LmMockMainAccountxxxxxxxxxxxxxxxxxxxxxxx".slice(0, 48) : addr("rich", i), free: total * 9n / 10n, reserved: total / 10n, total}; }).sort((a, b) => (b.total > a.total) - (b.total < a.total));
      return {accounts: 412, issuance: 4_773_000n * G, rows}; },
  };
}
