import {blake2b256} from "../vendor/address.mjs";
import {Reader, query, readBondParameters, toHex} from "../vendor/wallet-network.mjs";

const genesisParams = new WeakMap();
const utf8 = new TextDecoder("utf-8", {fatal: true});
const hashBytes = bytes => toHex(blake2b256(bytes));
const readId = reader => toHex(reader.take(32));

function requireData(ok, message) {
  if (!ok) throw new Error(message);
}

function powTimestamp(logs) {
  // SCALE DigestItem::PreRuntime("SILT", (unix_millis: u64, difficulty: u32)).
  const entries = logs.filter(log => /^0x0653494c5430/i.test(log));
  requireData(entries.length === 1, "Mining block has no unique SILT time digest.");
  const r = new Reader("0x" + entries[0].slice(14));
  const millis = Number(r.u64());
  requireData(Number.isSafeInteger(millis) && r.u32() > 0, "Invalid mining clock or difficulty.");
  r.done();
  return millis;
}

function envelope(wire) {
  const r = new Reader(wire);
  const len = r.count(4 * 1024 * 1024);
  requireData(r.bytes.length - r.i === len, "Incorrect extrinsic length.");
  requireData(r.byte() === 5 && r.byte() === 2, "Unknown extrinsic format or pallet.");
  return {kind: r.byte(), reader: r};
}

function readTransfer(r, asset) {
  return {action: "transfer", recipient: readId(r), amount: String(r.u64()), asset};
}

function skipFee(r) {
  const kind = r.byte();
  if (kind === 3 || kind === 4) r.take(32); // Grant sponsor / staked-book validator.
  if (kind === 1 || kind === 4) {
    r.ticker(); r.u64(); r.u64(); r.opt(() => r.u64()); r.u32();
  }
  requireData(kind <= 4, "Unknown signed fee type.");
}

function actionDetails(r) {
  const action = r.byte();
  if (action < 2) return {action: action === 0 ? "bond" : "nominate", amount: String(r.u64()), asset: "SILT"};
  if (action === 2) return readTransfer(r, "SILT");
  requireData(action === 3, "Unknown signed action.");
  skipFee(r);
  const call = r.byte();
  if (call === 3) return readTransfer(r, "SILT");
  if (call === 0) {
    const operation = r.byte();
    if (operation === 1) return readTransfer(r, r.ticker());
    return {action: operation === 0 ? "subnet registration" : "subnet operation"};
  }
  const names = ["", "market operation", "service", "", "fee grant", "revoke fee grant", "chain staking",
    "subnet staking", "subnet epoch", "reward purchase plan", "account migration"];
  return {action: names[call] || "economic transaction"};
}

async function readTransaction(s, r, extrinsicIndex) {
  const txBytes = r.bytes.subarray(r.i);
  const digest = blake2b256(txBytes);
  const txId = toHex(digest);
  const nonce = r.u64();
  const details = actionDetails(r);
  // FRAME inclusion alone cannot determine whether the economic action succeeded.
  const row = await query(s, 5, digest);
  requireData(row.flag() && readId(row) === txId, "Missing or mismatched transaction receipt.");
  const account = readId(row);
  requireData(row.u64() === nonce, "Transaction receipt nonce mismatch.");
  const fee = String(row.u64());
  row.u64(); row.u64(); // alpha sold for fees, SILT change
  const error = row.opt(() => utf8.decode(row.take(row.count(192))));
  row.done();
  return {extrinsicIndex, extrinsicHash: hashBytes(r.bytes), txId, account, fee,
    ...(error === null ? {...details, success: true} : {action: details.action, success: false, error})};
}

async function readReward(s, height, miner, hasTransactions) {
  // Params is written at genesis. Scope the cache to this indexed chain's RPC function.
  if (!genesisParams.has(s.call)) {
    genesisParams.set(s.call, readBondParameters(s).catch(error => { genesisParams.delete(s.call); throw error; }));
  }
  const {maturity} = await genesisParams.get(s.call);
  const unlockHeight = height + maturity;
  requireData(unlockHeight <= 0xffffffff, "Mining maturity exceeds the chain height range.");
  const payload = new Uint8Array(4);
  new DataView(payload.buffer).setUint32(0, unlockHeight, true);
  const row = await query(s, 12, payload);
  const reward = row.opt(() => ({account: readId(row), amount: String(row.u64()), unlockHeight}));
  row.done();
  if (reward) {
    requireData(reward.account === miner && BigInt(reward.amount) > 0n, "Mining reward differs from the stage inherent.");
  } else {
    // Zero coinbase is possible only after all 28 integer-grain subsidy eras, with zero fees.
    requireData(height > 28 * 42_000_000 && !hasTransactions, "Missing mining reward at its unlock height.");
  }
  return reward;
}

export async function decodeBlock(call, hash, rawBlock) {
  const {header, extrinsics} = rawBlock?.block ?? {};
  requireData(/^0x[0-9a-f]{64}$/.test(hash) && /^0x[0-9a-f]{1,8}$/i.test(header?.number) &&
    Array.isArray(extrinsics), "Missing block identity or body.");
  const height = Number.parseInt(header.number, 16);
  if (!height) {
    requireData(!extrinsics.length, "Genesis contains an unexpected extrinsic.");
    return {reward: null, transactions: []};
  }
  const s = {call, at: hash};
  const {kind, reader} = envelope(extrinsics[0]);
  requireData(kind === 0 || kind === 2, "First extrinsic must declare the block stage.");
  let miner;
  if (kind === 0) {
    requireData(reader.byte() === 0, "Unexpected legacy stage inherent.");
    miner = readId(reader);
    reader.done();
  }
  const transactions = [];
  for (let i = 1; i < extrinsics.length; i++) {
    const tx = envelope(extrinsics[i]);
    if (tx.kind === 1) transactions.push(await readTransaction(s, tx.reader, i));
    else requireData(tx.kind >= 3 && tx.kind <= 6, "Unknown block call.");
    // Steward and upgrade extrinsics have no user economic receipt.
  }
  if (!miner) return {reward: null, transactions};
  const timestampMs = powTimestamp(header.digest?.logs ?? []);
  const reward = await readReward(s, height, miner, transactions.length > 0);
  return {reward, transactions, timestampMs};
}
