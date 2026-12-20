import {validateSnapshot, grains, formatGrains, midPrice, availableToTrade, quote, executionLimit, passiveOrder} from "./data.mjs";

import {loadNetwork, readRecentBlocks, readBlock, readGenesisMessage, readAccount, readRankedAccounts, readSubnet, readSubnetPosition, readMarket, MAINNET_GENESIS,
  readNetworkStats, milestoneEstimates, countdownParts, minedShareBps, MINED_SUPPLY_GRAINS} from "./chain/index.mjs";
import {createSubnetView} from "./subnet-ui.mjs";
import {LEGACY} from "./chain/config.mjs";
import {CONFIRM_DEPTH, createHistoryView, searchMatches, searchTarget} from "./history-ui.mjs";
import {accountId, receivingAddress} from "./vendor/address.mjs";
import {reviewTrade} from "./wallet-bridge.mjs";
import {resolveSite} from "./site.mjs";

const byId = id => document.getElementById(id);
const set = (id, value) => { byId(id).textContent = value; };
const sourceUrl = new URL("./snapshot.json", document.baseURI);
const evidenceBase = "https://github.com/project-silt/silt/";
const svgNamespace = "http://www.w3.org/2000/svg";
const state = {snapshot: null, market: null, side: "buy", chartUnit: "alpha", file: null, page: 0, mode: "simple", source: null, fresh: false, busy: false};
let loadId = 0;
let loadError = "";

function element(name, content) {
  const node = document.createElement(name);
  if (content !== undefined) node.textContent = content;
  return node;
}

function svgElement(name, attrs, content) {
  const node = document.createElementNS(svgNamespace, name);
  for (const [attr, value] of Object.entries(attrs)) node.setAttribute(attr, String(value));
  if (content !== undefined) node.textContent = content;
  return node;
}

function identityItem(label, value, hash = false) {
  const item = element("div");
  if (hash) item.style.gridColumn = "span 2";
  item.append(element("dt", label));
  const detail = element("dd", value);
  if (hash) detail.className = "hash";
  item.append(detail);
  return item;
}

function describeSource() {
  if (state.source === "file") return "Imported snapshot";
  if (state.source === "live") return "Live network data";
  if (state.snapshot.source === "observer") return "Observer export";
  return "Recorded localnet";
}

function renderIdentity() {
  const snapshot = state.snapshot;
  const sourceName = describeSource();
  const height = String(snapshot.height).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const provisional = isProvisional(snapshot);
  const label = provisional ? "Latest block" : "Confirmed block";
  set("source-status", sourceName + " · " + label + " " + height);
  byId("identity").replaceChildren(
    identityItem("Source", sourceName), identityItem("Network", snapshot.network),
    identityItem(label, height), identityItem("Markets in snapshot", snapshot.markets.length),
    identityItem("Genesis hash", snapshot.genesis, true), identityItem("Block hash", snapshot.hash, true)
  );
  const proof = byId("proof");
  proof.replaceChildren();
  // A snapshot file is untrusted. Only offer project-owned source on the named GitHub repository.
  if (snapshot.evidenceUrl && snapshot.evidenceUrl.startsWith(evidenceBase)) {
    const link = element("a", "View source record");
    link.href = snapshot.evidenceUrl;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-description", "Opens in a new tab");
    proof.append(link);
  }
}

function markToken(mark, symbol) {
  mark.textContent = symbol.slice(0, 1);
  mark.dataset.tone = String([...symbol].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4);
  return mark;
}

function tokenMark(symbol) {
  const mark = element("span");
  mark.className = "asset-mark";
  mark.setAttribute("aria-hidden", "true");
  return markToken(mark, symbol);
}

function renderDirectory() {
  const trading = routeParts().page === "trade";
  set("subnets-title", trading ? "Choose a trading pair" : "Registered subnets");
  const markets = state.snapshot?.markets ?? [];
  const query = byId("market-search").value.trim().toUpperCase().replace(/\s+/g, "");
  const matches = markets.filter(market =>
    market.symbol.includes(query) || (market.netuid != null && ("SN" + market.netuid).includes(query)));
  byId("more-markets").hidden = state.source !== "live" || state.snapshot?.nextSubnetCursor == null;
  const pageSize = 25;
  state.page = Math.min(state.page, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
  const rows = document.createDocumentFragment();
  for (const market of matches.slice(state.page * pageSize, (state.page + 1) * pageSize)) {
    if (!trading) {
      const item = element("li");
      const link = element("a");
      link.href = "#subnets/" + (market.netuid == null ? (/^SN[0-9]+$/.test(market.symbol) ? "ticker/" : "") + market.symbol : "SN" + market.netuid);
      link.append(tokenMark(market.symbol), element("strong", market.symbol));
      if (market.netuid != null) link.append(element("span", "SN" + market.netuid));
      link.append(element("small", "View subnet →"));
      item.append(link);
      rows.append(item);
      continue;
    }
    const row = element("tr");
    const open = element("a");
    open.className = "catalog-pair";
    open.href = "#trade/" + market.symbol;
    open.setAttribute("aria-label", "Preview a swap for " + market.symbol);
    const name = element("span");
    name.append(element("strong", market.symbol), element("small", market.netuid == null ? "/ SILT" : "/ SILT · SN" + market.netuid));
    open.append(tokenMark(market.symbol), name);
    const pair = element("td"); pair.append(open);
    const price = element("td", midPrice(market) ?? "—");
    price.className = "catalog-price";
    const trade = element("a", state.source === "demo" ? "Preview swap →" : "Trade →");
    trade.className = "trade-pair";
    trade.href = "#trade/" + market.symbol;
    trade.setAttribute("aria-label", state.source === "demo" ? "Preview " + market.symbol + " swap" : "Trade " + market.symbol + " against SILT");
    const action = element("td"); action.append(trade);
    row.append(pair, price, action);
    rows.append(row);
  }
  if (!trading && !matches.length) {
    const message = !state.snapshot ? (loadError || "Loading subnets…") : markets.length ? "No matching subnets. Try another ticker or subnet ID." : state.snapshot.phase === "pow" ? "Subnet registration isn’t live yet." : "No subnets in this snapshot.";
    rows.append(element("li", message));
  }
  if (trading && !matches.length) {
    const row = element("tr");
    const cell = element("td"); cell.colSpan = 3; cell.className = "catalog-empty";
    const title = !state.snapshot ? (loadError ? "Market data unavailable" : "Loading markets…") : !markets.length ? "No listed markets" : "No matching markets";
    cell.append(element("strong", title));
    if (state.snapshot) {
      const detail = markets.length ? "Try another ticker or subnet ID." : state.snapshot.phase === "pow"
        ? "Subnet registration isn’t live yet." : "This snapshot contains no registered markets.";
      cell.append(element("p", detail));

    }
    row.append(cell); rows.append(row);
  }
  byId(trading ? "market-list" : "registered-subnets").replaceChildren(rows);
  const start = state.page * pageSize;
  set("market-count", state.source === "live" && state.snapshot?.nextSubnetCursor != null ? "Showing " + matches.length + " matches in " + markets.length + " loaded subnets." : matches.length ? (start + 1) + "–" + Math.min(matches.length, start + pageSize) + " of " + matches.length + (trading ? " markets" : " subnets") : "");
  byId("pages").hidden = matches.length <= pageSize;
  byId("prev-page").disabled = state.page === 0;
  byId("next-page").disabled = start + pageSize >= matches.length;
}

function renderQuote() {
  const market = state.market;
  const review = byId("review");
  review.disabled = true;
  state.intent = null;
  if (!market) return;
  const buy = state.side === "buy";
  const advanced = state.mode === "advanced";
  byId("workspace").dataset.mode = state.mode;
  byId("simple").setAttribute("aria-pressed", String(!advanced));
  byId("advanced").setAttribute("aria-pressed", String(advanced));
  byId("buy").setAttribute("aria-pressed", String(buy));
  byId("sell").setAttribute("aria-pressed", String(!buy));
  byId("limit-label").hidden = byId("limit-field").hidden = !advanced;
  byId("guard-row").hidden = true;
  set("buy", advanced ? "Bid" : "Buy"); set("sell", advanced ? "Ask" : "Sell");
  set("quote-title", advanced ? "Limit order" : "Swap");
  set("swap-label", buy ? "Estimated cost before fee" : "Estimated proceeds before fee");
  set("swap-value", "—");
  set("quantity-label", advanced ? "Order quantity" : buy ? "You buy" : "You sell");
  set("matched-label", advanced ? "Funds reserved" : "Quantity covered");
  set("value-label", advanced ? "Order value" : (buy ? "Estimated cost" : "Estimated proceeds"));
  set("fee", formatGrains(BigInt(state.snapshot.feeGrains)) + " SILT");
  set("matched", "—"); set("value", "—");
  const input = byId("quantity");
  const quantity = input.value.trim();
  const limit = byId("limit").value.trim();
  let message = advanced ? "Unfilled orders stay on the book until filled or cancelled." : "The full quantity must be available to execute.";
  if (quantity) {
    try {
      if (advanced) {
        if (!limit) throw new Error("Enter the limit price in SILT per " + market.symbol + ".");
        const order = passiveOrder(market, state.side, quantity, limit);
        set("matched", order.reserve + " " + (buy ? "SILT" : market.symbol));
        set("value", order.value + " SILT");
        message = "Your funded order can stay open until it fills or you cancel it.";
        state.intent = {operation: buy ? "bid" : "ask", quantity, limit};
      } else {
        const result = quote(market, state.side, quantity);
        set("matched", result.filled + " " + market.symbol);
        if (!result.complete) {
          const fullBook = buy ? market.askComplete : market.bidComplete;
          message = fullBook && result.filled === "0" ? "No funded " + (buy ? "asks" : "bids") + " at this block."
            : "The displayed orders are short by " + result.remaining + " " + market.symbol + ". Reduce the quantity for a full quote.";
        } else {
          const guard = executionLimit(market, state.side, quantity);
          set("value", result.total + " SILT");
          set("swap-value", result.total);
          byId("guard-row").hidden = false;
          set("guard-label", buy ? "Maximum unit price" : "Minimum unit price");
          set("guard", guard + " SILT");
          const limitValue = grains(quantity) * grains(guard) / 1_000_000_000n;
          if (buy) {
            const maxSpend = limitValue + BigInt(state.snapshot.feeGrains);
            message = "Spend at most " + formatGrains(maxSpend) + " SILT at this limit, including the fee shown.";
          } else message = "Receive at least " + formatGrains(limitValue) + " SILT at this limit, before the fee shown.";
          state.intent = {operation: state.side, quantity, limit: guard};
        }
      }
    } catch (error) {
      message = error.message;
    }
  }
  set("quote-detail", message);
  const live = state.source === "live" && state.fresh;
  set("review", live ? "Save order for wallet" : state.source === "live" ? "Waiting for a fresh quote" : "Preview only");
  review.disabled = !live || state.busy || !state.intent;
}

function renderNearBook() {
  const market = state.market;
  const buy = state.side === "buy";
  const side = buy ? "asks" : "bids";
  const levels = market[side];
  set("liquidity-title", buy ? "Sell offers" : "Buy orders");
  set("liquidity-note", "Select a quantity to quote the orders through that price.");
  const rows = document.createDocumentFragment();
  let cumulative = 0n;
  for (const level of levels.slice(0, 5)) {
    cumulative += grains(level.quantity);
    const amount = formatGrains(cumulative);
    const pick = element("button", amount);
    pick.className = "level-pick";
    pick.type = "button";
    pick.dataset.quantity = amount;
    pick.setAttribute("aria-label", "Quote " + (buy ? "buying " : "selling ") + amount + " " + market.symbol + " through " + level.price + " SILT");
    const cell = element("td"); cell.append(pick);
    const row = element("tr");
    const price = element("td", level.price); price.className = buy ? "ask" : "bid";
    row.append(price, element("td", level.quantity), cell);
    rows.append(row);
  }
  if (!levels.length) {
    const row = element("tr");
    const cell = element("td", (buy ? market.askComplete : market.bidComplete) ? "No funded " + side : "No " + side + " in this snapshot");
    cell.colSpan = 3; cell.className = "empty"; row.append(cell); rows.append(row);
    set("liquidity-note", buy ? "A market buy needs a funded ask." : "A market sell needs a funded bid.");
  }
  byId("near-book").replaceChildren(rows);
}

function renderBook(side) {
  const market = state.market;
  const levels = market[side];
  const body = byId(side);
  const rows = document.createDocumentFragment();
  const maximum = levels.reduce((max, level) => {
    const size = grains(level.quantity);
    return size > max ? size : max;
  }, 0n);
  if (!levels.length) {
    const empty = element("td", (side === "bids" ? market.bidComplete : market.askComplete)
      ? "No funded " + side : "No " + side + " in this snapshot");
    empty.className = "empty";
    empty.colSpan = 3;
    const row = element("tr");
    row.append(empty);
    rows.append(row);
  }
  for (const level of levels) {
    const row = element("tr");
    row.style.setProperty("--level-size", String(grains(level.quantity) * 100n / maximum) + "%");
    const pick = element("button", level.price);
    pick.type = "button"; pick.className = "level-pick";
    pick.dataset.price = level.price;
    pick.setAttribute("aria-label", "Set " + (side === "bids" ? "bid" : "ask") + " price to " + level.price + " SILT");
    const price = element("td"); price.append(pick);
    row.append(price, element("td", level.quantity), element("td", level.total));
    rows.append(row);
  }
  body.replaceChildren(rows);
  const bid = side === "bids";
  set(bid ? "bid-coverage" : "ask-coverage", (bid ? market.bidComplete : market.askComplete)
    ? "" : "Showing a partial book. Additional " + side + " may exist.");
}

// Convert to a bounded display coordinate only after doing price and volume arithmetic as integers.
function fraction(value, range) {
  return Number(value * 1000000n / range) / 1000000;
}

function axisTick(amount) {
  const exact = formatGrains(amount);
  if (exact.length <= 8) return exact;
  const digits = String(amount);
  const mantissa = (digits[0] + "." + digits.slice(1, 3)).replace(/\.?0+$/, "").replace(/\.$/, "");
  return (/[1-9]/.test(digits.slice(3)) ? "≈" : "") + mantissa + "e" + (digits.length - 10);
}

let plottedMarket, plottedUnit, plottedWidth;
function renderChart() {
  const market = state.market;
  if (!market || state.mode !== "advanced" || routeParts().page !== "trade") return;
  const chart = byId("chart");
  const width = chart.clientWidth;
  if (!width || (market === plottedMarket && state.chartUnit === plottedUnit && width === plottedWidth)) return;
  plottedMarket = market; plottedUnit = state.chartUnit; plottedWidth = width;
  const height = Math.max(205, Math.min(350, Math.round(width * 0.53)));
  const alpha = state.chartUnit === "alpha";
  set("chart-caption", "Cumulative depth · " + (alpha ? market.symbol : "SILT"));
  set("axis", "Price in SILT per " + market.symbol);
  byId("unit-alpha").setAttribute("aria-pressed", String(alpha));
  byId("unit-silt").setAttribute("aria-pressed", String(!alpha));
  const colors = {bids: "var(--bid)", asks: "var(--ask)"};
  const quantities = {};
  const sums = {};
  let min = null, max = null;
  for (const side of ["bids", "asks"]) {
    let total = 0n;
    quantities[side] = market[side].map(level => {
      const price = grains(level.price);
      const size = grains(alpha ? level.quantity : level.total);
      total += size;
      if (min === null || price < min) min = price;
      if (max === null || price > max) max = price;
      return {price, size, total};
    });
    sums[side] = total;
  }
  const biggest = sums.bids > sums.asks ? sums.bids : sums.asks;
  if (min === null || biggest === 0n) {
    const label = element("p", "No depth to plot at this block.");
    label.className = "chart-empty";
    chart.replaceChildren(label);
    return;
  }
  const buffer = max === min ? (min / 20n || 1n) : ((max - min) / 12n || 1n);
  const left = min > buffer ? min - buffer : 0n;
  const right = max + buffer;
  const top = 15, zero = height - 27, x0 = 4;
  const end = width - Math.min(width * .28, Math.max(43, axisTick(biggest).length * 7.4 + 12));
  const x = p => x0 + fraction(p - left, right - left) * (end - x0);
  const y = v => zero - fraction(v, biggest) * (zero - top);
  const svg = svgElement("svg", {viewBox: "0 0 " + width + " " + height, width, height, "aria-hidden": "true"});
  svg.style.height = height + "px";
  const labels = width < 400 ? [0, 1, 2] : [0, 1, 2, 3, 4];
  const last = BigInt(labels.length - 1);
  const marks = [...new Set(labels.map(index => biggest * BigInt(index) / last))];
  for (const tick of marks) {
    const yy = y(tick);
    svg.append(svgElement("line", {x1:x0,x2:end,y1:yy,y2:yy,stroke:"var(--line)","stroke-dasharray":tick === 0n ? "" : "2 5"}));
    svg.append(svgElement("text", {x:end + 7,y:yy + 4,fill:"var(--sub)"}, axisTick(tick)));
  }
  for (const side of ["bids", "asks"]) {
    const points = quantities[side];
    if (!points.length) continue;
    const bid = side === "bids";
    const ordered = bid ? [...points].reverse() : points;
    const path = [bid ? "M " + x0 + " " + y(sums.bids) : "M " + x(ordered[0].price) + " " + zero];
    for (const p of ordered) {
      path.push("H " + x(p.price), "V " + y(bid ? p.total - p.size : p.total));
    }
    if (!bid) path.push("H " + end);
    const closure = bid ? " H " + x0 + " Z" : " V " + zero + " H " + x(ordered[0].price) + " Z";
    svg.append(svgElement("path", {d:path.join(" ") + closure,fill:colors[side],"fill-opacity":.16}));
    svg.append(svgElement("path", {d:path.join(" "),stroke:colors[side],"stroke-width":2.4,fill:"none","stroke-linejoin":"round"}));
  }
  const middle = (min + max) / 2n;
  const labelsX = min === max ? [min] : width >= 410 && middle > min && middle < max ? [min,middle,max] : [min,max];
  for (let i = 0; i < labelsX.length; ++i) {
    const tick = labelsX[i];
    svg.append(svgElement("text", {x:x(tick),y:height - 6,fill:"var(--sub)",
      "text-anchor":labelsX.length === 1 ? "middle" : i === 0 ? "start" : i === labelsX.length - 1 ? "end" : "middle"}, axisTick(tick)));
  }
  chart.replaceChildren(svg);
}

let extraMarket = null;
let extraRequest = null;
function availableMarket(symbol) {
  return state.snapshot?.markets.find(item => item.symbol === symbol) ??
    (extraMarket?.hash === state.snapshot?.hash && extraMarket && extraMarket.row.symbol === symbol ? extraMarket.row : null);
}
function selectMarket(symbol) {
  const market = availableMarket(symbol);
  if (market && state.market?.symbol !== market.symbol) {
    state.side = !market.asks.length && market.bids.length ? "sell" : "buy";
  }
  state.market = market || null;
  resetTradeLesson();
  byId("workspace").hidden = !market;
  if (!market) return;
  byId("limit").value = "";
  byId("pair").value = market.symbol;
  set("bridge-status", "");
  const price = midPrice(market);
  set("pair-price", price ?? "—");
  set("pair-price-unit", price === null ? "Needs bids and asks" : "SILT per " + market.symbol);
  set("pair-ask-quantity", availableToTrade(market, "buy"));
  set("pair-bid-quantity", availableToTrade(market, "sell"));
  byId("quantity").value = "";
  set("market-base", market.symbol);
  byId("pair-subnet").hidden = market.netuid == null;
  if (market.netuid != null) {
    set("pair-subnet", "SN" + market.netuid);
    byId("pair-subnet").href = "#subnets/SN" + market.netuid;
  }
  markToken(byId("pair-mark"), market.symbol);
  set("unit-alpha", market.symbol);
  set("quantity-unit", market.symbol);
  set("lot-size", "One lot = " + formatGrains(BigInt(market.lotGrains)) + " " + market.symbol);
  set("book-summary", (market.netuid == null ? "" : "SN" + market.netuid + " · ") + market.symbol + " / SILT");
  for (const item of document.querySelectorAll(".unit")) item.textContent = market.symbol;
  renderNearBook(); renderQuote(); renderTerminal();
}

let renderedBook = null;
function renderTerminal() {
  if (!state.market || state.mode !== "advanced" || routeParts().page !== "trade") return;
  if (renderedBook !== state.market) {
    renderBook("bids"); renderBook("asks");
    renderedBook = state.market;
  }
  renderChart();
}

const embedded = byId("embedded-silt-snapshot");
const site = resolveSite(new URL(location.href), document.documentElement.dataset);
const pages = {localnet: "Silt Localnet", network: "Network", explorer: "Network explorer", search: "Network explorer", transaction: "Transaction", accounts: "Accounts", subnets: "Subnets", trade: "Trade"};
const historyView = createHistoryView();
const showSubnet = createSubnetView({readSubnet,readPosition:readSubnetPosition});
const blockHash = /^0x[\da-f]{64}$/i;
let lookupId = 0;
const serverSnapshot = site.localnet && document.documentElement.hasAttribute("data-server-snapshot");
let requestedSource = serverSnapshot ? "file" : site.localnet ? "demo" : "live";
let refreshing = false;
let lastLiveRead = 0;
let marketCursors = new Map();
let paged = false;

async function fetchTradePair(symbol, view) {
  const key=view.hash + "/" + symbol;
  if (extraRequest === key) return;
  extraRequest=key;
  try {
    const raw=await readMarket(symbol,view);
    const row=validateSnapshot({...view,markets:[raw]}).markets[0];
    const route=routeParts();
    if (requestedSource!=="live" || state.snapshot?.hash!==view.hash || route.page!=="trade" || route.value!==symbol) return;
    extraMarket={hash:view.hash,row};
    if (![...byId("pair").options].some(o=>o.value===row.symbol)) {
      const option=element("option",row.symbol+" / SILT");option.value=row.symbol;byId("pair").append(option);
    }
    selectMarket(symbol);
    renderRoute(false);
  } catch (e) {
    const route=routeParts();
    if (state.snapshot?.hash===view.hash && route.page==="trade" && route.value===symbol) set("empty-reason","Unable to read this market. "+e.message);
  } finally { if(extraRequest===key) extraRequest=null; }
}

// Mining has no finality: the head is always "latest", and a block counts as confirmed once CONFIRM_DEPTH blocks are on top of it.
function isProvisional(snapshot) {
  if (snapshot.phase === "pow") return true;
  return Number.isInteger(snapshot.finalizedHeight) && snapshot.finalizedHeight < snapshot.height;
}
function blockIsRecent(snapshot, block) {
  if (snapshot.phase === "pow") return snapshot.height - block.height < CONFIRM_DEPTH;
  return Number.isInteger(snapshot.finalizedHeight) && snapshot.finalizedHeight < block.height;
}

function blockLink(block) {
  const row = element("a");
  row.className = "block-row";
  row.href = "#explorer/" + block.hash;
  const height = element("strong", "#" + block.height.toLocaleString("en-US"));
  const provisional = blockIsRecent(state.snapshot, block);
  const status = element("span", provisional ? "Recent" : "Confirmed");
  status.className = "block-state " + (provisional ? "provisional" : "finalized");
  const time = element("time", "—");
  if (Number.isSafeInteger(block.timestampMs) && block.timestampMs <= 8640000000000000) {
    const iso = new Date(block.timestampMs).toISOString();
    time.dateTime = iso;
    time.textContent = iso.slice(11, 19);
    time.title = iso;
  }
  const producer = element("span");
  producer.className = "block-producer";
  if (block.producer) {
    const isAccount = /^0x[0-9a-f]{64}$/.test(block.producer);
    const label = isAccount ? receivingAddress(block.producer) : block.producer;
    if (isAccount) producer.append(holderIcon(block.producer));
    const name = element("code", isAccount ? shortAddress(label) : label);
    name.title = label;
    producer.append(name);
  } else {
    const hash = element("code", block.hash.slice(0, 10) + "…" + block.hash.slice(-6));
    hash.title = block.hash;
    producer.append(hash);
  }
  const txs = element("span", block.txCount == null ? "—" : String(block.txCount));
  txs.className = "block-txs";
  txs.title = block.txCount == null ? "" : block.txCount + (block.txCount === 1 ? " transaction" : " transactions");
  row.title = "Block " + block.height.toLocaleString("en-US") + " · " + block.hash;
  row.append(height, producer, txs, time, status);
  return row;
}

function shortAddress(address) {
  return address.length > 18 ? address.slice(0, 8) + "…" + address.slice(-6) : address;
}

function plural(n, word) { return n.toLocaleString("en-US") + " " + word + (n === 1 ? "" : "s"); }

function formatDuration(ms) {
  const {days, hours, minutes} = countdownParts(ms);
  if (days) return days + "d " + hours + "h";
  if (hours) return hours + "h " + minutes + "m";
  return minutes + "m";
}

const dateFormat = new Intl.DateTimeFormat("en-US", {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"});

function renderMilestones() {
  const s = state.snapshot, stats = state.stats;
  const section = byId("milestones");
  const show = state.source === "live" && s?.genesis === MAINNET_GENESIS && s.phase === "pow";
  section.hidden = !show;
  if (!show) return;
  for (const m of milestoneEstimates(s.height, stats?.estimateBlockMs)) {
    const card = section.querySelector(`[data-milestone="${m.key}"]`);
    card.classList.toggle("reached", m.reached);
    const head = element("div"); head.className = "milestone-head";
    const label = element("span", m.reached ? "Reached" : "Around " + new Date(m.etaMs).toLocaleDateString("en-US", {month: "short", day: "numeric", timeZone: "UTC"})); label.className = "eyebrow";
    head.append(label, element("h2", m.title));
    const clock = element("p"); clock.className = "countdown";
    clock.dataset.eta = String(m.etaMs);
    clock.setAttribute("aria-label", m.reached ? "Reached" : "About " + formatDuration(m.etaMs - Date.now()) + " to go");
    if (m.reached) clock.append(element("strong", "Reached"));
    else for (const unit of ["days", "hours", "minutes", "seconds"]) {
      const part = element("span"); part.dataset.unit = unit;
      part.append(element("strong", "0"), element("small", unit.slice(0, unit === "minutes" ? 3 : 1)));
      clock.append(part);
    }
    const bar = element("div"); bar.className = "meter";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", String(m.height)); bar.setAttribute("aria-valuenow", String(Math.min(s.height, m.height)));
    bar.setAttribute("aria-label", "Blocks mined toward " + m.height.toLocaleString("en-US"));
    const fill = element("span"); fill.style.width = (m.progress * 100).toFixed(2) + "%"; bar.append(fill);
    const facts = element("dl"); facts.className = "milestone-facts";
    facts.append(identityItem("Blocks to go", m.remaining.toLocaleString("en-US")),
      identityItem("Estimated", m.reached ? "—" : dateFormat.format(new Date(m.etaMs))));
    const detail = element("p", m.detail); detail.className = "panel-note";
    card.replaceChildren(head, clock, bar, facts, detail);
  }
  tickCountdowns();
}

function tickCountdowns() {
  const now = Date.now();
  for (const clock of document.querySelectorAll(".countdown[data-eta]")) {
    const parts = countdownParts(Number(clock.dataset.eta) - now);
    for (const span of clock.querySelectorAll("[data-unit]")) {
      const value = parts[span.dataset.unit];
      span.firstChild.textContent = span.dataset.unit === "days" ? String(value) : String(value).padStart(2, "0");
    }
  }
}

function renderProducers() {
  const stats = state.stats, panel = byId("producers");
  const p = stats?.producers;
  panel.hidden = !(state.source === "live" && p && p.total);
  const validator = p?.label === "validator";
  set("producers-label", validator ? "Active validators" : "Active miners");
  set("producer-column", validator ? "Validator" : "Miner");
  if (panel.hidden) return;
  set("producers-title", validator ? "Block producers" : "Miner distribution");
  set("producers-window", "Last " + plural(p.window, "block"));
  const list = byId("producer-list");
  const rows = p.rows.map(row => {
    const item = element("li");
    const share = row.blocks / p.total;
    const isAccount = /^0x[0-9a-f]{64}$/.test(row.account);
    const who = element(isAccount ? "a" : "span"); who.className = "share-name";
    if (isAccount) {
      const address = receivingAddress(row.account);
      who.href = "#accounts/" + address; who.title = address;
      who.append(holderIcon(row.account), element("code", shortAddress(address)));
    } else who.append(element("code", row.account));
    const bar = element("span"); bar.className = "share-bar"; bar.setAttribute("aria-hidden", "true");
    const fill = element("span"); fill.style.width = Math.max(1.5, share * 100).toFixed(2) + "%"; bar.append(fill);
    const value = element("span", (share * 100).toFixed(share < .1 ? 1 : 0) + "%"); value.className = "share-value";
    value.title = plural(row.blocks, "block");
    item.title = plural(row.blocks, "block") + " of " + p.total.toLocaleString("en-US");
    item.append(who, bar, value);
    return item;
  });
  if (p.others) {
    const item = element("li"); item.className = "share-others";
    const share = p.others.blocks / p.total;
    const bar = element("span"); bar.className = "share-bar"; bar.setAttribute("aria-hidden", "true");
    const fill = element("span"); fill.style.width = (share * 100).toFixed(2) + "%"; bar.append(fill);
    item.append(element("span", plural(p.others.accounts, "other")), bar, element("span", (share * 100).toFixed(1) + "%"));
    rows.push(item);
  }
  list.replaceChildren(...rows);
  const top = p.rows[0];
  set("producers-note", top ? (p.active === 1 ? "One " + (validator ? "validator" : "miner") + " produced every block in this window." :
    "The largest " + (validator ? "validator" : "miner") + " produced " + Math.round(100 * top.blocks / p.total) + "% of these blocks.") : "");
}

// Silt v2 only: validator count and total staked, or "being built" until the chain serves them.
function stakingNote(p) {
  if (p.label !== "validator") return "";
  if (p.validators == null && p.totalStakedGrains == null) return "Staking totals being built · ";
  return (p.validators != null ? plural(p.validators, "validator") + " · " : "") +
    (p.totalStakedGrains != null ? formatGrains(BigInt(p.totalStakedGrains)) + " SILT staked · " : "");
}

function renderStats() {
  const stats = state.stats, s = state.snapshot;
  const live = state.source === "live" && stats;
  set("avg-block", live && stats.avgBlockMs ? (stats.avgBlockMs / 1000).toFixed(2) + " s" : "—");
  set("avg-block-note", live && stats.avgBlockMs ? "Over the last " + plural(stats.avgWindow, "block") + " · aim: 3 s" : "");
  set("active-producers", live && stats.producers ? stats.producers.active.toLocaleString("en-US") : "—");
  set("active-producers-note", live && stats.producers ? stakingNote(stats.producers) + "last " + plural(stats.producers.window, "block") : "");
  // The first chain stopped at block 400,000: "active miners" no longer means anything, so the tile is hidden while the chain reads as mining.
  byId("active-producers").parentElement.hidden = s?.phase === "pow";
  renderMilestones();
  renderProducers();
  if (s) renderLedger(s);
}

function renderLedger(snapshot) {
  const ledger = byId("ledger");
  ledger.replaceChildren();
  if (state.source !== "live") {
    set("ledger-title", "Snapshot coverage");
    const facts = element("dl");
    facts.append(identityItem("Trading pairs", String(snapshot.markets.length)),
      identityItem("Block", "#" + snapshot.height.toLocaleString("en-US")));
    ledger.append(facts);
    if (snapshot.markets.length) {
      const open = element("a", "Explore order books");
      open.href = "#trade";
      open.className = "inline-action";
      ledger.append(open);
    }
    return;
  }
  set("ledger-title", "SILT supply");
  const mined = BigInt(snapshot.issuance.mining), staking = BigInt(snapshot.issuance.staking);
  const issued = snapshot.issuance.total != null ? BigInt(snapshot.issuance.total) : mined + staking;
  const total = element("p", groupedGrains(issued));
  total.className = "issued-total";
  total.append(element("small", " SILT"));
  ledger.append(total);
  if (snapshot.phase === "pow") {
    const bps = minedShareBps(mined);
    const cap = groupedGrains(MINED_SUPPLY_GRAINS);
    const bar = element("div"); bar.className = "meter supply-meter";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-label", "SILT mined out of " + cap);
    bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", "100"); bar.setAttribute("aria-valuenow", (bps / 100).toFixed(2));
    const fill = element("span"); fill.style.width = (bps / 100).toFixed(2) + "%"; bar.append(fill);
    const scale = element("p"); scale.className = "meter-scale";
    scale.append(element("span", (bps / 100).toFixed(1) + "% mined"), element("span", "of " + cap + " SILT in all"));
    ledger.append(bar, scale);
  }
  const facts = element("dl");
  if (snapshot.phase === "pow") facts.append(identityItem("Mined", groupedGrains(mined)), identityItem("Left to mine", groupedGrains(MINED_SUPPLY_GRAINS > mined ? MINED_SUPPLY_GRAINS - mined : 0n)));
  else facts.append(identityItem("Issued", groupedGrains(issued)));
  if (staking) facts.append(identityItem("Staking", groupedGrains(staking)));
  facts.append(identityItem("Burned", groupedGrains(BigInt(snapshot.issuance.burned))));
  const reward = element("p", snapshot.phase === "pow"
    ? "Miners earn 0.25 SILT per block until around December 19, about 100,000 SILT in all, and then mining stops for good. After that, new SILT is paid to chain validators and the people who stake behind them instead of miners. If staking isn’t live by then, no new SILT is issued until it is."
    : "New SILT goes to the chain validators and the people who stake behind them, paid in a daily reward round and shared by stake after each chain validator’s commission.");
  reward.className = "panel-note";
  ledger.append(facts, reward);
}

function renderExplorer() {
  const s = state.snapshot;
  if (state.source === "live") {
    set("head-label", "Latest block");
  } else {
    set("head-label", state.source === "demo" ? "Recorded block" : "Snapshot block");
    set("blocks-title", state.source === "demo" ? "Block in this recording" : "Block in this snapshot");
  }
  set("head-height", "#" + s.height.toLocaleString("en-US"));
  // Until the switch to Silt v2, tell newcomers what is about to change.
  state.launchPhase = state.source === "live" && s.phase === "pow";
  showLead();
  byId("head-link").href = "#explorer/" + s.hash;
  byId("head-link").hidden = false;
  set("consensus", s.phase === "pow" ? "Mining" : s.phase === "v2" || s.phase === "npos" ? "Staking" : "Unreported");
  set("consensus-note", state.source !== "live" ? "" : s.phase === "pow" ? "Ended at block 400,000 on December 19" : s.phase === "v2" ? "Validators chosen by the SILT staked" : "");
  set("final-note", state.source === "live" && s.phase === "pow" ? CONFIRM_DEPTH + " blocks on top" : "");
  set("final-height", s.phase === "pow" ? Math.max(0, s.height - CONFIRM_DEPTH).toLocaleString("en-US") : (s.finalizedHeight ?? s.height).toLocaleString("en-US"));
  byId("mining-finality-note").hidden = s.phase !== "pow";
  // Statistics from the previous read stay on screen until the next one arrives.
  const fresh = state.stats?.recent?.length ? state.stats.recent : null;
  const blocks = state.source === "live" ? fresh ?? (s.recentBlocks?.length ? s.recentBlocks : [s]) : [s];
  byId("blocks").replaceChildren(...blocks.map(blockLink));
  renderStats();
}

let statsRead = null;
async function loadExplorerStats(view) {
  if (statsRead?.view === view) return;
  const read = {view};
  statsRead = read;
  try {
    const stats = await readNetworkStats(view);
    if (statsRead !== read || state.snapshot?.hash !== view.hash || state.source !== "live") return;
    state.stats = {...stats, hash: view.hash};
    // Merge newly mined heads the stats read has not seen yet.
    const newest = stats.recent?.[0]?.height ?? Infinity;
    if (stats.recent && view.recentBlocks?.length) {
      const extra = view.recentBlocks.filter(b => b.height > newest);
      state.stats.recent = [...extra, ...stats.recent].slice(0, stats.recent.length);
    }
    if (routeParts().page === "explorer") renderExplorer(); else renderStats();
  } catch {
    // The overview keeps the observer head when statistics are unavailable.
  }
}

const loadingBlocks = new WeakSet();
async function loadExplorerBlocks(view) {
  if (view.recentBlocks?.length || loadingBlocks.has(view)) return;
  loadingBlocks.add(view);
  try {
    const blocks = await readRecentBlocks(view);
    if (state.snapshot?.hash === view.hash && state.source === "live" && requestedSource === "live") {
      state.snapshot.recentBlocks = blocks;
      if (routeParts().page === "explorer" && !routeParts().value) renderExplorer();
    }
  } catch {
    // The confirmed snapshot head remains available when a parent header cannot be read.
  } finally { loadingBlocks.delete(view); }
}

function routeParts() {
  const [rawPage, value = "", inclusion = ""] = location.hash.slice(1).split("/");
  const home = site.localnet ? "localnet" : "explorer";
  return {page: Object.hasOwn(pages, rawPage) ? rawPage : home, value, inclusion};
}

async function lookup(page, value) {
  const id = ++lookupId;
  const block = page === "explorer";
  const prefix = block ? "block" : "account";
  const fields = byId(prefix + "-fields");
  fields.replaceChildren();
  if (block) byId("block-detail").hidden = !value;
  if (!value) {
    set(prefix + "-status", block ? "" : "Enter an address to view its balances.");
    return;
  }
  if (!block) byId("account-input").value = value;
  set(prefix + "-status", "Looking up " + (block ? "block" : "account") + "…");
  const snapshot = state.snapshot;
  if (!snapshot) {
    set(prefix + "-status", requestedSource === "live" ? "Waiting for an observer snapshot to read " + (block ? "the header." : "balances.") : "Opening snapshot…");
    return;
  }
  try {
    let rows;
    if (block) {
      if (!/^(0|[1-9]\d{0,9})$/.test(value) && !blockHash.test(value)) throw new Error("Enter a block number or a 0x block hash.");
      let result;
      if (state.source === "live") {
        result = await readBlock(value, snapshot);
        if (id !== lookupId) return;
        if (!blockHash.test(value)) {
          // A provisional height can change owners during the two independent reads.
          history.replaceState(null, "", "#explorer/" + result.hash);
          historyView.show("explorer", result.hash, "", true, MAINNET_GENESIS);
        }
      }
      else {
        if (value !== String(snapshot.height) && value.toLowerCase() !== snapshot.hash) throw new Error("This snapshot contains only block " + snapshot.height + ".");
        result = snapshot;
      }
      rows = [["Block number", result.genesis ? "Genesis (Silt v2)" : String(result.height)], ["Block hash", result.hash], ["Parent hash", result.parentHash], ["State root", result.stateRoot], ["Extrinsics root", result.extrinsicsRoot], ["Extrinsics", result.extrinsicsCount]];
      if (state.source === "live" && result.height === 0 && result.hash === LEGACY.genesis) {
        // Block 0 has no mining clock: its time is the chain's recorded start, and it carries the founders' message.
        rows.splice(1, 0, ["Block time", new Date(LEGACY.genesisTimeMs).toLocaleString("en-US", {month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC"}) + " UTC"]);
        const message = await readGenesisMessage().catch(() => null);
        if (id !== lookupId) return;
        if (message) rows.push(["Genesis message", message, "wide"]);
      }
    } else {
      if (state.source !== "live") throw new Error("Account balances require the mainnet observer. This snapshot contains order books only.");
      const result = await readAccount(value, snapshot);
      const amount = key => result[key] == null ? undefined : formatGrains(BigInt(result[key])) + " SILT";
      rows = [["Public address", receivingAddress(result.address)], ["Free balance", amount("freeGrains")], ["Bonded", amount("bondedGrains")], ["Staked behind a validator", amount("nominatedGrains")], ["Mining rewards awaiting maturity", amount("immatureGrains")]];
    }
    if (lookupId !== id) return;
    fields.replaceChildren(...rows.filter(([, val]) => val != null).map(([label, val, wide]) => {
      const item = identityItem(label, String(val));
      if (wide) item.style.gridColumn = "span 2";
      if (block && label === "Parent hash" && state.source === "live" && blockHash.test(val) && !/^0x0{64}$/.test(val)) {
        const parent = element("a", val);
        parent.href = "#explorer/" + val;
        parent.className = "history-link";
        item.querySelector("dd").replaceChildren(parent);
      }
      return item;
    }));
    if (block) set("block-status", "");
    else {
      const at = element("a", "#" + snapshot.height.toLocaleString("en-US"));
      at.href = "#explorer/" + snapshot.hash;
      at.className = "history-link";
      byId("account-status").replaceChildren("Balances at block ", at, isProvisional(snapshot) ? " · not yet confirmed" : " · confirmed");
    }
  } catch (error) {
    if (lookupId === id) set(prefix + "-status", error.message);
  }
}

const holderPageSize = 25;
let fundedView = null;
let fundedRanking = null;
let fundedRead = null;
let fundedPage = 0;
let largestFirst = true;
let refreshingFunded = false;

function groupedGrains(value) {
  return formatGrains(value).replace(/^\d+/, whole => BigInt(whole).toLocaleString("en-US"));
}

function holderIcon(id) {
  const icon = svgElement("svg", {viewBox: "0 0 7 7", "aria-hidden": "true", class: "holder-icon"});
  const bytes = id.slice(2).match(/../g).map(pair => parseInt(pair, 16));
  icon.dataset.tone = String(bytes[31] % 6);
  const cells = [];
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 3; x++) {
      if ((bytes[3 * y + x] & 1) || (x === 2 && y === 2)) {
        cells.push("M" + (x + 1) + " " + (y + 1) + "h1v1h-1z");
        if (x < 2) cells.push("M" + (5 - x) + " " + (y + 1) + "h1v1h-1z");
      }
    }
  }
  icon.append(svgElement("path", {d: cells.join(""), fill: "currentColor"}));
  return icon;
}

function holderRow(holder, rank, total) {
  const address = receivingAddress(holder.id);
  const link = element("a");
  link.className = "holder-id";
  link.href = "#accounts/" + address;
  link.title = address;
  link.setAttribute("aria-label", "View account " + address);
  const full = element("span", address); full.className = "address-full";
  const short = element("span"); short.className = "address-short";
  const prefix = element("span", address.slice(0, 7)); prefix.className = "address-prefix";
  const suffix = element("span", "…" + address.slice(-7)); suffix.className = "address-suffix";
  short.append(prefix, suffix);
  link.append(holderIcon(holder.id), full, short);
  const copy = element("button");
  copy.type = "button"; copy.className = "holder-copy"; copy.dataset.address = address;
  copy.title = "Copy address"; copy.setAttribute("aria-label", "Copy address " + address);
  const icon = svgElement("svg", {viewBox:"0 0 16 16", width:14, height:14, fill:"none", stroke:"currentColor", "aria-hidden":"true"});
  icon.append(svgElement("rect", {x:5, y:5, width:8, height:9, rx:1.4}),
    svgElement("path", {d:"M10 3V2.5H2.5V11H3"}));
  copy.append(icon);
  const identity = element("div"); identity.className = "holder-identity"; identity.append(link, copy);
  const number = element("td", String(rank)); number.className = "holder-rank";
  const account = element("td"); account.className = "holder-address"; account.append(identity);
  const amount = element("td", groupedGrains(holder.free)); amount.className = "holder-balance";
  const basisPoints = (holder.free * 10000n + total / 2n) / total;
  const share = element("td", basisPoints === 0n ? "<0.01%" :
    String(basisPoints / 100n) + "." + String(basisPoints % 100n).padStart(2, "0") + "%");
  share.className = "holder-share";
  share.style.setProperty("--holder-weight", (Number(basisPoints) / 100) + "%");
  const row = element("tr");
  row.append(number, account, amount, share);
  return row;
}

function renderFundedPage() {
  if (!fundedRanking) return;
  const {rows, total} = fundedRanking;
  const start = fundedPage * holderPageSize;
  const end = Math.min(start + holderPageSize, rows.length);
  const fragment = document.createDocumentFragment();
  for (let i = start; i < end; i++) {
    const index = largestFirst ? i : rows.length - 1 - i;
    fragment.append(holderRow(rows[index], index + 1, total));
  }
  byId("funded-list").replaceChildren(fragment);
  byId("funded-table").hidden = !rows.length;
  byId("funded-summary").hidden = false;
  set("holders-total", rows.length.toLocaleString("en-US"));
  set("holders-spendable", groupedGrains(total));
  byId("balance-sort").closest("th").setAttribute("aria-sort", largestFirst ? "descending" : "ascending");
  set("balance-direction", largestFirst ? "↓" : "↑");
  byId("funded-pages").hidden = rows.length <= holderPageSize;
  set("funded-range", rows.length ? (start + 1) + "–" + end + " of " + rows.length.toLocaleString("en-US") : "");
  byId("prev-funded").disabled = fundedPage === 0;
  byId("more-funded").disabled = end === rows.length;
  byId("funded-copy-status").hidden = true;
}

function cancelFundedRead() {
  fundedRead?.abort();
  fundedRead = null;
}

function resetFundedAccounts() {
  cancelFundedRead();
  fundedView = fundedRanking = null;
  fundedPage = 0;
  largestFirst = true;
  byId("funded-list").replaceChildren();
  for (const key of ["funded-table", "funded-pages", "funded-summary", "funded-copy-status"]) byId(key).hidden = true;
  byId("refresh-funded").disabled = requestedSource !== "live";
  set("funded-status", requestedSource === "live" ? "Waiting for the mainnet observer…" :
    "The account directory requires mainnet. Recorded snapshots contain order books.");
}

function showFundedBlock() {
  const at = element("a", "#" + fundedView.height.toLocaleString("en-US"));
  at.href = "#explorer/" + fundedView.hash;
  at.className = "history-link";
  byId("funded-status").replaceChildren(fundedRanking.rows.length ? "At block " : "No accounts with a positive free balance at block ",
    at, isProvisional(fundedView) ? " · not yet confirmed" : " · confirmed");
}

async function showFundedAccounts(force = false) {
  if (requestedSource !== "live" || state.source !== "live" || !state.snapshot || fundedRead || (fundedView && !force)) return;
  const view = state.snapshot;
  const read = new AbortController();
  fundedRead = read;
  byId("refresh-funded").disabled = true;
  set("funded-status", "Ranking free balances at block #" + view.height.toLocaleString("en-US") + "…");
  try {
    const ranking = await readRankedAccounts(view, read.signal);
    if (read.signal.aborted) return;
    fundedView = view;
    fundedRanking = ranking;
    fundedPage = 0;
    renderFundedPage(); showFundedBlock();
  } catch (error) {
    if (read.signal.aborted) return;
    if (fundedView) {
      showFundedBlock();
      byId("funded-status").append(" · Refresh failed. " + error.message);
    } else set("funded-status", "Could not rank accounts. " + error.message);
  } finally {
    if (fundedRead === read) {
      fundedRead = null;
      byId("refresh-funded").disabled = requestedSource !== "live";
    }
  }
}

byId("more-funded").addEventListener("click", () => { fundedPage++; renderFundedPage(); });
byId("prev-funded").addEventListener("click", () => { fundedPage--; renderFundedPage(); });
byId("balance-sort").addEventListener("click", () => {
  largestFirst = !largestFirst;
  fundedPage = 0;
  renderFundedPage();
});
byId("funded-list").addEventListener("click", async event => {
  const button = event.target.closest(".holder-copy");
  if (!button) return;
  const status = byId("funded-copy-status");
  try {
    await navigator.clipboard.writeText(button.dataset.address);
    if (!button.isConnected) return;
    status.textContent = "Address copied."; status.hidden = false;
  } catch {
    if (!button.isConnected) return;
    const address = element("code", button.dataset.address);
    status.replaceChildren("Select and copy the full address. ", address); status.hidden = false;
    const range = document.createRange();
    range.selectNodeContents(address);
    const selection = window.getSelection();
    selection.removeAllRanges(); selection.addRange(range);
  }
});
byId("refresh-funded").addEventListener("click", async () => {
  if (fundedRead || refreshingFunded || requestedSource !== "live") return;
  refreshingFunded = true;
  const button = byId("refresh-funded");
  button.disabled = true;
  try {
    await loadSnapshot();
    const {page, value} = routeParts();
    if (page !== "accounts" || value || requestedSource !== "live") return;
    if (state.fresh) await showFundedAccounts(true);
    else if (fundedView) {
      showFundedBlock();
      byId("funded-status").append(" · Refresh failed.");
    }
  } finally {
    refreshingFunded = false;
    button.disabled = requestedSource !== "live" || !!fundedRead;
  }
});

const navigation = document.querySelector(".navigation");
function positionCurrentTab() {
  const tab = navigation.querySelector("[aria-current]");
  if (!tab) {
    navigation.removeAttribute("data-positioned");
    return;
  }
  navigation.style.setProperty("--tab-left", tab.offsetLeft + "px");
  navigation.style.setProperty("--tab-top", tab.offsetTop + "px");
  navigation.style.setProperty("--tab-width", tab.offsetWidth + "px");
  navigation.style.setProperty("--tab-height", tab.offsetHeight + "px");
  navigation.setAttribute("data-positioned", "");
}
const navSize = new ResizeObserver(positionCurrentTab);
navSize.observe(navigation);
for (const link of navigation.querySelectorAll("a")) navSize.observe(link);

// The Dec 19 lead (what happens, Get the wallet, Try the testnet) opens the explorer's first screen, before the switch only.
function showLead() {} // the Dec 19 card was removed; the header links to the testnet
function renderRoute(updateLookup = true, refreshOverview = false) {
  const {page, value, inclusion} = routeParts();
  showLead();
  const section = page === "search" ? "explorer" : page;
  for (const panel of document.querySelectorAll("[data-page]")) panel.hidden = panel.dataset.page !== section;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash.split("/")[0] === "#" + (page === "transaction" ? "explorer" : section)) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  positionCurrentTab();
  byId("funded-accounts").hidden = page !== "accounts" || !!value;
  byId("account-balances").hidden = page !== "accounts" || !value;
  byId("back-accounts").hidden = page !== "accounts" || !value;
  if (page === "accounts" && !value) {
    if (!refreshingFunded) void showFundedAccounts();
  } else if (fundedRead) {
    cancelFundedRead();
    if (fundedView) showFundedBlock();
    byId("refresh-funded").disabled = requestedSource !== "live";
  }
  const overview = page === "explorer" && !value;
  byId("overview").hidden = byId("chain-dashboard").hidden = !overview;
  document.body.classList.toggle("explorer-detail", !overview && page !== "network");
  byId("back-overview").hidden = section !== "explorer" || overview;
  const title = page === "explorer" && value ? "Block" : page === "search" ? "Search results" :
    page === "trade" && requestedSource === "demo" ? "Trading simulation" : pages[page];
  set("page-title", title);
  document.querySelector(".page-heading").hidden = page === "localnet";
  document.title = page === "localnet" ? "Silt Localnet · Recorded tests" : title + (site.localnet ? " · Silt Localnet" : " · Siltapp");
  byId("pair-control").hidden = page !== "trade" || !value || !state.snapshot?.markets.length;
  byId("back-markets").hidden = page !== "trade" || !value;
  const subnet = page === "subnets";
  const recorded = site.localnet && subnet && value === "recorded";
  const recordings = site.localnet && requestedSource === "demo" && subnet && !value;
  byId("block-search").hidden = recorded || recordings || page === "localnet";
  if (searchForm.hidden) setSearchGuideOpen(false);
  else if (!searchGuide.hidden && document.activeElement === searchInput) showSearchGuide();
  byId("source-status").hidden = recorded || recordings;
  byId("restore-recording").hidden = requestedSource !== "file";
  if (site.localnet) set("localnet-source-label", requestedSource === "file" && !recorded && page !== "localnet"
    ? "Imported snapshot · Preview only" : "Recorded tests · Test tokens");
  const tradeList = page === "trade" && !value && !!state.snapshot?.markets.length;
  byId("directory-layout").hidden = !(tradeList || (subnet && !value && !recordings));
  byId("subnet-recordings").hidden = !recordings;
  byId("directory-layout").classList.toggle("subnet-directory", subnet);
  byId("registered-subnets").hidden = !subnet;
  byId("market-table").hidden = subnet;
  document.querySelector(".market-rail").hidden = subnet;
  if (!byId("directory-layout").hidden) renderDirectory();
  byId("subnet-detail").hidden = !subnet || !value;
  byId("refresh-subnet").hidden = !subnet || !value || recorded || requestedSource !== "live";
  byId("error").hidden = !loadError || recorded || page === "localnet";
  const tickerLookup = subnet && value === "ticker" && !!inclusion;
  void showSubnet({value:subnet ? (recorded ? inclusion || "SN1" : tickerLookup ? inclusion : value) : "",recorded,byTicker:tickerLookup,source:requestedSource,view:state.snapshot});
  if (page === "trade" && state.snapshot) {
    const mode = inclusion === "terminal" ? "advanced" : "simple";
    if (state.mode !== mode) changeMode(mode);
    if ((state.market?.symbol ?? "") !== value) selectMarket(value);
    byId("empty-market").hidden = !!state.market || tradeList;
    renderTerminal();
    set("empty-title", state.snapshot.markets.length || value ? "Market unavailable" : "No listed markets yet");
    set("empty-reason", state.snapshot.markets.length ? "Choose an available trading pair." : state.snapshot.phase === "pow" ?
      "Subnet registration isn’t live yet." : "There are no registered markets in this view.");
    if (!state.market && value && state.source === "live" && state.snapshot.phase==="npos" && /^[A-Z][A-Z0-9]{1,11}$/.test(value)) {
      set("empty-reason","Reading the funded order book…");void fetchTradePair(value,state.snapshot);
    }
  }
  if (page === "trade" && !state.snapshot) {
    byId("empty-market").hidden = false;
    set("empty-title", loadError ? "Market data unavailable" : "Loading markets…");
    set("empty-reason", loadError || "Reading the available trading pairs.");
  }
  const showLesson = page === "trade" && !!value && state.source === "demo" && state.mode === "simple" &&
    state.market?.asks.length >= 2 && state.market.bids.length >= 1;
  byId("trade-walkthrough").hidden = !showLesson;
  if (!showLesson && byId("trade-walkthrough").open) resetTradeLesson();
  if (overview && state.source === "live" && requestedSource === "live" && state.snapshot) {
    void loadExplorerBlocks(state.snapshot);
    void loadExplorerStats(state.snapshot);
  }
  if (updateLookup) {
    lookupId++;
    if (page === "explorer" || page === "accounts") void lookup(page, value);
    if (page === "search") byId("block-detail").hidden = true;
    set("bridge-status", "");
  }
  historyView.show(page, value, inclusion, requestedSource === "live", MAINNET_GENESIS, refreshOverview);
}

async function savedSnapshot() {
  if (embedded) return JSON.parse(embedded.textContent);
  const response = await fetch(sourceUrl, {cache: "no-store", credentials: "same-origin"});
  if (!response.ok) throw new Error("The saved snapshot could not be loaded.");
  return response.json();
}

async function loadSnapshot(source = requestedSource, file = null, cursor = null) {
  if (site.localnet ? !["demo", "file"].includes(source) : source !== "live") return;
  const id = ++loadId;
  requestedSource = source;
  loadError = "";
  if (source !== state.source || source === "file") {
    resetFundedAccounts();
    const route = routeParts();
    historyView.show(route.page, route.value, route.inclusion, source === "live", MAINNET_GENESIS);
    lookupId++;
    state.fresh = false;
    state.snapshot = null;
    state.market = null;
    byId("workspace").hidden = byId("empty-market").hidden = byId("head-link").hidden = true;
    for (const key of ["head-height", "final-height", "consensus", "avg-block", "active-producers"]) set(key, "—");
    for (const key of ["consensus-note", "final-note", "avg-block-note", "active-producers-note"]) set(key, "");
    state.stats = null;
    byId("milestones").hidden = byId("producers").hidden = true;
    byId("mining-finality-note").hidden = true;
    for (const key of ["blocks","identity","market-list","account-fields","block-fields","proof","bridge-status"]) set(key, "");
    set("ledger", "");
    byId("block-detail").hidden = byId("subnet-detail").hidden = true;
    byId("pair").replaceChildren(element("option", "Loading…"));
    byId("pair").disabled = true;
    state.page = 0;
    renderDirectory(); renderRoute(false);
    set("source-status", source === "live" ? "Connecting to the mainnet observer…" : "Opening snapshot…");
  }
  byId("more-markets").hidden = true;
  byId("error").hidden = true;
  try {
    let raw;
    if (source === "live") raw = await loadNetwork(cursor, null, false);
    else if (source === "file") {
      let selected = file;
      if (!selected && serverSnapshot) {
        const response = await fetch(new URL("./selected-snapshot.json", document.baseURI), {cache: "no-store"});
        if (!response.ok) throw new Error("The selected snapshot could not be opened.");
        selected = await response.blob();
      }
      if (!selected || selected.size > 16 * 1024 * 1024) throw new Error("Choose a JSON snapshot smaller than 16 MiB.");
      raw = JSON.parse(await selected.text());
    } else raw = await savedSnapshot();
    const snapshot = validateSnapshot(raw);
    if (id !== loadId) return;
    // An observer read can return while the trader is still editing.
    const previous = state.market?.symbol;
    const quantity = byId("quantity").value;
    const limit = byId("limit").value;
    state.snapshot = snapshot;
    paged = cursor != null;
    marketCursors = new Map(snapshot.markets.map(m => [m.symbol, cursor]));
    state.source = source;
    state.fresh = source === "live";
    if (state.fresh) lastLiveRead = Date.now();
    state.file = file;
    const selector = byId("pair");
    selector.replaceChildren(...snapshot.markets.map(m => {
      const option = element("option", m.symbol + " / SILT"); option.value = m.symbol; return option;
    }));
    selector.disabled = !snapshot.markets.length;
    if (selector.disabled) selector.append(element("option", "No markets"));
    renderIdentity(); renderExplorer(); renderDirectory();
    const route = routeParts();
    const symbol = route.page === "trade" ? route.value : "";
    selectMarket(symbol);
    if (previous === symbol && symbol) {
      byId("quantity").value = quantity;
      byId("limit").value = limit;
      renderQuote();
    }
    // Account lookups stay at the block shown in their result until refreshed.
    renderRoute(!previous && !byId("account-fields").childElementCount && !byId("block-fields").childElementCount, refreshing);
  } catch (error) {
    if (id !== loadId) return;
    state.fresh = false;
    loadError = error.message;
    byId("error").hidden = independentDemoPage();
    set("error", error.message);
    set("source-status", state.snapshot ? "Last successful read · block " + state.snapshot.height.toLocaleString("en-US") : (source === "live" ? "Mainnet observer unavailable" : "Snapshot unavailable"));
    if (!state.snapshot) {
      set("account-status", "No network data loaded.");
      renderDirectory(); renderRoute(false);
    }
    if (!fundedView && source === "live") set("funded-status", "Mainnet balances are unavailable. " + error.message);
    renderQuote();
  }
}

function navigateTradingMode(mode) {
  if (!state.market) return;
  const hash = "#trade/" + state.market.symbol + (mode === "advanced" ? "/terminal" : "");
  if (location.hash !== hash) history.pushState(null, "", hash);
  changeMode(mode);
  renderRoute(false);
}

function changeMode(mode) {
  state.mode = mode;
  const market = state.market;
  if (market && !byId("limit").value) byId("limit").value = (state.side === "buy" ? market.bids[0] : market.asks[0])?.price ?? "";
  set("bridge-status", "");
  renderQuote(); renderTerminal();
}

let lessonStep = 0;
function resetTradeLesson() {
  lessonStep = 0;
  byId("trade-walkthrough").open = false;
  set("trade-lesson", "Preview a small buy, buy across two prices, then see what sellers receive for the same quantity. Each example fills in the swap form using recorded orders.");
  set("trade-lesson-next", "Preview a small buy");
}

byId("trade-lesson-next").addEventListener("click", () => {
  const market = state.market;
  if (!market || state.source !== "demo" || state.mode !== "simple") return;
  if (lessonStep === 3) {
    resetTradeLesson();
    byId("trade-walkthrough").querySelector("summary").focus();
    return;
  }
  lessonStep++;
  const first = market.asks[0], second = market.asks[1];
  const quantity = lessonStep === 1 ? first.quantity : formatGrains(grains(first.quantity) + grains(second.quantity));
  const side = lessonStep === 3 ? "sell" : "buy";
  state.side = side;
  byId("quantity").value = quantity;
  renderNearBook();
  renderQuote();
  const total = byId("swap-value").textContent;
  const unit = " " + market.symbol;
  const explanation = lessonStep === 1 ? "The lowest sell offer covers all " + quantity + unit + " at " + first.price + " SILT per token."
    : lessonStep === 2 ? "The first seller offers " + first.quantity + unit + ". The next " + second.quantity + unit + " cost " + second.price + " SILT each."
    : "Selling the same " + quantity + unit + " uses the buyers’ prices.";
  const amount = total === "—" ? " The recorded orders cannot fill this quantity." :
    (side === "buy" ? " The cost is " : " The proceeds are ") + total + " SILT before the network fee.";
  set("trade-lesson", "Step " + lessonStep + " of 3. " + explanation + amount);
  set("trade-lesson-next", ["", "Try a larger buy", "Compare a sale", "Finish walkthrough"][lessonStep]);
});

byId("workspace").addEventListener("input", resetTradeLesson);
byId("workspace").addEventListener("click", event => {
  if (event.target.closest("button") && byId("trade-walkthrough").open) resetTradeLesson();
});

for (const side of ["buy", "sell"]) byId(side).addEventListener("click", () => {
  state.side = side;
  byId("limit").value = "";
  changeMode(state.mode);
  renderNearBook();
});
byId("open-terminal").addEventListener("click", () => {
  navigateTradingMode("advanced");
  byId("advanced").focus();
});
byId("near-book").addEventListener("click", event => {
  const button = event.target.closest("button[data-quantity]");
  if (!button) return;
  byId("quantity").value = button.dataset.quantity;
  set("bridge-status", ""); renderQuote(); byId("quantity").focus();
});
for (const side of ["bids", "asks"]) byId(side).addEventListener("click", event => {
  const button = event.target.closest("button[data-price]");
  if (!button) return;
  state.side = side === "bids" ? "buy" : "sell";
  byId("limit").value = button.dataset.price;
  changeMode("advanced"); renderNearBook(); byId("limit").focus();
});
for (const mode of ["simple","advanced"]) byId(mode).addEventListener("click", () => navigateTradingMode(mode));
for (const id of ["quantity","limit"]) byId(id).addEventListener("input", () => {set("bridge-status", ""); renderQuote();});
for (const unit of ["alpha", "silt"]) byId("unit-" + unit).addEventListener("click", () => {state.chartUnit = unit; renderChart();});
byId("pair").addEventListener("change", event => {location.hash = "trade/" + event.target.value + (state.mode === "advanced" ? "/terminal" : "");});
byId("review").addEventListener("click", async () => {
  if (!state.intent || state.source !== "live" || !state.fresh || state.busy) return;
  if (Date.now() - lastLiveRead > 60000) {await loadSnapshot("live", null, marketCursors.get(state.market.symbol)); set("bridge-status", "Book refreshed. Check the quote before continuing."); return;}
  state.busy = true;
  const intent = {...state.intent, genesis: state.snapshot.genesis, ticker: state.market.symbol};
  renderQuote();
  try {
    const receipt = await reviewTrade(intent);
    const fallback = intent.operation === "sell"
      ? "Immediate sell requires a wallet with Sell now or the chain CLI."
      : "For manual entry, enter " + intent.quantity + " " + intent.ticker + " under " +
        ({buy:"Buy now",bid:"Place bid",ask:"Place ask"})[intent.operation] +
        (intent.operation === "buy" ? ". Confirm the maximum price is at most " : " at ") + intent.limit + " SILT per " + intent.ticker + ".";
    set("bridge-status", receipt.message + " In a wallet with order import, open Markets, select " + intent.ticker +
      " and choose Import Siltapp order. " + fallback);
  }
  catch (error) {set("bridge-status", error.message);}
  finally {state.busy = false; renderQuote();}
});
byId("restore-recording").addEventListener("click", () => void loadSnapshot("demo"));
for (const link of document.querySelectorAll("[data-recording-link]")) link.addEventListener("click", event => {
  if (requestedSource === "file" && !link.hash.startsWith("#subnets/recorded/") && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    void loadSnapshot("demo");
  }
});
byId("refresh-subnet").addEventListener("click",()=>void loadSnapshot());
byId("refresh").addEventListener("click", () => {
  const {page,value,inclusion} = routeParts();
  historyView.show(page, value, inclusion, requestedSource === "live", MAINNET_GENESIS, true);
  void loadSnapshot(requestedSource, state.file);
});
byId("market-search").addEventListener("input", () => {state.page = 0; renderDirectory();});
byId("more-markets").addEventListener("click", async () => {
  const button = byId("more-markets");
  const initial = state.snapshot;
  const cursor = initial?.nextSubnetCursor;
  if (state.source !== "live" || cursor == null || button.disabled) return;
  button.disabled = true;
  paged = true;
  try {
    const next = validateSnapshot(await loadNetwork(cursor, initial));
    if (initial !== state.snapshot || requestedSource !== "live") return;
    if (next.genesis !== initial.genesis || next.hash !== initial.hash) throw new Error("The observer could not return the same block. Refresh the directory.");
    const combined = validateSnapshot({...initial, nextSubnetCursor: next.nextSubnetCursor, markets: [...initial.markets, ...next.markets]});
    state.snapshot = combined;
    for (const m of next.markets) {
      marketCursors.set(m.symbol, cursor);
      const option = element("option", m.symbol + " / SILT"); option.value = m.symbol; byId("pair").append(option);
    }
    renderDirectory(); renderIdentity(); renderExplorer();
  } catch (error) {
    if (state.snapshot === initial) {byId("error").hidden = false; set("error", error.message);}
  } finally {button.disabled = false;}
});
byId("prev-page").addEventListener("click", () => {state.page--; renderDirectory();});
byId("next-page").addEventListener("click", () => {state.page++; renderDirectory();});
byId("import").addEventListener("click", () => byId("file").click());
byId("file").addEventListener("change", e => {
  if (site.localnet && e.target.files[0]) void loadSnapshot("file", e.target.files[0]);
  e.target.value = "";
});
const searchForm = byId("block-search");
const searchInput = byId("block-input");
const searchGuide = byId("search-guide");
const searchChoices = byId("search-choices");

function setSearchGuideOpen(open) {
  // Remove closing suggestions from keyboard and pointer navigation immediately.
  searchGuide.inert = !open;
  searchGuide.hidden = !open;
}

function showSearchGuide() {
  const live = requestedSource === "live";
  const snapshot = state.snapshot;
  const markets = snapshot?.markets ?? [];
  let matches = [];
  try { matches = searchMatches(searchInput.value, markets, live, snapshot); }
  catch { /* An incomplete address can fail its checksum while being typed. */ }
  const examples = byId("search-examples");
  searchChoices.hidden = !matches.length;
  examples.hidden = !!matches.length;
  set("search-guide-title", matches.length ? "Look up" : "Search examples");
  if (matches.length) {
    searchChoices.replaceChildren(...matches.map(({label, detail, href}, index) => {
      const item = element("li");
      const link = element("a");
      link.href = href;
      link.append(element("strong", label), element("span", detail));
      if (index === 0 && matches.length > 1) {
        const enter = element("kbd", "Enter");
        enter.setAttribute("aria-hidden", "true");
        link.append(enter);
      }
      item.append(link);
      return item;
    }));
  } else {
    const rows = live ? [
      ["Block", "64 or a full block hash"],
      ["Address", "5… · 48-character Silt address"],
      ["Subnet", "SN64 or ticker VECTOR"],
      ["Extrinsic", "0x… · full extrinsic hash or transaction ID"]
    ] : [["Saved block", snapshot ? snapshot.height + " or its full hash" : "Block height or full hash"]];
    if (!live && markets.length) rows.push(["Saved subnet", markets.slice(0, 2).map(m => m.symbol).join(" or ")]);
    examples.replaceChildren(...rows.flatMap(([label, detail]) => [element("dt", label), element("dd", detail)]));
  }
  setSearchGuideOpen(true);
}

searchInput.addEventListener("focus", showSearchGuide);
searchInput.addEventListener("click", showSearchGuide);
searchForm.addEventListener("focusout", event => {
  if (!searchForm.contains(event.relatedTarget)) setSearchGuideOpen(false);
});
document.addEventListener("pointerdown", event => {
  if (!searchForm.contains(event.target)) setSearchGuideOpen(false);
});
searchForm.addEventListener("keydown", event => {
  if (event.key === "Escape" && !searchGuide.hidden) {
    event.preventDefault();
    searchInput.focus();
    setSearchGuideOpen(false);
    return;
  }
  if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
  if (event.target === searchInput) {
    if (event.key === "ArrowUp") return;
    showSearchGuide();
  } else if (!searchChoices.contains(event.target)) return;
  if (searchChoices.hidden) return;
  const links = [...searchChoices.querySelectorAll("a")];
  const index = links.indexOf(event.target);
  event.preventDefault();
  (event.key === "ArrowDown" ? links[Math.min(index + 1, links.length - 1)] : links[index - 1] ?? searchInput).focus();
});
searchChoices.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if (location.hash === link.hash) byId("content").focus({preventScroll:true});
  setSearchGuideOpen(false);
});

for (const type of ["block","account"]) byId(type + "-search").addEventListener("submit", e => {
  e.preventDefault();
  const value = byId(type + "-input").value.trim();
  try {
    const target = type === "block" ? searchTarget(value, state.snapshot?.markets ?? [], requestedSource === "live", state.snapshot) :
      "#accounts/" + receivingAddress("0x" + accountId(value));
    if (type === "block") {
      setSearchGuideOpen(false);
      byId("block-input").removeAttribute("aria-invalid");
      byId("global-search-error").hidden = true;
    }
    if (location.hash === target) { historyView.reset(); renderRoute(); }
    else location.hash = target;
  } catch (error) {
    if (type === "block") {
      setSearchGuideOpen(false);
      byId("block-input").setAttribute("aria-invalid", "true");
      set("global-search-error", error.message);
      byId("global-search-error").hidden = false;
      return;
    }
    lookupId++;
    historyView.reset();
    byId(type + "-fields").replaceChildren();
    set(type + "-status", error.message);
    if (type === "block") byId("block-detail").hidden = false;
  }
});
byId("block-input").addEventListener("input", () => {
  byId("block-input").removeAttribute("aria-invalid");
  byId("global-search-error").hidden = true;
  showSearchGuide();
});
window.addEventListener("keydown", event => {
  if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented ||
      byId("block-search").hidden || event.target.closest?.("input, textarea, select, [contenteditable=true]")) return;
  event.preventDefault();
  byId("block-input").focus();
});
function configureSite() {
  document.documentElement.dataset.environment = site.localnet ? "localnet" : "mainnet";
  for (const el of document.querySelectorAll("[data-localnet-only]")) el.hidden = !site.localnet;
  for (const el of document.querySelectorAll("[data-mainnet-only]")) el.hidden = site.localnet;
  for (const link of document.querySelectorAll("[data-mainnet-link]")) link.href = site.mainnetUrl + link.hash;
  for (const link of document.querySelectorAll("[data-localnet-link]")) link.href = site.localnetUrl + link.hash;
  set("environment-name", site.localnet ? "Localnet demo" : "Mainnet");
  if (site.localnet) {
    byId("site-brand").href = "#localnet";
    byId("site-brand").setAttribute("aria-label", "Silt Localnet home");
    byId("block-input").placeholder = "Search a saved block or market…";
    document.querySelector('label[for="block-input"]').textContent = "Saved block or market";
    set("search-instructions", "Search a block or subnet from this recording. Use the down arrow to choose a lookup.");
    document.querySelector('meta[name="description"]').content =
      "Explore recorded test runs. Preview an order with test tokens or follow a Stocktensor forecast through grading and payout.";
  } else {
    document.querySelector('[data-page="localnet"]').remove();
  }
}

function independentDemoPage() {
  const {page, value} = routeParts();
  return site.localnet && (page === "localnet" || (page === "subnets" && (value === "recorded" || (!value && requestedSource === "demo"))));
}

let startedSnapshot = false;
function openRoute() {
  const destination = site.redirect(location.hash);
  if (destination) {
    location.replace(destination);
    return;
  }
  renderRoute();
  if (!startedSnapshot && !independentDemoPage()) {
    startedSnapshot = true;
    void loadSnapshot();
  }
}

configureSite();
if (serverSnapshot && !location.hash) history.replaceState(null, "", "#explorer");
const offlineEntry = byId("embedded-subnet-evidence")?.dataset.subnet;
if (site.localnet && embedded && !location.hash && offlineEntry && /^SN[1-9][0-9]{0,19}$/.test(offlineEntry)) {
  history.replaceState(null, "", "#subnets/recorded/" + offlineEntry);
}
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  byId("content").focus({preventScroll: true});
  byId("content").scrollIntoView({behavior: "auto", block: "start"});
});
// Keep links and controls out of keyboard navigation while a disclosure animates closed.
document.addEventListener("toggle", ({target}) => {
  if (target instanceof HTMLDetailsElement) {
    const body = target.querySelector(":scope > .disclosure-body");
    if (body) body.inert = !target.open;
  }
}, true);
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
let routeEntrance;
window.addEventListener("hashchange", () => {
  setSearchGuideOpen(false);
  byId("global-search-error").hidden = true;
  byId("block-input").removeAttribute("aria-invalid");
  openRoute();
  const content = byId("content");
  content.focus({preventScroll: true});
  routeEntrance?.cancel();
  if (!motionPreference.matches) {
    routeEntrance = content.animate(
      [{opacity: 0.68, transform: "translateY(7px)"}, {opacity: 1, transform: "none"}],
      {duration: 260, easing: "cubic-bezier(.22, 1, .36, 1)"}
    );
  }
  window.scrollTo({top: 0, left: 0, behavior: "auto"});
});
new ResizeObserver(() => renderChart()).observe(byId("chart"));
// Keep page content clear of the fixed phone tab bar, whatever its rendered height.
const navigationBar = document.querySelector(".navigation");
new ResizeObserver(() => {
  const fixed = getComputedStyle(navigationBar).position === "fixed";
  document.documentElement.style.setProperty("--nav-height", fixed ? navigationBar.getBoundingClientRect().height + "px" : "0px");
}).observe(navigationBar);
openRoute();
window.setInterval(tickCountdowns, 1000);
window.setInterval(async () => {
  const route=routeParts();
  if (document.hidden || route.page === "accounts" || (route.page==="subnets" && route.value) || paged || requestedSource !== "live" || refreshing || state.busy || !state.snapshot) return;
  refreshing = true;
  try {await loadSnapshot();} finally {refreshing = false;}
}, 15000);
