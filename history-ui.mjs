import {formatGrains} from "./data.mjs";
import {accountId, receivingAddress} from "./vendor/address.mjs";

import {LEGACY} from "./chain/config.mjs";
const API = LEGACY.history;
const HASH = /^0x[0-9a-f]{64}$/i;
const HEIGHT = /^(0|[1-9]\d{0,9})$/;
const SUBNET_ID = /^SN([1-9]\d{0,19})$/;
const CUSTOM_TICKER = /^[A-Z][A-Z0-9]{1,11}$/;

export function searchMatches(input, markets, live, snapshot) {
  const value = input.trim();
  const matches = [];
  const add = (label, detail, href) => matches.push({label, detail, href});
  if (/^(0|[1-9]\d{0,19})$/.test(value)) {
    const number = BigInt(value);
    if (number <= 0xffffffffn && (live || !snapshot || Number(value) === snapshot.height)) add("Block", "#" + value, "#explorer/" + value);
    if (number > 0n && number <= 0xffffffffffffffffn && (live || markets.some(m => String(m.netuid) === value))) add("Subnet", "SN" + value, "#subnets/SN" + value);
    return matches;
  }
  if (HASH.test(value)) {
    const hash = value.toLowerCase();
    if (live) add("Search by hash", "Block, transaction or address", "#search/" + hash);
    else if (!snapshot || snapshot.hash === hash) add("Saved block", "Block hash", "#explorer/" + hash);
    return matches;
  }
  if (value.length === 48) {
    accountId(value);
    if (live) add("Account", value.slice(0, 8) + "…" + value.slice(-6), "#accounts/" + value);
    return matches;
  }
  const explicitTicker = /^ticker\s+/i.test(value);
  const symbol = value.replace(/^ticker\s+/i, "").toUpperCase();
  const id = SUBNET_ID.exec(symbol);
  if (!explicitTicker && id && BigInt(id[1]) <= 0xffffffffffffffffn && (live || markets.some(m => String(m.netuid) === id[1]))) {
    add("Subnet", symbol, "#subnets/" + symbol);
  }
  const market = markets.find(m => m.symbol === symbol);
  if (symbol !== "SILT" && CUSTOM_TICKER.test(symbol) && (live || market)) {
    const ref = market?.netuid != null ? "SN" + market.netuid : /^SN\d+$/.test(symbol) ? "ticker/" + symbol : symbol;
    if (!matches.some(match => match.href === "#subnets/" + ref)) add("Subnet ticker", symbol, "#subnets/" + ref);
  }
  return matches;
}

export function searchTarget(input, markets, live, snapshot) {
  const [first] = searchMatches(input, markets, live, snapshot);
  if (first) return first.href;
  throw new Error(live ? "Enter a block number, Silt address, full hash, subnet ticker or subnet ID such as SN64."
    : snapshot ? "Search block " + snapshot.height + ", its full hash, or a subnet in this recording."
      : "Enter the saved block number, its hash, or a ticker in this recording.");
}

export function indexCoverage(data, asOf = data.indexedHeight) {
  const height = n => "#" + n.toLocaleString("en-US");
  if (!Number.isSafeInteger(data.indexedHeight) || data.indexedHeight < 0) return "History is indexing from genesis.";
  const parts = ["History through " + height(asOf)];
  if (data.indexedHeight > asOf) parts.push("Index at " + height(data.indexedHeight));
  if (data.bestHeight > data.indexedHeight) parts.push("Observer at " + height(data.bestHeight));
  if (data.stale) parts.push("Index update delayed");
  return parts.join(" · ");
}

export async function readHistory(path, genesis, signal, read = fetch) {
  let response;
  // One retry, on a network error only (a dropped connection or a bad handshake), never on an HTTP error.
  for (let attempt = 0; ; attempt++) {
    try {
      response = await read(API + path, {mode: "cors", credentials: "omit", referrerPolicy: "no-referrer", signal});
      break;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (attempt === 0) continue;
      throw new Error("History is temporarily unreachable. Try again shortly.");
    }
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(typeof data?.error === "string" ? data.error : "History unavailable (HTTP " + response.status + ").");
    error.status = response.status;
    throw error;
  }
  if (!data || data.genesis !== genesis) throw new Error("The history service returned a different or unrecognized network.");
  return data;
}

const blockNumber = n => "#" + Number(n).toLocaleString("en-US");
const units = (value, asset = "SILT") => formatGrains(BigInt(value)) + " " + asset;
const shorten = value => value.length > 26 ? value.slice(0, 11) + "…" + value.slice(-9) : value;
// The v1 chain is proof-of-work and has no finality, so the API's finalizedHeight stays at genesis. A block's status
// is its depth instead: bestHeight - height, 100 or more being the same rule as reward maturity.
export const CONFIRM_DEPTH = 100;
export function chainStatus(status, height, bestHeight) {
  if (status === "orphaned") return {text: "Replaced", kind: "orphaned"};
  if (!Number.isSafeInteger(height) || !Number.isSafeInteger(bestHeight)) return {text: "Recent", kind: "provisional"};
  const depth = Math.max(0, bestHeight - height);
  const on = depth.toLocaleString("en-US") + (depth === 1 ? " block" : " blocks") + " on top";
  return depth >= CONFIRM_DEPTH ? {text: "Confirmed · " + on, kind: "finalized"} : {text: "Recent · " + on, kind: "provisional"};
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function link(label, url, title) {
  const a = el("a", label, "history-link");
  a.href = url;
  if (title) { a.title = title; a.setAttribute("aria-label", title); }
  return a;
}
function accountLink(id, full = false) {
  const address = receivingAddress(id);
  return link(full ? address : shorten(address), "#accounts/" + address, "Account " + address);
}
function blockLink(height, hash) {
  return link(blockNumber(height), "#explorer/" + hash, "Block " + height + " · " + hash);
}
function searchAlternative(label, target) {
  const item = el("li");
  item.append(el("span", label), target);
  return item;
}
function receiptLink(tx, blockHash) {
  const id = tx.txId || tx.extrinsicHash;
  return link(shorten(id), "#transaction/" + id + "/" + blockHash, "Transaction " + id);
}
function stateBadge(status, height, bestHeight) {
  const s = chainStatus(status, height, bestHeight);
  return el("span", s.text, "chain-state " + s.kind);
}
function row(label, value) {
  const item = el("div");
  const detail = el("dd");
  detail.append(value);
  item.append(el("dt", label), detail);
  return item;
}
function grid(pairs) {
  const list = el("dl", null, "detail-list");
  list.append(...pairs.map(([label,value]) => row(label,value)));
  return list;
}
function title(text) { return el("h3", text, "history-subtitle"); }
function actionLabel(tx) {
  if (typeof tx.action !== "string") return "Transaction";
  const label = tx.action.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._-]/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}
function resultLabel(tx) {
  return tx.success === true ? "Succeeded" : tx.success === false ? "Failed" : "Outcome unavailable";
}
function unlockLabel(reward, status) {
  if (status === "orphaned") return "Excluded from the current chain";
  return (reward.matured ? "Matured at " : "Unlocks at ") + blockNumber(reward.unlockHeight);
}

function activityList(rows, best, blockMode = false) {
  const list = el("ul", null, "history-rows");
  for (const event of rows) {
    const mining = event.type === "mining";
    const item = el("li", null, "history-row");
    const what = el("div", null, "activity-kind");
    what.append(el("strong", mining ? "Mining reward" : actionLabel(event)));
    what.append(mining ? el("small", unlockLabel(event, event.status)) : receiptLink(event, event.blockHash));
    const where = el("div", null, "activity-where");
    if (blockMode && event.account) where.append(accountLink(event.account));
    else where.append(blockLink(event.height, event.blockHash));
    where.append(stateBadge(event.status, event.height, best));
    const value = el("div", null, "activity-value");
    if (mining) value.append(el("strong", "+" + units(event.amountGrains)));
    else {
      const movements = event.transfers || [];
      if (movements.length === 1) value.append(el("strong", units(movements[0].amountGrains, movements[0].asset)));
      value.append(el("small", resultLabel(event) + (event.role ? " · " + event.role : "")));
    }
    item.append(what, where, value);
    list.append(item);
  }
  return list;
}
function renderAccount(content, data) {
  const best = data.bestHeight;
  const m = data.mining;
  const metrics = el("dl", null, "mining-metrics");
  metrics.append(row("Blocks mined", m.blocks.toLocaleString("en-US")), row("Total mined", units(m.totalGrains)),
    row("Awaiting maturity", units(m.pendingGrains)), row("Next unlock", m.nextUnlockHeight == null ? "None pending" :
      units(m.nextUnlockGrains) + " at " + blockNumber(m.nextUnlockHeight)));
  content.append(metrics, title("Account activity"));
  if (data.asOfHeight != null && data.asOfHeight < data.indexedHeight) {
    content.append(el("p", "Activity starts at " + blockNumber(data.asOfHeight) + ". Mining totals and maturity are current through " + blockNumber(data.indexedHeight) + "."));
  }
  if (data.activity.length) content.append(activityList(data.activity, best));
  else content.append(el("p", "No matching activity in the indexed blocks."));
}

function renderBlock(content, block, best) {
  content.append(stateBadge(block.status, block.height, best));
  if (block.status === "orphaned") content.append(el("p", "This block left the canonical chain. Its rewards and transfers do not count toward current balances."));
  if (block.reward) {
    const reward = block.reward;
    content.append(title("Mining reward"), grid([["Payout account",accountLink(reward.account, true)], ["Reward",units(reward.amountGrains)], ["Maturity",unlockLabel(reward, block.status)]]));
  }
  content.append(title("Transactions"));
  if (block.transactions.length) {
    const rows = block.transactions.map(tx => ({...tx, type: "transaction", blockHash: block.hash, height: block.height, status: block.status}));
    content.append(activityList(rows, best, true));
  } else content.append(el("p", "No account transaction receipts in this block."));
}

function renderTransaction(content, tx, best) {
  const pairs = [["Block",blockLink(tx.height, tx.blockHash)], ["Chain status",stateBadge(tx.status, tx.height, best)], ["Action",actionLabel(tx)],
    ["Outcome",resultLabel(tx)], ["Signed by",tx.account ? accountLink(tx.account) : null], ["Transaction ID",tx.txId], ["Extrinsic hash",tx.extrinsicHash],
    ["Position in block",tx.extrinsicIndex == null ? null : String(tx.extrinsicIndex)], ["Fee",tx.feeGrains == null ? null : units(tx.feeGrains)]];
  if (tx.success === false && tx.error) pairs.push(["Failure",String(tx.error)]);
  content.append(grid(pairs.filter(([,v]) => v != null)));
  if (tx.status === "orphaned") content.append(el("p", "This inclusion belongs to a block that left the canonical chain."));
  if (tx.transfers?.length) {
    content.append(title("Transfers"));
    for (const transfer of tx.transfers) content.append(grid([["Amount",units(transfer.amountGrains, transfer.asset)],
      ["From",accountLink(transfer.from)], ["To",accountLink(transfer.to)]]));
  }
}

export function createHistoryView() {
  const byId = id => document.getElementById(id);
  const accountPanel = byId("account-history");
  const blockPanel = byId("block-history");
  const txPanel = byId("transaction-detail");
  const searchPanel = byId("search-results");
  const pager = accountPanel.querySelector(".history-pagination");
  const refresh = accountPanel.querySelector("[data-reload]");
  const filter = accountPanel.querySelector(".activity-filter select");
  const previous = pager.querySelector("[data-newer]");
  const next = pager.querySelector("[data-older]");
  let context = null;
  let controller;
  let routeKey = "";
  let cursors = [""], position = 0, nextCursor = null;

  function reset() {
    controller?.abort();
    context = null;
    routeKey = "";
    cursors = [""];
    position = 0;
    nextCursor = null;
    accountPanel.hidden = blockPanel.hidden = searchPanel.hidden = true;
    byId("index-status").hidden = true;
    for (const panel of [accountPanel, blockPanel, txPanel]) {
      panel.querySelector(".history-content").replaceChildren();
      panel.querySelector(".index-note").textContent = "";
      panel.removeAttribute("aria-busy");
    }
    searchPanel.querySelector("ul").replaceChildren();
    searchPanel.querySelector("p").textContent = "";
    pager.hidden = true;
    refresh.disabled = false;
    filter.value = "";
  }

  async function load() {
    if (!context) return;
    controller?.abort();
    controller = new AbortController();
    const {signal} = controller;
    const {page, value, inclusion, genesis} = context;
    const overview = page === "explorer" && !value;
    const search = page === "search";
    const panel = page === "accounts" ? accountPanel : page === "transaction" ? txPanel : search ? searchPanel : blockPanel;
    const note = overview ? byId("index-status") : panel.querySelector(search ? "p" : ".index-note");
    const content = search ? panel.querySelector("ul") : panel.querySelector(".history-content");
    if (!overview) {
      panel.hidden = false;
      panel.setAttribute("aria-busy", "true");
      note.textContent = "Loading indexed history…";
    } else note.hidden = false;
    if (page === "accounts") { previous.disabled = next.disabled = refresh.disabled = true; }
    try {
      let path;
      if (overview) path = "/status";
      else if (search && HASH.test(value)) path = "/search?q=" + value;
      else if (page === "explorer" && (HEIGHT.test(value) || HASH.test(value))) path = "/blocks/" + value;
      else if (page === "accounts") {
        path = "/accounts/0x" + accountId(value) + "?limit=25";
        if (filter.value) path += "&kind=" + filter.value;
        if (cursors[position]) path += "&cursor=" + encodeURIComponent(cursors[position]);
      } else if (page === "transaction" && HASH.test(value) && (!inclusion || HASH.test(inclusion))) {
        path = "/transactions/" + value + (inclusion ? "?block=" + inclusion : "");
      } else throw new Error("Enter a valid account, block number or full hash.");
      const data = await readHistory(path, genesis, signal);
      if (signal.aborted) return;
      note.textContent = indexCoverage(data, data.asOfHeight ?? data.indexedHeight);
      if (overview) return;
      const updated = document.createDocumentFragment();
      if (search) {
        const results = data.results.filter(r => ["account","block","transaction"].includes(r.type));
        for (const r of results) {
          const item = el("li");
          if (r.type === "account") item.append(el("strong", "Account"), accountLink(r.id));
          if (r.type === "block") item.append(el("strong", "Block"), blockLink(r.height, r.id));
          if (r.type === "transaction") item.append(el("strong", "Transaction"), link(shorten(r.id), "#transaction/" + r.id + (HASH.test(r.blockHash) ? "/" + r.blockHash : "")));
          if (r.status) item.append(stateBadge(r.status, r.height, data.bestHeight));
          updated.append(item);
        }
        if (!results.some(r => r.type === "account")) updated.append(searchAlternative("Look up as a Silt address", accountLink(value)));
        if (!results.some(r => r.type !== "account")) {
          note.textContent = "No matching block or transaction in indexed history. " + note.textContent;
          updated.append(searchAlternative("Look up as block hash", link("Check observer", "#explorer/" + value)));
        }
      } else if (page === "accounts") {
        renderAccount(updated, data);
        nextCursor = data.nextCursor;
        pager.hidden = !position && !nextCursor;
        pager.querySelector("span").textContent = "Page " + (position + 1);
      } else if (page === "transaction") renderTransaction(updated, data.transaction, data.bestHeight);
      else renderBlock(updated, data.block, data.bestHeight);
      content.replaceChildren(updated);
    } catch (error) {
      if (signal.aborted) return;
      content.replaceChildren();
      if (search && HASH.test(value)) {
        content.append(searchAlternative("Look up as block hash", link("Check observer", "#explorer/" + value)),
          searchAlternative("Look up as a Silt address", accountLink(value)));
      }
      if (page === "accounts") { nextCursor = null; pager.hidden = !position; }
      note.textContent = error.message + (error.status === 409 ? " Refresh history to return to the newest page." : "");
    } finally {
      if (!signal.aborted) {
        panel.removeAttribute("aria-busy");
        if (page === "accounts") { previous.disabled = !position; next.disabled = !nextCursor; refresh.disabled = false; }
      }
    }
  }

  function firstPage() { cursors = [""]; position = 0; void load(); }
  refresh.addEventListener("click", firstPage);
  filter.addEventListener("change", firstPage);
  previous.addEventListener("click", () => { if (position > 0) { position--; void load(); } });
  next.addEventListener("click", () => { if (nextCursor) { cursors[++position] = nextCursor; void load(); } });

  return {reset, show(page, value, inclusion, live, genesis, refreshOverview = false) {
    const key = JSON.stringify([page, value, inclusion, live, genesis]);
    if (key === routeKey) {
      if (refreshOverview && page === "explorer" && !value) void load();
      return;
    }
    reset();
    routeKey = key;
    if (!live || !genesis) {
      if (page === "transaction") txPanel.querySelector(".index-note").textContent = "Transaction receipts are available on mainnet.";
      if (page === "search") {
        searchPanel.hidden = false;
        searchPanel.querySelector("p").textContent = "Search this recording by block number. Mainnet transaction history is available on Siltapp.";
      }
      return;
    }
    if (!["explorer", "transaction", "accounts", "search"].includes(page) || (page === "accounts" && !value)) return;
    context = {page, value, inclusion, genesis};
    void load();
  }};
}
