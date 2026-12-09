// All indexed data derives from one genesis. Replacing a branch and its account totals is atomic.
import {DatabaseSync} from "node:sqlite";
import {accountId} from "../vendor/address.mjs";

export const HASH = /^0x[0-9a-f]{64}$/;
const HEIGHT = /^(0|[1-9][0-9]{0,9})$/;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function hexId(id) {
  try { return "0x" + accountId(id); }
  catch { throw new HttpError(400, "Enter a Silt receiving address or a 32-byte account ID."); }
}

function transaction(row) {
  return {...JSON.parse(row.details), height: row.height, blockHash: row.blockHash, status: row.status};
}

export class Store {
  constructor(path, genesis) {
    if (!HASH.test(genesis)) throw new Error("Expected a pinned genesis hash.");
    this.genesis = genesis;
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      PRAGMA foreign_keys=ON;
      PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS network(id INTEGER PRIMARY KEY CHECK (id=1), genesis TEXT NOT NULL, finalHeight INTEGER NOT NULL, finalHash TEXT);
      CREATE TABLE IF NOT EXISTS blocks(hash TEXT PRIMARY KEY, height INTEGER NOT NULL, parentHash TEXT NOT NULL, timestampMs INTEGER,
        canonical INTEGER NOT NULL, miner TEXT, reward INTEGER, unlockHeight INTEGER);
      CREATE UNIQUE INDEX IF NOT EXISTS canonical_height ON blocks(height) WHERE canonical=1;
      CREATE INDEX IF NOT EXISTS miner_unlock ON blocks(miner,unlockHeight) WHERE canonical=1 AND miner IS NOT NULL;
      CREATE TABLE IF NOT EXISTS miners(account TEXT PRIMARY KEY, blocks INTEGER NOT NULL, total INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS transactions(blockHash TEXT NOT NULL REFERENCES blocks(hash), extrinsicIndex INTEGER NOT NULL, extrinsicHash TEXT NOT NULL,
        txId TEXT, details TEXT NOT NULL, PRIMARY KEY(blockHash,extrinsicIndex));
      CREATE INDEX IF NOT EXISTS inner_tx ON transactions(txId);
      CREATE INDEX IF NOT EXISTS outer_tx ON transactions(extrinsicHash);
      CREATE TABLE IF NOT EXISTS activity(account TEXT NOT NULL, height INTEGER NOT NULL, seq INTEGER NOT NULL,
        blockHash TEXT NOT NULL REFERENCES blocks(hash), role TEXT NOT NULL, PRIMARY KEY(account,blockHash,seq));
      CREATE INDEX IF NOT EXISTS account_activity ON activity(account,height DESC,seq DESC);
      CREATE INDEX IF NOT EXISTS account_tx ON activity(account,height DESC,seq DESC) WHERE seq>0;
      CREATE INDEX IF NOT EXISTS account_mining ON activity(account,height DESC,seq DESC) WHERE seq=0;
      CREATE VIEW IF NOT EXISTS block_status AS SELECT b.*,
        CASE WHEN b.canonical=0 THEN 'orphaned' WHEN b.height<=n.finalHeight THEN 'finalized' ELSE 'provisional' END status
        FROM blocks b JOIN network n ON n.id=1;
    `);
    this.sql = new Map();
    this.run("INSERT OR IGNORE INTO network VALUES(1,?,-1,NULL)", genesis);
    const row = this.get("SELECT genesis FROM network WHERE id=1");
    if (row.genesis !== genesis) { this.db.close(); throw new Error("History database belongs to a different genesis."); }
    this.revision = 0; this.bestHeight = null; this.lastChecked = 0; this.syncError = null;
  }
  statement(sql) {
    let stmt = this.sql.get(sql);
    if (!stmt) { stmt = this.db.prepare(sql); this.sql.set(sql, stmt); }
    return stmt;
  }
  run(sql,...params) { return this.statement(sql).run(...params); }
  get(sql,...params) { return this.statement(sql).get(...params); }
  all(sql,...params) { return this.statement(sql).all(...params); }
  close() { this.db.close(); }
  tip() { return this.get("SELECT height,hash FROM blocks WHERE canonical=1 ORDER BY height DESC LIMIT 1") ?? null; }
  hashAt(h) { return this.get("SELECT hash FROM blocks WHERE canonical=1 AND height=?",h)?.hash ?? null; }
  checkpoint() { return this.get("SELECT finalHeight height,finalHash hash FROM network WHERE id=1"); }
  meta() {
    const tip = this.tip();
    return {genesis:this.genesis,indexedHeight:tip?.height ?? null,indexedHash:tip?.hash ?? null,
      finalizedHeight:this.checkpoint().height,bestHeight:this.bestHeight,
      stale:!this.lastChecked || Boolean(this.syncError) || Date.now()-this.lastChecked>30000 || (tip?.height ?? -1)<(this.bestHeight ?? 0)};
  }
  status() {
    return {...this.meta(),recentBlocks:this.all("SELECT height,hash,status FROM block_status WHERE canonical=1 ORDER BY height DESC LIMIT 8")};
  }
  apply(ancestor, branch, finalized) {
    const floor = this.checkpoint();
    if (ancestor.height<floor.height || this.hashAt(ancestor.height)!==ancestor.hash) throw new Error("Replacement would conflict with the stored checkpoint.");
    let previous=ancestor;
    for (const b of branch) {
      if (!HASH.test(b.hash) || !HASH.test(b.parentHash) || b.height!==previous.height+1 ||
        (b.height===0 ? b.hash!==this.genesis : b.parentHash!==previous.hash)) throw new Error("Disconnected block sequence.");
      previous=b;
    }
    this.db.exec("BEGIN IMMEDIATE");
    try {
      // Undo removed mining credits, including a previously indexed branch that later becomes canonical again.
      const reversed=this.all("SELECT miner,COUNT(*) count,CAST(SUM(reward) AS TEXT) total FROM blocks WHERE canonical=1 AND height>? AND miner IS NOT NULL GROUP BY miner",ancestor.height);
      for(const row of reversed) this.run("UPDATE miners SET blocks=blocks-?,total=total-? WHERE account=?",row.count,BigInt(row.total),row.miner);
      if (reversed.length) this.run("DELETE FROM miners WHERE blocks=0");
      this.run("UPDATE blocks SET canonical=0 WHERE canonical=1 AND height>?",ancestor.height);
      for (const b of branch) this.insertBlock(b);
      const indexedFinal=Math.min(finalized.height,previous.height);
      const finalHash=this.hashAt(indexedFinal);
      if (indexedFinal<floor.height || (indexedFinal>=0 && (!finalHash || (indexedFinal===finalized.height && finalHash!==finalized.hash)))) throw new Error("Finalized hash disagrees with indexed branch.");
      this.run("UPDATE network SET finalHeight=?,finalHash=? WHERE id=1",indexedFinal,finalHash);
      this.db.exec("COMMIT");
      this.revision++;
    } catch(err) { this.db.exec("ROLLBACK"); throw err; }
  }
  insertBlock(b) {
    const r=b.reward;
    this.run(`INSERT INTO blocks VALUES(?,?,?,?,1,?,?,?) ON CONFLICT(hash) DO UPDATE SET canonical=1`,
      b.hash,b.height,b.parentHash,b.timestampMs??null,r?.account??null,r?BigInt(r.amountGrains??r.amount):null,r?.unlockHeight??null);
    if (r) {
      const amount=BigInt(r.amountGrains??r.amount);
      if (!HASH.test(r.account) || amount<=0n || !Number.isSafeInteger(r.unlockHeight) || r.unlockHeight<b.height) throw new Error("Invalid mining reward record.");
      this.run("INSERT INTO miners VALUES(?,1,?) ON CONFLICT(account) DO UPDATE SET blocks=blocks+1,total=total+excluded.total",r.account,amount);
      this.run("INSERT OR IGNORE INTO activity VALUES(?,?,0,?,'miner')",r.account,b.height,b.hash);
    }
    for (const tx of b.transactions) {
      if (!Number.isSafeInteger(tx.extrinsicIndex) || tx.extrinsicIndex<0 || !HASH.test(tx.extrinsicHash)) throw new Error("Invalid extrinsic.");
      const actor=tx.account??null;
      const txId=tx.txId??null;
      if ((txId!==null && !HASH.test(txId)) || (actor!==null && !HASH.test(actor))) throw new Error("Invalid transaction identity.");
      const transfers=tx.success===false ? [] : tx.transfers ?? (tx.recipient && tx.amount ? [{from:actor,to:tx.recipient,asset:tx.asset??"SILT",amountGrains:tx.amount}] : []);
      const participants=new Map();
      if (actor) participants.set(actor,"signer");
      for (const p of tx.participants??[]) participants.set(p.account,p.role);
      for (const f of transfers) {
        if (!participants.has(f.from)) participants.set(f.from,"sender");
        if (!participants.has(f.to)) participants.set(f.to,"recipient");
      }
      const details={extrinsicIndex:tx.extrinsicIndex,extrinsicHash:tx.extrinsicHash,txId,account:actor,action:tx.action,
        success:tx.success??null,feeGrains:tx.feeGrains??tx.fee??null,error:tx.error??null,transfers,participants:[...participants].map(([account,role])=>({account,role}))};
      this.run("INSERT OR IGNORE INTO transactions VALUES(?,?,?,?,?)",b.hash,tx.extrinsicIndex,tx.extrinsicHash,txId,JSON.stringify(details));
      for (const [account,role] of participants) {
        if (!HASH.test(account)) throw new Error("Invalid activity participant.");
        this.run("INSERT OR IGNORE INTO activity VALUES(?,?,?,?,?)",account,b.height,tx.extrinsicIndex+1,b.hash,role);
      }
    }
  }
  // Recent canonical blocks and who mined the last `window` of them.
  overview(window) {
    this.ensureReady();
    const tip=this.tip();
    const recent=this.all(`SELECT b.height,b.hash,b.timestampMs,b.miner,b.status,
      (SELECT COUNT(*) FROM transactions t WHERE t.blockHash=b.hash) transactions
      FROM block_status b WHERE b.canonical=1 ORDER BY b.height DESC LIMIT 12`).map(r=>({...r,transactions:Number(r.transactions)}));
    const from=Math.max(0,tip.height-window+1);
    const counts=this.all(`SELECT miner account,COUNT(*) blocks FROM blocks WHERE canonical=1 AND height>=? AND miner IS NOT NULL
      GROUP BY miner ORDER BY blocks DESC,miner`,from).map(r=>({account:r.account,blocks:Number(r.blocks)}));
    return {...this.meta(),recent,producers:{window:tip.height-from+1,from,to:tip.height,counts}};
  }
  ensureReady() { if (!this.tip()) throw new HttpError(503,"Indexing genesis. Try again shortly."); }
  block(id) {
    this.ensureReady();
    const byHeight=HEIGHT.test(id);
    if(!byHeight && !HASH.test(id)) throw new HttpError(400,"Expected a block height or block hash.");
    const fields="hash,height,parentHash,timestampMs,status,canonical,miner,CAST(reward AS TEXT) reward,unlockHeight";
    const row=byHeight ? this.get(`SELECT ${fields} FROM block_status WHERE height=? AND canonical=1`,Number(id)) :
      this.get(`SELECT ${fields} FROM block_status WHERE hash=?`,id);
    if(!row) throw new HttpError(404,"Block has not been indexed.");
    const {hash,height,parentHash,timestampMs,status}=row;
    const reward=row.miner ? {account:row.miner,amountGrains:String(row.reward),unlockHeight:row.unlockHeight,
      matured:row.canonical===1 && row.unlockHeight<=this.tip().height} : null;
    const txs=this.all("SELECT details FROM transactions WHERE blockHash=? ORDER BY extrinsicIndex",hash);
    return {...this.meta(),block:{hash,height,parentHash,timestampMs,status,reward,transactions:txs.map(t=>({...JSON.parse(t.details),height,blockHash:hash,status}))}};
  }
  transaction(id,at) {
    this.ensureReady();
    if (!HASH.test(id) || (at!==null && !HASH.test(at))) throw new HttpError(400,"Expected a 32-byte transaction ID or extrinsic hash.");
    const filter=at===null?"":" AND t.blockHash=?";
    const rows=this.all(`SELECT t.details,b.hash blockHash,b.height,b.status FROM transactions t JOIN block_status b ON b.hash=t.blockHash
      WHERE (t.txId=? OR t.extrinsicHash=?)${filter} ORDER BY b.canonical DESC,b.height DESC,t.extrinsicIndex LIMIT 1`,id,id,...(at===null?[]:[at]));
    if(!rows.length) throw new HttpError(404,"Transaction has not been indexed.");
    return {...this.meta(),transaction:transaction(rows[0])};
  }
  account(id,limit,cursor,kind="all") {
    this.ensureReady();
    const account=hexId(id), tip=this.tip();
    let anchor=tip, beforeHeight=tip.height+1, beforeSeq=0;
    if(cursor) {
      const m=/^(\d{1,10})\.(0x[0-9a-f]{64})\.(\d{1,10})\.(\d{1,9})$/.exec(cursor);
      if (!m) throw new HttpError(400,"Invalid activity cursor.");
      anchor={height:Number(m[1]),hash:m[2]}; beforeHeight=Number(m[3]);beforeSeq=Number(m[4]);
      if (this.hashAt(anchor.height)!==anchor.hash) throw new HttpError(409,"Chain history changed. Refresh this account.");
      if (beforeHeight>anchor.height) throw new HttpError(400,"Invalid activity cursor.");
    }
    const stats=this.get("SELECT blocks,CAST(total AS TEXT) totalGrains FROM miners WHERE account=?",account)??{blocks:0,totalGrains:"0"};
    const pending=this.get("SELECT CAST(COALESCE(SUM(reward),0) AS TEXT) pendingGrains,MIN(unlockHeight) nextUnlockHeight FROM blocks WHERE canonical=1 AND miner=? AND unlockHeight>?",account,tip.height);
    const next=pending.nextUnlockHeight===null?"0":this.get("SELECT CAST(SUM(reward) AS TEXT) amount FROM blocks WHERE canonical=1 AND miner=? AND unlockHeight=?",account,pending.nextUnlockHeight).amount;
    const eventFilter=kind==="mining"?" AND a.seq=0":kind==="transaction"?" AND a.seq>0":"";
    const rows=this.all(`SELECT a.height,a.seq,a.blockHash,a.role,b.status,CAST(b.reward AS TEXT) reward,b.unlockHeight,t.details
      FROM activity a JOIN block_status b ON a.blockHash=b.hash LEFT JOIN transactions t ON t.blockHash=a.blockHash AND t.extrinsicIndex=a.seq-1
      WHERE a.account=? AND b.canonical=1 AND (a.height,a.seq)<(?,?)${eventFilter} ORDER BY a.height DESC,a.seq DESC LIMIT ?`,account,beforeHeight,beforeSeq,limit+1);
    const page=rows.slice(0,limit), last=page.at(-1);
    const nextCursor=rows.length>limit?[anchor.height,anchor.hash,last.height,last.seq].join("."):null;
    return {...this.meta(),account,asOfHeight:anchor.height,mining:{...stats,...pending,nextUnlockGrains:next},nextCursor,
      activity:page.map(row=>row.seq===0?{type:"mining",account,height:row.height,blockHash:row.blockHash,status:row.status,amountGrains:String(row.reward),
        unlockHeight:row.unlockHeight,matured:tip.height>=row.unlockHeight}:{type:"transaction",...transaction(row),role:row.role})};
  }
  search(input) {
    this.ensureReady();
    const q=input.trim();const results=[];
    if(HEIGHT.test(q)) {
      const b=this.get("SELECT hash,height,status FROM block_status WHERE canonical=1 AND height=?",Number(q));
      if(b) results.push({type:"block",id:b.hash,height:b.height,status:b.status});
    } else if(HASH.test(q.toLowerCase())) {
      const id=q.toLowerCase(),b=this.get("SELECT height,status FROM block_status WHERE hash=?",id);
      if(b) results.push({type:"block",id,...b});
      try{const t=this.transaction(id,null).transaction;results.push({type:"transaction",id,blockHash:t.blockHash,height:t.height,status:t.status});}
      catch(e){if(e.status!==404)throw e;}
      if(!results.length || this.get("SELECT 1 found FROM activity WHERE account=? LIMIT 1",id)) results.push({type:"account",id});
    } else {
      try{results.push({type:"account",id:hexId(q)});}catch(e){if(e.status!==400)throw e;}
    }
    return {...this.meta(),results};
  }
}
