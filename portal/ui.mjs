// Small DOM helpers for the portal. Text from the chain is always set as text, never as HTML.
import {formatAmount, formatPrice, formatPercent, shortAddress, formatCompact, alphaFor} from "./lib/units.mjs";
import {explain} from "./wallet.mjs";
import {readAddress, TEXT as ADDRESS_TEXT} from "./lib/address.mjs";

/** h("div.panel#id", {attrs, on: {click}}, ...children) */
export function h(spec, attrs, ...children) {
  if (attrs === null || typeof attrs !== "object" || attrs instanceof Node || Array.isArray(attrs)) { children.unshift(attrs); attrs = {}; }
  const [, tag = "div", id, classes] = /^([a-z0-9]+)?(?:#([\w-]+))?((?:\.[\w-]+)*)$/i.exec(spec) ?? [];
  const el = document.createElement(tag);
  if (id) el.id = id;
  if (classes) el.className = classes.slice(1).replace(/\./g, " ");
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === "class") el.className += (el.className ? " " : "") + v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export const clear = (el, ...children) => { el.replaceChildren(); append(el, children); return el; };

export const amount = (g, opts) => g === null || g === undefined ? "—" : formatAmount(g, opts);
export {formatPrice as price, formatPercent as percent, shortAddress as short};
export const compact = g => g === null || g === undefined ? "—" : formatCompact(g);

export function subnetName(m) { return m?.ticker ?? "SN" + m?.netuid; }
export function subnetTag(m, {name = true} = {}) {
  return h("span.subnet", h("span.glyph", {"aria-hidden": "true"}, m.glyph || "·"), h("b", subnetName(m)),
    h("span.sub.small", m.ticker ? "SN" + m.netuid + (name && m.name ? " · " + m.name : "") : (name && m.name ? m.name : "no ticker")));
}
/** A price change: an arrow and the up/down colour, never colour alone ("▲ 1.20%", "▼ 0.40%"). */
export function change(x) {
  if (x === null || x === undefined || Number.isNaN(x)) return h("span.sub", "—");
  const pct = formatPercent(Math.abs(x)).replace(/^[+−-]/, "");
  return h("span.chg", {class: changeClass(x)}, x > 0 ? "▲ " : x < 0 ? "▼ " : "", pct);
}
export const changeClass = x => x === null || x === undefined ? "sub" : x > 0 ? "bid" : x < 0 ? "ask" : "sub";

export function stat(label, value, cls, note) { return h("div.panel.stat", h("dt", label), h("dd", {class: cls}, value), note ? h("p.stat-note", note) : null); }
/** "Era 12" with "Next era in 8 h 54 m" under it. */
export const eraStat = (era, leftMs, duration) => stat("Era", String(era), "", leftMs !== null ? "Next era in " + duration(leftMs) : null);

export function tabs(options, current, onPick, label = "Choose") {
  return h("div.tabs", {role: "tablist", "aria-label": label}, options.map(([value, text]) =>
    h("button", {type: "button", role: "tab", "aria-selected": String(value === current), class: value === current ? "on" : "", on: {click: () => onPick(value)}}, text)));
}

/** A sortable table. columns: [{key, label, num, sort(row) → comparable, cell(row) → node|text}] */
// Phones show each row as a card: every cell is labelled with its column (data-label); a column
// with phone: "title" heads the card, phone: "hide" drops it.
const labelText = l => typeof l === "string" ? l : l?.classList?.contains("sr-only") ? "" : l?.textContent ?? "";
// ---- Tables (taostats conventions) -----------------------------------------------------------
// A table with an `id` keeps its sort and page in the URL ("#validators?va.s=rate&va.d=-1&va.p=2"),
// so any view can be shared; it pages long lists (25 / 50 / 100 rows) and redraws itself in place.
// Without rows yet and an empty text starting "Loading", it shows skeleton rows. A column with
// narrow: true hides below 1360 px; phone: "hide" / "title" shape the phone cards.
export function hashQuery() { const i = location.hash.indexOf("?"); return new URLSearchParams(i < 0 ? "" : location.hash.slice(i + 1)); }
export function setHashQuery(update) {
  const q = hashQuery(); for (const [k, v] of Object.entries(update)) v === null || v === undefined ? q.delete(k) : q.set(k, String(v));
  const base = location.hash.split("?")[0] || "#", qs = q.toString();
  history.replaceState(history.state, "", base + (qs ? "?" + qs : ""));
}
const SIZES = [25, 50, 100];
export function table(opts) {
  const {columns, rows, onSort, empty = "Nothing here yet.", rowAttrs = () => ({}), id = null, pageSize = 25} = opts;
  let {sortKey, sortDir = -1} = opts, page = 1, size = pageSize;
  if (id) {
    const q = hashQuery();
    if (q.get(id + ".s") && columns.some(c => c.key === q.get(id + ".s") && c.sort)) { sortKey = q.get(id + ".s"); sortDir = Number(q.get(id + ".d")) < 0 ? -1 : 1; }
    size = SIZES.includes(Number(q.get(id + ".n"))) ? Number(q.get(id + ".n")) : pageSize;
    page = Math.max(1, Number(q.get(id + ".p")) || 1);
  }
  const sorted = [...rows];
  const col = columns.find(c => c.key === sortKey);
  if (col?.sort) sorted.sort((a, b) => {
    const x = col.sort(a), y = col.sort(b);
    if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * sortDir;
  });
  const paged = id && sorted.length > SIZES[0];
  const pages = paged ? Math.ceil(sorted.length / size) : 1;
  if (page > pages) page = pages;
  const shown = paged ? sorted.slice((page - 1) * size, page * size) : sorted;
  let wrap = null;
  const redraw = () => { const next = table(opts); (wrap ?? el).replaceWith(next); };
  const sortBy = (k, d) => { if (id) { setHashQuery({[id + ".s"]: k, [id + ".d"]: d, [id + ".p"]: null}); } onSort ? onSort(k, d) : null; if (id) redraw(); };
  const loading = !rows.length && /^Loading/.test(empty);
  const el = h("table.cards", h("thead", h("tr", columns.map(c => h("th", {class: (c.num ? "num" : "") + (c.narrow ? " nw-hide" + (c.narrow === 2 ? " nw2-hide" : "") : ""), scope: "col", "aria-sort": c.key === sortKey ? (sortDir > 0 ? "ascending" : "descending") : undefined},
      c.sort && (onSort || id) ? h("button.th", {type: "button", on: {click: () => sortBy(c.key, c.key === sortKey ? -sortDir : -1)}}, c.label, c.key === sortKey ? (sortDir > 0 ? " ▴" : " ▾") : "") : c.label)))),
    h("tbody", shown.length ? shown.map(r => h("tr", rowAttrs(r), columns.map(c => h("td", {class: [c.num ? "num" : "", c.phone ? "ph-" + c.phone : "", c.narrow ? "nw-hide" + (c.narrow === 2 ? " nw2-hide" : "") : ""].join(" ").trim(), "data-label": labelText(c.label)}, c.cell(r)))))
      : loading ? Array.from({length: 5}, () => h("tr.skel", columns.map(c => h("td", {class: c.num ? "num" : ""}, h("span.skeleton", "\u00a0")))))
      : h("tr", h("td.empty", {colSpan: columns.length}, empty))));
  if (!paged) return el;
  const go = p => { setHashQuery({[id + ".p"]: p > 1 ? p : null}); redraw(); };
  wrap = h("div.dtable", el, h("div.pager",
    h("span.sub.small", `Showing ${((page - 1) * size + 1).toLocaleString("en-US")}–${Math.min(page * size, sorted.length).toLocaleString("en-US")} of ${sorted.length.toLocaleString("en-US")}`),
    h("span.grow"),
    h("label.small.sub", "Rows ", h("select", {"aria-label": "Rows per page", on: {change: e => { setHashQuery({[id + ".n"]: e.target.value, [id + ".p"]: null}); redraw(); }}},
      SIZES.map(n => h("option", {value: String(n), selected: n === size}, String(n))))),
    h("button.small", {type: "button", disabled: page <= 1, on: {click: () => go(page - 1)}}, "‹ Prev"),
    h("span.small.mono", `${page} / ${pages}`),
    h("button.small", {type: "button", disabled: page >= pages, on: {click: () => go(page + 1)}}, "Next ›")));
  return wrap;
}

// ---- Toasts and the transaction flow ---------------------------------------------------------
let toastRoot = null;
export function toastHost(el) { toastRoot = el; }
export function toast(title, detail = "", kind = "info", ms = 6000) {
  if (!toastRoot) return {update() {}, close() {}};
  const t = h("div.toast", {class: kind, role: "status"});
  const set = (ti, de, k) => { t.className = "toast " + (k ?? kind); clear(t, h("span.toast-mark", {"aria-hidden": "true"}, mark(k ?? kind)), h("div", h("b", ti), de ? h("div.sub", de) : null), h("button.toast-x", {type: "button", "aria-label": "Dismiss", on: {click: close}}, "×")); };
  let timer = null;
  const close = () => { clearTimeout(timer); t.remove(); };
  const arm = m => { clearTimeout(timer); if (m) timer = setTimeout(close, m); };
  set(title, detail, kind); toastRoot.append(t); arm(ms);
  return {update(ti, de, k, m = 0) { set(ti, de, k); arm(m); }, close};
}
const mark = k => ({ok: "✓", error: "!", wait: "…", info: "•"})[k] ?? "•";

/**
 * Send a call through the wallet with the standard status toasts.
 * `what` is a short plain line ("Buy STOCK · 25 SILT"). Returns the last status.
 */
// Resolves with the last status. With until: "in-block" it resolves as soon as the transaction is
// in a block (finality can trail by ~45 s), and the toast keeps following it to final.
/** The outcome of a transaction, in place beside the form that sent it. */
export function txResult(box, s, what, ctx) {
  if (!box) return;
  const link = s.txHash ? h("a.inline.small", {href: "#tx/" + s.txHash}, "View transaction") : null;
  const at = s.blockNumber ? h("a.inline.small", {href: "#block/" + s.blockNumber}, "block " + s.blockNumber.toLocaleString("en-US")) : null;
  if (s.status === "awaiting-approval" || s.status === "submitted") clear(box, h("p.result.wait", s.status === "submitted" ? "Sent; waiting for a block…" : "Approve in Silt Wallet…"));
  else if (s.status === "in-block" || s.status === "final") clear(box, h("p.result.ok", h("b", s.status === "final" ? "Done. " : "In a block. "), summarizeEvents(s.events, ctx) || what, at ? [" · ", at] : null, link ? [" · ", link] : null));
  else if (s.status === "rejected") clear(box, h("p.result.sub", "Not sent: you declined in Silt Wallet."));
  else clear(box, h("p.result.err", h("b", s.status === "dropped" ? "Dropped. " : "Failed. "), explain(s.error), link ? [" · ", link] : null));
}

export async function sendTx(ctx, call, {what, memo, onInBlock, until = "final", explorer = true, into = null} = {}) {
  const t = toast("Waiting for approval in Silt Wallet", what, "wait", 0);
  const pending = ctx.recordPending?.({what, status: "awaiting-approval"});
  let early = null;
  const inBlock = new Promise(r => { early = r; });
  const done = ctx.wallet.submit(call, {memo: memo ?? what, onStatus: s => {
    if (s.status === "in-block" && until === "in-block") early(s);
    pending?.update(s); txResult(into, s, what, ctx);
    if (s.status === "awaiting-approval") t.update("Waiting for approval in Silt Wallet", what, "wait");
    else if (s.status === "submitted") t.update("Submitted", short(s.txHash), "wait");
    else if (s.status === "in-block") { t.update("In block " + s.blockNumber?.toLocaleString("en-US"), summarizeEvents(s.events, ctx) || what, "ok"); onInBlock?.(s); }
    else if (s.status === "final") t.update("Confirmed", what, "ok", 6000);
    else if (s.status === "rejected") t.update("Not sent", explain(s.error), "error", 6000);
    else t.update(s.status === "dropped" ? "Dropped" : "Failed", explain(s.error), "error", 12000);
  }});
  return Promise.race([done, inBlock]);
}
const short = x => x ? x.slice(0, 6) + "…" + x.slice(-4) : "";

/** After an order: if part of it now rests on the book, say so and link to where it can be cancelled. */
export function restingNote(events, netuid) {
  const ev = events ?? [], placed = ev.find(e => e.name === "OfferPlaced");
  if (!placed || ev.some(e => e.name === "OfferClosed" && String(e.data.offer_id) === String(placed.data.offer_id))) return null;
  return h("p.small.warn", "Part of your order didn’t fill at your price limit. It is now an open order on the book (refundable deposit held). ", h("a.inline", {href: "#trade/" + netuid + "/advanced"}, "See it and cancel it in Open orders"), ".");
}

/** One line from a transaction's events: fills, refunds, stake changes. */
export function summarizeEvents(events, ctx) {
  if (!events?.length) return "";
  const trades = events.filter(e => e.pallet === "OrderBook" && e.name === "Trade");
  if (trades.length) {
    const alpha = trades.reduce((s, e) => s + BigInt(e.data.alpha), 0n), silt = trades.reduce((s, e) => s + BigInt(e.data.silt), 0n);
    const m = ctx?.marketOf?.(Number(trades[0].data.netuid));
    const rest = events.some(e => e.name === "OfferPlaced") ? "; the rest is an open order on the book" : "";
    return `${trades[0].data.taker_side === "Buy" ? "Bought" : "Sold"} ${amount(alpha)} ${subnetName(m ?? {netuid: trades[0].data.netuid})} for ${amount(silt)} SILT${rest}`;
  }
  if (events.some(e => e.name === "OfferPlaced")) return "Order placed; it rests on the book";
  if (events.some(e => e.name === "OfferClosed")) return "Order closed; escrow refunded";
  const bonded = events.find(e => e.name === "Bonded");
  if (bonded) return `Staked ${amount(BigInt(bonded.data.amount))} SILT`;
  const unb = events.find(e => e.name === "Unbonded");
  if (unb) return `Unstaked ${amount(BigInt(unb.data.amount))} SILT`;
  return "";
}

/** Live-updating relative era countdown text. */
export function duration(ms) {
  if (!isFinite(ms) || ms < 0) return "—";
  const m = Math.floor(ms / 60000), hh = Math.floor(m / 60), mm = m % 60;
  return hh ? `${hh} h ${String(mm).padStart(2, "0")} m` : `${mm} m`;
}

/** A small SVG line chart (simple mode). points: [[x, y]] */
export function sparkline(points, {width = 600, height = 180, cls = "line"} = {}) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "spark " + cls);
  svg.setAttribute("role", "img");
  if (points.length < 2) return svg;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sx = x => (x - x0) / (x1 - x0 || 1) * width, sy = y => height - 8 - (y - y0) / (y1 - y0 || 1) * (height - 16);
  const d = points.map((p, i) => (i ? "L" : "M") + sx(p[0]).toFixed(1) + " " + sy(p[1]).toFixed(1)).join(" ");
  const area = document.createElementNS(svg.namespaceURI, "path");
  area.setAttribute("d", d + ` L${width} ${height} L0 ${height} Z`); area.setAttribute("class", "area");
  const line = document.createElementNS(svg.namespaceURI, "path");
  line.setAttribute("d", d); line.setAttribute("class", "stroke"); line.setAttribute("vector-effect", "non-scaling-stroke");
  svg.append(area, line);
  return svg;
}

export function notice() {
  return h("p.notice", "siltapp is an interface to the on-chain order book; your wallet signs every order.");
}

// What is left of an order, in alpha. A buy order holds SILT, so it also shows that.
export function orderLeft(ctx, o) {
  const name = subnetName(ctx.marketOf(o.netuid) ?? {netuid: o.netuid});
  return o.side === "Buy" ? `${amount(alphaFor(o.amount, o.price))} ${name} · ${amount(o.amount)} SILT` : `${amount(o.amount)} ${name}`;
}

// The chain's fee ceiling for a call, from a cache; asks the source once and redraws when known.
const feeCache = new Map();
export function feeFor(ctx, call, redraw) {
  const key = JSON.stringify(call);
  if (feeCache.has(key)) return feeCache.get(key);
  feeCache.set(key, null);
  ctx.source?.feeCeiling?.(call).then(f => { feeCache.set(key, f); if (f !== null) redraw(); }, () => {});
  return null;
}
export const feeText = f => f === null ? "—" : "up to " + amount(f) + " SILT";
export const FEE_TITLE = "Charged when the transaction runs; the part it doesn't use is refunded. Silt Wallet shows the final fee.";
// A place_offer with the same shape as the real one; the fee doesn't depend on the amounts.
export const offerTemplate = (netuid, side) => ({pallet: "OrderBook", method: "place_offer", args: {netuid, side: side === "buy" ? "Buy" : "Sell", amount: "1000000", price: {n: 1, d: 1}, stake_to: null, from_hotkey: null, on_limit: "Rest"}});

/** A label with a short explanation on hover (dotted underline). */
export const tip = (label, text) => h("span.tip", {"data-tip": text, tabindex: "0"}, label);

// ---- Explorer links and times ------------------------------------------------------------------
/** "12 s ago", "4 m ago", "3 h ago", "2 d ago". */
export function ago(ms, now = Date.now()) {
  if (!ms) return "—";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} m ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
}
export const utc = ms => ms ? new Date(ms).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "—";
/** "block 400,000 · about Dec 19": a block's approximate date from the newest block and the block time. */
export function blockDate(n, head, blockMs = 3000, now = Date.now()) {
  if (!head?.best || !Number.isFinite(Number(n))) return "";
  const t = new Date(now + (Number(n) - head.best) * blockMs);
  return t.toLocaleDateString("en-US", {month: "short", day: "numeric", year: Math.abs(t - now) > 300 * 86400e3 ? "numeric" : undefined});
}
export const blockLink = (n, text) => h("a.inline", {href: "#block/" + n}, text ?? "#" + Number(n).toLocaleString("en-US"));
// Ids: shortened, the full value on hover, and a copy button beside them (taostats' convention).
export const txLink = (hash, text) => h("span.id", h("a.inline.mono", {href: "#tx/" + hash, title: hash}, text ?? hash.slice(0, 8) + "…" + hash.slice(-6)), copyIcon(hash));
// Addresses (ADDRESS-WORDING.md): other people's addresses show silt_… when the chain knows the
// account's key, otherwise 5…; shortened, with copy and the full value on hover; v1 accounts carry
// a "v1 account" label. Lookups are batched; app.mjs sets the source.
let addressSource = null;
const addrQueue = new Map(); // address → [updaters]
let addrTimer = null;
export function setAddressSource(fn) { addressSource = fn; }
function lookupAddress(address, update) {
  if (!addressSource || !/^5/.test(address)) return;
  (addrQueue.get(address) ?? addrQueue.set(address, []).get(address)).push(update);
  if (addrTimer) return;
  addrTimer = setTimeout(async () => {
    const batch = new Map(addrQueue); addrQueue.clear(); addrTimer = null;
    let info = new Map();
    try { info = await addressSource([...batch.keys()]); } catch { /* unknown: keep the 5… form */ }
    for (const [a, fns] of batch) { const v = info.get(a); if (v) for (const f of fns) f(v); }
  }, 40);
}
const shortAny = a => a.startsWith("silt_") ? a.slice(0, 9) + "…" + a.slice(-4) : a.slice(0, 5) + "…" + a.slice(-5);
/** An address for people: link (unless link: false), copy, full value on hover; upgrades to silt_ / v1 account. */
export function addressView(address, {full = false, link = true} = {}) {
  if (!address) return "—";
  const text = h(link ? "a.inline.mono" : "span.mono", link ? {href: "#account/" + address, title: address} : {title: address}, full ? address : shortAny(address));
  const box = h("span.id", text, copyIcon(address));
  lookupAddress(address, v => {
    if (v.silt) {
      text.textContent = full ? v.silt : shortAny(v.silt);
      text.title = v.silt + "\nAlso works: " + address;
      box.querySelector(".copy-icon")?.replaceWith(copyIcon(v.silt));
    }
    if (v.v1) box.append(h("span.chip.v1", {title: "Made before Silt v2 (Silt Wallet 3 or the v1 command-line tool). It keeps its address that starts with 5."}, "v1 account"));
  });
  return box;
}
export const accountLink = (address, text) => addressView(address, {full: text === address});
/** Relative time with the exact UTC time on hover. */
export const when = ms => h("span.sub", {title: utc(ms)}, ago(ms));
export function copyIcon(text) {
  const b = h("button.copy-icon", {type: "button", title: "Copy " + text, "aria-label": "Copy", on: {click: async e => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(text); b.textContent = "✓"; } catch { b.textContent = "!"; }
    setTimeout(() => { b.textContent = "⧉"; }, 1200);
  }}}, "⧉");
  return b;
}
/** A copy-to-clipboard button for an id (address, hash). */
export function copyButton(text, label = "Copy") {
  const b = h("button.small.copy", {type: "button", title: "Copy to clipboard", on: {click: async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { b.textContent = "Select and copy"; }
    setTimeout(() => { b.textContent = label; }, 1500);
  }}}, label);
  return b;
}
/** Chain values for people: SS58 addresses stay, long hex is shortened, nested values compact. */
export function valueText(v, max = 160, pretty = false) {
  const s = JSON.stringify(v, (k, x) => typeof x === "bigint" ? String(x) : typeof x === "string" && /^0x[0-9a-f]{40,}$/i.test(x) ? x.slice(0, 10) + "…" + x.slice(-6) + ` (${(x.length - 2) / 2} bytes)` : x, pretty ? 2 : 0);
  return s && s.length > max ? s.slice(0, max) + "…" : s ?? "";
}

// 7-day closes per market, fetched lazily for rows on screen, four at a time, kept 5 minutes.
const sparks = new Map();
let sparkQueue = [], sparkBusy = 0;
export function sparkFor(ctx, netuid, onReady) {
  const hit = sparks.get(netuid);
  if (hit && Date.now() - hit.at < 300_000) return hit.points;
  if (!hit?.loading) { sparks.set(netuid, {...hit, loading: true, at: hit?.at ?? 0}); sparkQueue.push([netuid, onReady]); pump(ctx); }
  return hit?.points;
}
function pump(ctx) {
  while (sparkBusy < 4 && sparkQueue.length) {
    const [netuid, onReady] = sparkQueue.shift(); sparkBusy++;
    ctx.source.candles(netuid, 3600).catch(() => null).then(cs => {
      sparks.set(netuid, {at: Date.now(), points: cs ? cs.slice(-24 * 7).map(c => [c.time, c.close]) : null});
      sparkBusy--; onReady(); pump(ctx);
    });
  }
}
/** Change over the last `hours` from the cached hourly closes (null until they've loaded). */
export function sparkChange(netuid, hours) {
  const pts = sparks.get(netuid)?.points;
  if (!pts || pts.length < 2) return null;
  const last = pts.at(-1)[1], then = pts[Math.max(0, pts.length - 1 - hours)][1];
  return then ? last / then - 1 : null;
}
export const sparkCell = points => {
  if (!points || points.length < 2) return h("span.sub.small", points === null ? "" : "—");
  const up = points.at(-1)[1] >= points[0][1];
  return sparkline(points, {width: 110, height: 30, cls: "mini " + (up ? "up" : "down")});
};

/**
 * An address field for sends and payees (ADDRESS-WORDING.md "Sending"). silt_… passes; a 5… the chain
 * knows shows "✓ Silt account"; an unknown 5… must pass the stop screen (confirmUnknown) before the
 * review; tao_ and other networks' formats are blocked; a silt_ typo gets its own message.
 * → {el, input, value(): {ok, account?, known?, message?}, confirm(): Promise<boolean>}
 */
export function addressField({label, placeholder = "Silt address (silt_… or 5…)", stopScreen = true, onChange = () => {}, value = "", mock = false} = {}) {
  const input = h("input", {autocomplete: "off", spellcheck: "false", placeholder, "aria-label": label, style: {width: "100%"}, value});
  const note = h("p.small.addr-note", {role: "status"});
  let state = {ok: false}, seq = 0;
  async function check() {
    const mine = ++seq, text = input.value.trim();
    if (!text) { state = {ok: false, empty: true}; clear(note); onChange(state); return; }
    // The mock chain's made-up accounts aren't real addresses: accept them as they are.
    const r = mock && /^5\w+$/.test(text) && !readAddress(text).ok ? {ok: true, account: text} : readAddress(text);
    if (!r.ok) { state = {ok: false, message: r.message}; clear(note, h("span.bad", r.message)); onChange(state); return; }
    if (r.silt) { state = {ok: true, account: r.account, known: true}; clear(note, h("span.sub", "Pays " + r.account.slice(0, 5) + "…" + r.account.slice(-5))); onChange(state); return; }
    state = {ok: true, account: r.account, known: null}; clear(note, h("span.sub", "Checking…")); onChange(state);
    let known = false;
    try { known = !!(await addressSource?.([r.account]))?.get(r.account)?.known; } catch { known = false; } // a failed lookup is unknown
    if (mine !== seq) return;
    state = {ok: true, account: r.account, known};
    clear(note, known ? h("span.ok-mark", ADDRESS_TEXT.known) : stopScreen ? h("span.sub", "Not seen on Silt yet: you'll be asked to check it.") : h("span.sub", "Not seen on Silt yet."));
    onChange(state);
  }
  input.addEventListener("input", check);
  if (value) queueMicrotask(check);
  return {el: h("div.addr-field", input, note), input, value: () => state, check,
    confirm: async () => state.ok && (state.known || !stopScreen || await confirmUnknown())};
}

/** The stop screen for a 5… address the chain has never seen. Go back is the default. */
export function confirmUnknown() {
  return new Promise(done => {
    const tick = h("input", {type: "checkbox", id: "addr-tick"});
    const go = h("button.primary", {type: "button", disabled: true}, "Continue");
    const back = h("button", {type: "button", autofocus: true}, "Go back");
    const dlg = h("dialog.dialog.addr-stop", {"aria-labelledby": "addr-stop-title"},
      h("h2#addr-stop-title", ADDRESS_TEXT.unknownTitle),
      h("p", ADDRESS_TEXT.unknownBody),
      h("label.tick", tick, " ", ADDRESS_TEXT.unknownTick),
      h("div.row.end", back, go));
    const finish = v => { dlg.close(); dlg.remove(); done(v); };
    tick.addEventListener("change", () => { go.disabled = !tick.checked; });
    back.addEventListener("click", () => finish(false));
    go.addEventListener("click", () => tick.checked && finish(true));
    dlg.addEventListener("cancel", e => { e.preventDefault(); finish(false); });
    document.body.append(dlg); dlg.showModal(); back.focus();
  });
}
