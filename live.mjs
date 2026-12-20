import {Reader, rpc, snapshot, accounts, query, subnetPage, market, tickerBytes} from "./vendor/wallet-network.mjs";
import {resolveSubnet,subnetDetail,subnetPosition} from "./subnet-read.mjs";
import {accountId} from "./vendor/address.mjs";
import {formatGrains, validateSnapshot} from "./data.mjs";
import {miningTimestamp} from "./block-clock.mjs";
import {LEGACY, GENESIS_MESSAGE_KEY} from "./chain/config.mjs";

const MAINNET = {
  endpoint: LEGACY.endpoint,
  genesis: "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b",
};
export const MAINNET_GENESIS = MAINNET.genesis;
const UNIT = 1000000000n;
const HASH = /^0x[0-9a-f]{64}$/;
function hash(value) {
  if (typeof value !== "string" || !HASH.test(value)) throw new Error("Observer returned an invalid block hash.");
  return value;
}
function height(header) {
  if (!/^0x[0-9a-f]{1,8}$/.test(header?.number)) throw new Error("Block unavailable at this observer.");
  return Number.parseInt(header.number, 16);
}

async function marketRow(s, symbol) {
  const [book, id] = await Promise.all([market(s, symbol), query(s, 22, tickerBytes(symbol), 23)]);
  const netuid = id.opt(() => id.u64());
  id.done();
  if (!netuid) throw new Error("The observer returned a market without a subnet ID.");
  const rows = levels => levels.map(({price, quantity}) => ({
    price: formatGrains(price), quantity: formatGrains(quantity), total: formatGrains(price * quantity / UNIT),
  }));
  return {symbol, netuid: String(netuid), lotGrains: String(book.lot), bids: rows(book.bids), asks: rows(book.asks),
    bidComplete: book.pages.Buy.next === null, askComplete: book.pages.Sell.next === null};
}

// The explorer's reads try once more after a network error (a dropped connection, a bad handshake). HTTP and RPC errors are not retried,
// and nothing that submits (author_*) is ever retried: a timeout can fire after the node has the request, and a resend would report a real submission as failed.
export function retryingRpc(send = rpc) {
  return async (endpoint, method, ...params) => {
    if (String(method).startsWith("author_")) return send(endpoint, method, ...params);
    try { return await send(endpoint, method, ...params); }
    catch (error) { if (!(error instanceof TypeError) && error?.name !== "TimeoutError") throw error; return send(endpoint, method, ...params); }
  };
}

export function createExplorer(network, request = retryingRpc()) {
  const call = (method, ...args) => request(network.endpoint, method, ...args);
  // Only state established by this observer may be used to read an account or continue its directory.
  const contexts = new Map();
  function context(view) {
    const s = contexts.get(view?.hash);
    if (!s || s.genesis !== view.genesis) throw new Error("Refresh the network to read this block.");
    return s;
  }
  async function recent(s) {
    const blocks = [];
    let parent = s.at;
    for (let n = s.height; n >= 0 && blocks.length < 5; n--) {
      const header = await call("chain_getHeader", parent);
      if (height(header) !== n) throw new Error("Observer returned inconsistent block ancestry.");
      const block = {height: n, hash: parent};
      if (n > 0 && !s.pos) {
        try { block.timestampMs = miningTimestamp(header.digest?.logs ?? []); }
        catch { /* A header can still be inspected when its mining clock is unavailable. */ }
      }
      blocks.push(block);
      parent = hash(header.parentHash);
    }
    return blocks;
  }
  async function loadNetwork(after = null, previous = null, includeRecent = true) {
    const s = previous ? context(previous) : await snapshot(network, request);
    const [page, supply, recentBlocks] = await Promise.all([
      subnetPage(s, after, 8), query(s, 0), previous ? previous.recentBlocks : includeRecent ? recent(s) : [],
    ]);
    const miningIssued = supply.u64(), stakingIssued = supply.u64(), burned = supply.u64();
    supply.take(4 * 8);
    supply.opt(() => supply.u64());
    const feeGrains = String(supply.u64());
    supply.done();
    const markets = await Promise.all(page.tickers.map(symbol => marketRow(s, symbol)));
    const result = validateSnapshot({schema: 1, source: "observer", network: s.name, genesis: s.genesis,
      height: s.height, hash: s.at, feeGrains, markets, evidenceUrl: null,
      issuance: {mining: String(miningIssued), staking: String(stakingIssued), burned: String(burned)},
      phase: s.pos ? "npos" : "pow", finalizedHeight: s.finalHeight, recentBlocks, nextSubnetCursor: page.next});
    contexts.set(s.at, s);
    if (contexts.size > 20) contexts.delete(contexts.keys().next().value);
    return result;
  }
  function readRecentBlocks(view) { return recent(context(view)); }
  async function readBlock(input, view) {
    const s = context(view);
    const q = String(input).toLowerCase();
    const numeric = /^(0|[1-9][0-9]{0,9})$/.test(q);
    if (numeric && Number(q) > s.height) throw new Error("That block is ahead of this view. Refresh or enter an earlier height.");
    const id = numeric ? Number(q) === s.height ? s.at : await call("chain_getBlockHash", Number(q)) : q;
    if (!HASH.test(id)) throw new Error("Block unavailable. Enter a block number or a known block hash.");
    const result = await call("chain_getBlock", id);
    const header = result?.block?.header;
    const n = height(header);
    if (numeric && n !== Number(q) || !Array.isArray(result.block.extrinsics)) throw new Error("Observer returned an inconsistent block.");
    return {height: n, hash: id, parentHash: hash(header.parentHash), stateRoot: hash(header.stateRoot),
      extrinsicsRoot: hash(header.extrinsicsRoot), extrinsicsCount: result.block.extrinsics.length};
  }
  async function readAccount(address, view) {
    const s = context(view);
    const a = await accounts(s, accountId(address));
    return {address, freeGrains: String(a.free), bondedGrains: String(a.bonded),
      nominatedGrains: String(a.nominated), immatureGrains: String(a.immature)};
  }
  async function readFundedAccounts(view, cursor = null) {
    const s = context(view);
    // Silt.Free uses Blake2_128Concat on the 32-byte account ID.
    const prefix = "0x0934b225d29c10c315cd2a2b1fea992b8706b3fd1947e099ac3e314b0d215d82";
    const pageSize = 128;
    const keys = await call("state_getKeysPaged", prefix, pageSize, cursor, s.at);
    if (!Array.isArray(keys) || keys.length > pageSize || keys.some((key, i) =>
      typeof key !== "string" || !key.startsWith(prefix) || !/^[0-9a-f]{96}$/.test(key.slice(prefix.length)) ||
      key <= ((i > 0 ? keys[i - 1] : cursor) ?? ""))) {
      throw new Error("Observer returned an invalid account page.");
    }
    if (!keys.length) return {rows: [], next: null};

    const sets = await call("state_queryStorageAt", keys, s.at);
    const changes = sets?.[0]?.changes;
    if (sets?.length !== 1 || sets[0].block !== s.at || !Array.isArray(changes) || changes.length !== keys.length ||
        changes.some(row => !Array.isArray(row) || row.length !== 2)) {
      throw new Error("Incomplete account balances at this block.");
    }
    const values = new Map(changes);
    const rows = [];
    for (const key of keys) {
      const balance = values.get(key);
      if (typeof balance !== "string" || !/^0x[0-9a-f]{16}$/.test(balance)) {
        throw new Error("Observer returned an invalid SILT balance.");
      }
      const free = new Reader(balance).u64();
      if (free > 0n) rows.push({id: "0x" + key.slice(-64), free});
    }
    return {rows, next: keys.length === pageSize ? keys.at(-1) : null};
  }
  async function readRankedAccounts(view, signal) {
    const rows = [];
    let total = 0n, cursor = null;
    do {
      signal?.throwIfAborted();
      const page = await readFundedAccounts(view, cursor);
      for (const row of page.rows) {
        rows.push(row);
        total += row.free;
      }
      cursor = page.next;
    } while (cursor !== null);
    signal?.throwIfAborted();
    // Rank the complete balance map at this block. RPC pages follow hashed storage-key order.
    rows.sort((a, b) => a.free === b.free ? a.id.localeCompare(b.id) : a.free > b.free ? -1 : 1);
    return {rows, total};
  }
  function readMarket(symbol,view) { return marketRow(context(view),symbol); }
  async function readSubnet(ref,view,byTicker=false) {
    const s=context(view),identity=await resolveSubnet(s,ref,byTicker);
    if (!identity) return null;
    const [detail,book]=await Promise.all([subnetDetail(s,identity),marketRow(s,identity.symbol)]);
    if(book.netuid!==identity.netuid) throw new Error("Inconsistent subnet ID at this block.");
    return {...detail,market:book};
  }
  async function readSubnetPosition(symbol,holder,validator,view) {
    return subnetPosition(context(view),symbol,holder,validator);
  }
  /** The genesis message, read at the genesis block: text only, or null when it is missing or not plain text. */
  async function readGenesisMessage() {
    const wire = await call("state_getStorage", GENESIS_MESSAGE_KEY, network.genesis);
    if (typeof wire !== "string" || !/^0x(?:[0-9a-f]{2}){1,2048}$/i.test(wire)) return null;
    const bytes = Uint8Array.from(wire.slice(2).match(/../g), byte => parseInt(byte, 16));
    try {
      const text = new TextDecoder("utf-8", {fatal: true}).decode(bytes);
      // No control characters (C0, DEL, C1) and no invisible or direction-changing formatting that could reorder what is read.
      return /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(text) ? null : text;
    } catch { return null; }
  }
  return {loadNetwork, readRecentBlocks, readBlock, readAccount, readFundedAccounts, readRankedAccounts, readMarket, readSubnet, readSubnetPosition, readGenesisMessage};
}
export const {loadNetwork, readRecentBlocks, readBlock, readAccount, readFundedAccounts, readRankedAccounts, readMarket, readSubnet, readSubnetPosition, readGenesisMessage} = createExplorer(MAINNET);
