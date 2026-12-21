// SQLite store for the market indexer: trades, per-account activity and staking rewards from
// finalized Silt v2 blocks. Everything here is public chain data and can be rebuilt by re-indexing.
import {DatabaseSync} from "node:sqlite";

const K = 1_000_000; // block * K + event index orders trades within the chain

export function openStore(path = ":memory:", {log = () => {}} = {}) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS trades (
      block INTEGER NOT NULL, idx INTEGER NOT NULL, time INTEGER NOT NULL, netuid INTEGER NOT NULL,
      pn INTEGER NOT NULL, pd INTEGER NOT NULL, price REAL NOT NULL, alpha INTEGER NOT NULL, silt INTEGER NOT NULL,
      side TEXT NOT NULL, maker TEXT NOT NULL, taker TEXT NOT NULL, maker_offer TEXT, taker_offer TEXT,
      PRIMARY KEY (block, idx));
    -- Every read below is an index seek or a bounded range: none grows with the whole history
    -- (indexer.test.mjs times each endpoint on 60k trades). Block order and time order agree.
    DROP INDEX IF EXISTS trades_market;
    CREATE INDEX IF NOT EXISTS trades_market_seq ON trades (netuid, time, block, idx);
    CREATE INDEX IF NOT EXISTS trades_time ON trades (time);
    -- The newest trade per market, kept on write (one row per market).
    CREATE TABLE IF NOT EXISTS last_trade (netuid INTEGER PRIMARY KEY, block INTEGER NOT NULL, idx INTEGER NOT NULL, price REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS activity (
      account TEXT NOT NULL, block INTEGER NOT NULL, idx INTEGER NOT NULL, seq INTEGER NOT NULL, time INTEGER NOT NULL,
      hash TEXT, kind TEXT NOT NULL, summary TEXT NOT NULL, fee INTEGER, failed INTEGER NOT NULL DEFAULT 0, change TEXT,
      PRIMARY KEY (account, block, idx, seq));
    CREATE TABLE IF NOT EXISTS rewards (
      account TEXT NOT NULL, block INTEGER NOT NULL, idx INTEGER NOT NULL, era INTEGER NOT NULL,
      validator TEXT, amount INTEGER NOT NULL, PRIMARY KEY (account, block, idx));
    CREATE INDEX IF NOT EXISTS rewards_era ON rewards (account, era);
    CREATE INDEX IF NOT EXISTS activity_newest ON activity (account, block DESC, idx DESC, seq ASC);
    CREATE INDEX IF NOT EXISTS activity_hash ON activity (hash);
    -- Per UTC day: signed transactions and distinct signing accounts (day = ms / 86400000).
    CREATE TABLE IF NOT EXISTS days (day INTEGER PRIMARY KEY, txs INTEGER NOT NULL, active INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS day_accounts (day INTEGER NOT NULL, account TEXT NOT NULL, PRIMARY KEY (day, account)) WITHOUT ROWID;
    -- Supply and total staked, sampled about once an hour (the indexer reads them from the node).
    CREATE TABLE IF NOT EXISTS snapshots (time INTEGER PRIMARY KEY, block INTEGER NOT NULL, issuance INTEGER NOT NULL, staked INTEGER NOT NULL);
    -- Subnet emission-split and on/off changes.
    CREATE TABLE IF NOT EXISTS changes (netuid INTEGER NOT NULL, block INTEGER NOT NULL, idx INTEGER NOT NULL, time INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (netuid, block, idx));
  `);
  // A database from before `change`: add the column. Old rows stay null (not recorded) until a reindex.
  if (!db.prepare("PRAGMA table_info(activity)").all().some(c => c.name === "change")) db.exec("ALTER TABLE activity ADD COLUMN change TEXT");
  // A database from before `partial` (a batch where some steps failed): add the column; old rows stay null until a reindex.
  if (!db.prepare("PRAGMA table_info(activity)").all().some(c => c.name === "partial")) db.exec("ALTER TABLE activity ADD COLUMN partial TEXT");
  // A database from before `from`/`to` (the other side of a transfer, in full): add the columns; old rows stay null until a reindex.
  for (const c of ["from_addr", "to_addr"]) if (!db.prepare("PRAGMA table_info(activity)").all().some(r => r.name === c)) db.exec(`ALTER TABLE activity ADD COLUMN ${c} TEXT`);
  const q = sql => { const s = db.prepare(sql); s.setReadBigInts(true); return s; };
  const getMeta = q("SELECT value FROM meta WHERE key = ?"), setMeta = q("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
  const addTrade = q(`INSERT OR REPLACE INTO trades (block, idx, time, netuid, pn, pd, price, alpha, silt, side, maker, taker, maker_offer, taker_offer)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const addActivity = q(`INSERT OR REPLACE INTO activity (account, block, idx, seq, time, hash, kind, summary, fee, failed, change, partial, from_addr, to_addr) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const addReward = q("INSERT OR REPLACE INTO rewards (account, block, idx, era, validator, amount) VALUES (?, ?, ?, ?, ?, ?)");
  // A database from before last_trade: fill it once, using the index.
  if (!db.prepare("SELECT 1 FROM last_trade LIMIT 1").get() && db.prepare("SELECT 1 FROM trades LIMIT 1").get()) {
    const t = Date.now();
    db.exec(`
    INSERT INTO last_trade (netuid, block, idx, price)
    SELECT n.netuid, t.block, t.idx, t.price FROM (SELECT DISTINCT netuid FROM trades) n
    JOIN trades t ON t.rowid = (SELECT rowid FROM trades WHERE netuid = n.netuid ORDER BY time DESC, block DESC, idx DESC LIMIT 1)`);
    log(`filled last_trade once: ${db.prepare("SELECT COUNT(*) AS n FROM last_trade").get().n} markets in ${Date.now() - t} ms`);
  }
  const addDay = q("INSERT INTO days (day, txs, active) VALUES (?, ?, 0) ON CONFLICT (day) DO UPDATE SET txs = txs + excluded.txs");
  const addDayAccount = db.prepare("INSERT OR IGNORE INTO day_accounts (day, account) VALUES (?, ?)");
  const bumpActive = q("UPDATE days SET active = active + ? WHERE day = ?");
  const addChange = q("INSERT OR REPLACE INTO changes (netuid, block, idx, time, kind, data) VALUES (?, ?, ?, ?, ?, ?)");
  const addSnapshot = q("INSERT OR REPLACE INTO snapshots (time, block, issuance, staked) VALUES (?, ?, ?, ?)");
  const lastSnapshot = q("SELECT time FROM snapshots ORDER BY time DESC LIMIT 1");
  const daysSince = q("SELECT day, txs, active FROM days WHERE day >= ? ORDER BY day");
  const snapsSince = q("SELECT time, block, issuance, staked FROM snapshots WHERE time >= ? ORDER BY time");
  const changesOf = q("SELECT block, time, kind, data FROM changes WHERE netuid = ? ORDER BY block DESC, idx DESC LIMIT 200");
  const setLast = q(`INSERT INTO last_trade (netuid, block, idx, price) VALUES (?, ?, ?, ?)
    ON CONFLICT (netuid) DO UPDATE SET block = excluded.block, idx = excluded.idx, price = excluded.price
    WHERE excluded.block > last_trade.block OR (excluded.block = last_trade.block AND excluded.idx >= last_trade.idx)`);
  const recentTrades = q("SELECT * FROM trades WHERE netuid = ? ORDER BY time DESC, block DESC, idx DESC LIMIT ?");
  const buckets = q(`SELECT time / ? AS b, MIN(price) AS lo, MAX(price) AS hi, SUM(silt) AS vol, COUNT(*) AS n,
      MIN(block * ${K} + idx) AS f, MAX(block * ${K} + idx) AS l
    FROM trades WHERE netuid = ? AND time >= ? GROUP BY b ORDER BY b`);
  const priceAt = q("SELECT price FROM trades WHERE block = ? AND idx = ?");
  const stats24 = q(`SELECT netuid, MIN(price) AS lo, MAX(price) AS hi, SUM(silt) AS vol, COUNT(*) AS n,
      MIN(block * ${K} + idx) AS f, MAX(block * ${K} + idx) AS l
    FROM trades INDEXED BY trades_time WHERE time >= ? GROUP BY netuid`);
  const before = q("SELECT price FROM trades WHERE netuid = ? AND time < ? ORDER BY time DESC, block DESC, idx DESC LIMIT 1");
  const lastAny = q("SELECT netuid, price FROM last_trade");
  const txByHash = q("SELECT block, idx, account FROM activity WHERE hash = ? AND seq = 0 LIMIT 1");
  const activityOf = q("SELECT * FROM activity WHERE account = ? ORDER BY block DESC, idx DESC, seq ASC LIMIT ?");
  const rewardsOf = q(`SELECT era, validator, SUM(amount) AS amount, MAX(block) AS block FROM rewards WHERE account = ?
    GROUP BY era, validator ORDER BY era DESC LIMIT ?`);
  const price = (key) => { const r = priceAt.get(Number(key / BigInt(K)), Number(key % BigInt(K))); return r ? r.price : null; };

  return {
    db,
    meta: key => getMeta.get(key)?.value ?? null,
    setMeta: (key, value) => setMeta.run(key, String(value)),
    // One finalized block, written in one transaction.
    writeBlock({height, hash, time, trades, activity, rewards, changes = []}) {
      db.exec("BEGIN");
      try {
        for (const t of trades) {
          addTrade.run(height, t.idx, time, t.netuid, t.price.n, t.price.d, t.price.n / t.price.d, BigInt(t.alpha), BigInt(t.silt), t.side, t.maker, t.taker, t.makerOffer ?? null, t.takerOffer ?? null);
          setLast.run(t.netuid, height, t.idx, t.price.n / t.price.d);
        }
        for (const a of activity) addActivity.run(a.account, height, a.idx, a.seq ?? 0, time, a.hash ?? null, a.kind, a.summary, a.fee === null || a.fee === undefined ? null : BigInt(a.fee), a.failed ? 1 : 0, a.change ? JSON.stringify(a.change) : null, a.partial ? JSON.stringify(a.partial) : null, a.from ?? null, a.to ?? null);
        for (const r of rewards) addReward.run(r.account, height, r.idx, r.era, r.validator ?? null, BigInt(r.amount));
        for (const c of changes) addChange.run(c.netuid, height, c.idx, time, c.kind, JSON.stringify(c.data));
        const signed = activity.filter(a => a.seq === 0 && a.hash);
        if (signed.length) {
          const day = Math.floor(time / 86_400_000); addDay.run(day, signed.length);
          let fresh = 0; for (const a of signed) fresh += Number(addDayAccount.run(day, a.account).changes);
          if (fresh) bumpActive.run(fresh, day);
        }
        setMeta.run("height", String(height)); setMeta.run("hash", hash); setMeta.run("time", String(time));
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
    trades: (netuid, limit) => recentTrades.all(netuid, limit).map(r => ({
      block: Number(r.block), time: Number(r.time), price: {n: Number(r.pn), d: Number(r.pd)}, alpha: String(r.alpha), silt: String(r.silt),
      side: r.side, maker: r.maker, taker: r.taker})),
    // Candles in seconds for Lightweight Charts; volume in SILT.
    candles(netuid, interval, sinceMs) {
      return buckets.all(BigInt(interval * 1000), netuid, BigInt(Math.floor(sinceMs))).map(b => ({
        time: Number(b.b) * interval, open: price(b.f), high: b.hi, low: b.lo, close: price(b.l),
        volume: Number(b.vol) / 1e9, trades: Number(b.n)}));
    },
    // 24 h stats per market, measured back from the newest indexed block's time.
    markets(nowMs) {
      const since = nowMs - 86_400_000, out = {};
      for (const w of stats24.all(BigInt(Math.floor(since)))) {
        const netuid = Number(w.netuid), open = before.get(netuid, BigInt(Math.floor(since)))?.price ?? price(w.f), close = price(w.l);
        out[netuid] = {change24h: open ? close / open - 1 : null, volume24h: String(w.vol), high24h: w.hi, low24h: w.lo, trades24h: Number(w.n), last: close};
      }
      for (const r of lastAny.all()) {
        const netuid = Number(r.netuid);
        out[netuid] ??= {change24h: 0, volume24h: "0", high24h: null, low24h: null, trades24h: 0, last: r.price};
      }
      return out;
    },
    activity: (account, limit) => activityOf.all(account, limit).map(r => ({
      hash: r.hash, block: Number(r.block), time: Number(r.time), kind: r.kind, summary: r.summary,
      fee: r.fee === null ? null : String(r.fee), failed: !!r.failed, partial: r.partial ? JSON.parse(r.partial) : null, from: r.from_addr ?? null, to: r.to_addr ?? null, change: r.change ? JSON.parse(r.change) : null})),
    rewards: (account, limit) => rewardsOf.all(account, limit).map(r => ({
      era: Number(r.era), validator: r.validator, reward: String(r.amount), stake: null, claimed: true /* the indexer only records payouts that happened; rounds still waiting are found from chain state in portal/data/unpaid.mjs */, block: Number(r.block)})),
    // A signed transaction's place in the chain, from its hash (signed transactions only).
    tx(hash) { const r = txByHash.get(hash); return r ? {hash, block: Number(r.block), idx: Number(r.idx), signer: r.account} : null; },
    snapshotDue: (timeMs, everyMs = 3_600_000) => { const r = lastSnapshot.get(); return !r || timeMs - Number(r.time) >= everyMs; },
    addSnapshot: (time, block, issuance, staked) => addSnapshot.run(time, block, BigInt(issuance), BigInt(staked)),
    // Daily series for the network charts, newest `days` days (today is partial).
    network(nowMs, days = 90) {
      const day0 = Math.floor(nowMs / 86_400_000) - days + 1;
      return {days: daysSince.all(day0).map(r => ({day: Number(r.day), txs: Number(r.txs), active: Number(r.active)})),
        snapshots: snapsSince.all(BigInt(day0 * 86_400_000)).map(r => ({time: Number(r.time), block: Number(r.block), issuance: String(r.issuance), staked: String(r.staked)}))};
    },
    changes: netuid => changesOf.all(netuid).map(r => ({block: Number(r.block), time: Number(r.time), kind: r.kind, ...(r.kind === "split" ? {split: JSON.parse(r.data)} : JSON.parse(r.data))})),
    close: () => db.close(),
  };
}
