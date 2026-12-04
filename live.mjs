import {rpc, snapshot, accounts, query, subnetPage, market, tickerBytes} from "./vendor/wallet-network.mjs";
import {resolveSubnet,subnetDetail,subnetPosition} from "./subnet-read.mjs";
import {accountId} from "./vendor/address.mjs";
import {formatGrains, validateSnapshot} from "./data.mjs";

const MAINNET = {
  endpoint: "https://rpc.siltnetwork.org/",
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

export function createExplorer(network, request = rpc) {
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
      blocks.push({height: n, hash: parent});
      parent = hash(header.parentHash);
    }
    return blocks;
  }
  async function loadNetwork(after = null, previous = null) {
    const s = previous ? context(previous) : await snapshot(network, request);
    const [page, supply, recentBlocks] = await Promise.all([
      subnetPage(s, after, 8), query(s, 0), previous ? previous.recentBlocks : recent(s),
    ]);
    supply.take(7 * 8);
    supply.opt(() => supply.u64());
    const feeGrains = String(supply.u64());
    supply.done();
    const markets = await Promise.all(page.tickers.map(symbol => marketRow(s, symbol)));
    const result = validateSnapshot({schema: 1, source: "observer", network: s.name, genesis: s.genesis,
      height: s.height, hash: s.at, feeGrains, markets, evidenceUrl: null,
      phase: s.pos ? "npos" : "pow", finalizedHeight: s.finalHeight, recentBlocks, nextSubnetCursor: page.next});
    contexts.set(s.at, s);
    if (contexts.size > 20) contexts.delete(contexts.keys().next().value);
    return result;
  }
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
  function readMarket(symbol,view) { return marketRow(context(view),symbol); }
  async function readSubnet(ref,view) {
    const s=context(view),identity=await resolveSubnet(s,ref);
    if (!identity) return null;
    const [detail,book]=await Promise.all([subnetDetail(s,identity),marketRow(s,identity.symbol)]);
    if(book.netuid!==identity.netuid) throw new Error("Inconsistent subnet ID at this block.");
    return {...detail,market:book};
  }
  async function readSubnetPosition(symbol,holder,validator,view) {
    return subnetPosition(context(view),symbol,holder,validator);
  }
  return {loadNetwork, readBlock, readAccount, readMarket, readSubnet, readSubnetPosition};
}
export const {loadNetwork, readBlock, readAccount, readMarket, readSubnet, readSubnetPosition} = createExplorer(MAINNET);
