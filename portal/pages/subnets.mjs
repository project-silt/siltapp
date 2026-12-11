// E7 · Subnets: list, subnet page ("#subnets/<netuid>") and registration ("#subnets/register").
import {h, clear, tip, sparkFor, sparkCell, table, tabs, subnetTag, subnetName, price, percent, changeClass, compact, short, amount, stat, sparkline, sendTx, notice, blockLink} from "../ui.mjs";
import {priceValue, siltFor} from "../lib/units.mjs";
import {groupLevels} from "../lib/book.mjs";
import {accountId} from "../../vendor/address.mjs";

export const title = ([n] = []) => n === "register" ? "Register a subnet" : n ? "Subnet " + n : "Subnets";

export async function render(ctx, view, [n]) {
  if (n === "register") return register(ctx, view);
  if (n) return detail(ctx, view, Number(n));
  return list(ctx, view);
}

async function list(ctx, view) {
  let query = "", sortKey = "netuid", sortDir = 1, rows = [], redrawSoon = null;
  const sparkReady = () => { redrawSoon ??= setTimeout(() => { redrawSoon = null; draw(); }, 150); };
  const body = h("div.scroll");
  view.append(
    h("div.page-head", h("div", h("h1", "Subnets"), h("p.sub", "Every subnet is permanent. Registration burns SILT: it starts at 1 SILT, doubles with each registration and decays back toward 1.")),
      h("div.row.wrap", h("input", {type: "search", placeholder: "Search ticker, name or SN…", "aria-label": "Search subnets", on: {input: e => { query = e.target.value.trim().toLowerCase(); draw(); }}}),
        h("a.button.primary", {href: "#subnets/register"}, "Register a subnet"))),
    h("section.panel", body));
  function draw() {
    const q = query.replace(/^sn\s*/, "");
    clear(body, table({sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); }, empty: rows.length ? "No subnet matches." : "Loading subnets…",
      rowAttrs: s => ({class: "clickable", on: {click: e => { if (!e.target.closest("a,button")) ctx.go("#subnets/" + s.netuid); }}}),
      rows: rows.filter(s => !query || String(s.netuid) === q || [s.ticker, s.name].some(x => x && x.toLowerCase().includes(query))),
      columns: [
        {key: "netuid", phone: "title", label: "Subnet", sort: s => s.netuid, cell: s => [h("a.plain", {href: "#subnets/" + s.netuid}, subnetTag(s)),
          !s.registeredAt && !s.ticker ? h("div.small.sub", {title: "Created with the chain rather than registered. It has no ticker and no market yet."}, "made with the chain · no market yet") : null]},
        {key: "owner", phone: "hide", label: "Owner", cell: s => s.owner ? h("a.inline.mono.small", {href: "#account/" + s.owner}, short(s.owner)) : "—"},
        {key: "price", label: "Price (SILT)", num: true, sort: s => s.last ? priceValue(s.last) : null, cell: s => price(s.last)},
        {key: "change", label: "24 h", num: true, sort: s => ctx.marketOf(s.netuid)?.change24h ?? null, cell: s => { const c = ctx.marketOf(s.netuid)?.change24h; return h("span", {class: changeClass(c)}, c === null || c === undefined ? "—" : percent(c)); }},
        {key: "spark", label: "7 d", cell: s => sparkCell(sparkFor(ctx, s.netuid, sparkReady))},
        {key: "volume", label: "24 h volume (SILT)", num: true, sort: s => { const v = ctx.marketOf(s.netuid)?.volume24h; return v === null || v === undefined ? null : Number(v); }, cell: s => { const v = ctx.marketOf(s.netuid)?.volume24h; return v === null || v === undefined ? "—" : compact(v); }},
        {key: "cap", label: "Market cap (SILT)", num: true, sort: s => s.last ? Number(siltFor(s.supply, s.last)) : null, cell: s => s.last ? compact(siltFor(s.supply, s.last)) : "—"},
        {key: "emission", label: tip("Emission / day (alpha)", "New alpha this subnet mints a day, shared by its miners, validators and owner. This is alpha, not SILT."), num: true, sort: s => s.emissionPerDay === null ? null : Number(s.emissionPerDay), cell: s => s.emissionPerDay === null ? "—" : compact(s.emissionPerDay)},
        {key: "supply", phone: "hide", label: "Alpha in circulation", num: true, sort: s => Number(s.supply), cell: s => compact(s.supply)},
        {key: "registered", phone: "hide", label: "Registered", num: true, sort: s => s.registeredAt, cell: s => s.registeredAt ? "block " + s.registeredAt.toLocaleString("en-US") : "—"},
      ]}));
  }
  draw();
  const onMarkets = () => draw();
  window.addEventListener("portal:markets", onMarkets);
  rows = await ctx.source.subnets();
  draw();
  return () => window.removeEventListener("portal:markets", onMarkets);
}

async function detail(ctx, view, netuid) {
  const subnets = await ctx.source.subnets();
  const s = subnets.find(x => x.netuid === netuid);
  if (!s) { view.append(h("div.panel", h("h1", "SN" + netuid), h("p.sub", "There is no subnet with this number yet."), h("p", h("a.inline", {href: "#subnets"}, "All subnets")))); return; }
  const chart = h("div"), statsBox = h("div.stats", {style: {marginTop: "1rem"}}), bookBox = h("div"), tradesBox = h("div.scroll");
  let range = 24 * 7;
  const rangeBox = h("span");
  view.append(
    h("p", h("a.inline.small", {href: "#subnets"}, "← All subnets")),
    h("section.panel", {style: {marginTop: ".6rem"}},
      h("div.row.wrap", {style: {gap: ".9rem"}}, h("span.glyph", {style: {minWidth: "3rem", height: "3rem", fontSize: "1.4rem"}}, s.glyph || "·"),
        h("div", h("h1", subnetName(s), " ", h("span.sub", {style: {fontWeight: "400"}}, s.ticker ? "SN" + netuid : "")), h("p.sub", [s.name, s.about].filter(Boolean).join(" · ") || "No description set by the owner.")),
        h("span.grow"), h("div.row", h("a.button", {href: "#trade/" + netuid + "/advanced"}, "Order book"), h("a.button.primary", {href: "#trade/" + netuid}, "Swap " + subnetName(s)))),
      statsBox),
    h("div.grid.cols-2", {style: {marginTop: "1rem"}},
      h("section.panel", h("div.panel-head", h("h2", "Alpha price"), rangeBox), chart),
      h("section.panel", h("h2", "Details"), h("dl.quote",
        h("div", h("dt", "Netuid"), h("dd", String(netuid))),
        h("div", h("dt", "Ticker"), h("dd", s.ticker ?? "none set")),
        h("div", h("dt", "Owner"), h("dd", s.owner ? h("a.inline.mono.small", {href: "#account/" + s.owner}, short(s.owner)) : "—")),
        h("div", h("dt", "Registered"), h("dd", s.registeredAt ? h("a.inline", {href: "#block/" + s.registeredAt}, "block " + s.registeredAt.toLocaleString("en-US")) : "—")),
        h("div", h("dt", "Alpha in circulation"), h("dd", amount(s.supply, {dp: 0}))),
        h("div", h("dt", "Alpha emission"), h("dd", s.emissionPerDay === null ? "—" : compact(s.emissionPerDay) + " a day")),
        h("div", h("dt", "Emission split"), h("dd", `miners ${s.split.miners}% · validators ${s.split.validators}% · owner ${s.split.owner}%`)),
        h("div", h("dt", "Ticker history"), h("dd", s.tickerHistory?.length ? s.tickerHistory.map(t => `${t.ticker} from block ${t.from.toLocaleString("en-US")}`).join("; ") : "—"))))),
    h("div.grid.cols-2", {style: {marginTop: "1rem"}},
      h("section.panel", h("div.panel-head", h("h2", "Order book"), h("a.inline.small", {href: "#trade/" + netuid + "/advanced"}, "Trade →")), bookBox),
      h("section.panel", h("h2", "Recent trades"), tradesBox)),
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Subnets are permanent: none can be dissolved or pruned. The alpha price is for display only; no protocol rule reads it."));

  function drawStats() {
    const m = ctx.marketOf(netuid);
    clear(statsBox,
      stat("Last price", m?.last ? price(m.last) + " SILT" : "never traded"),
      stat("24 h", m?.change24h === null || m?.change24h === undefined ? "—" : percent(m.change24h), changeClass(m?.change24h)),
      stat("24 h volume", m?.volume24h === null || m?.volume24h === undefined ? "—" : compact(m.volume24h) + " SILT"),
      stat("Market cap", m?.last ? compact(siltFor(s.supply, m.last)) + " SILT" : "—"));
  }
  let candles = null;
  function drawChart() {
    clear(rangeBox, tabs([[24, "1 d"], [24 * 7, "7 d"], [24 * 30, "30 d"]], range, v => { range = v; drawChart(); }, "Chart range"));
    const cs = (candles ?? []).slice(-range);
    clear(chart, cs.length > 1 ? sparkline(cs.map(c => [c.time, c.close])) : h("p.empty", candles === null ? "Price history appears when the indexer is running." : ctx.marketOf(netuid)?.last ? "Not enough trades yet." : "Never traded."));
  }
  function drawBook(b) {
    const lv = (side, rows) => rows.map(g => h("tr", h("td", {class: side}, price(g.exact)), h("td.num", amount(g.alpha)), h("td.num", amount(g.silt))));
    const unit = subnetName(s);
    clear(bookBox, !b || (!b.bids.length && !b.asks.length) ? h("p.empty", "The book is empty.") :
      h("table.book-mini", h("thead", h("tr", h("th", "Price (SILT)"), h("th.num", unit), h("th.num", "SILT"))),
        h("tbody", lv("ask", groupLevels(b.asks.slice(0, 6), "ask").reverse()), h("tr.spread", h("td", {colSpan: 3}, b.bids[0] && b.asks[0] ? "spread " + percent(priceValue(b.asks[0].price) / priceValue(b.bids[0].price) - 1).replace("+", "") : "one-sided book")), lv("bid", groupLevels(b.bids.slice(0, 6), "bid")))));
  }
  function drawTrades(ts) {
    clear(tradesBox, ts === null ? h("p.empty", "Recent trades appear when the indexer is running.") : table({rows: (ts ?? []).slice(0, 12), empty: "No trades yet.", columns: [
      {key: "price", label: "Price (SILT)", cell: t => h("span", {class: t.side === "Buy" ? "bid" : "ask"}, price(t.price))},
      {key: "alpha", label: subnetName(s), num: true, cell: t => amount(t.alpha)},
      {key: "silt", label: "SILT", num: true, cell: t => amount(t.silt)},
      {key: "block", label: "Block", num: true, cell: t => blockLink(t.block)},
    ]}));
  }
  drawStats(); drawChart(); drawTrades(undefined);
  window.addEventListener("portal:markets", drawStats);
  const unsubBook = ctx.source.onBook(netuid, drawBook);
  const unsubTrades = ctx.source.onTrades(netuid, drawTrades);
  ctx.source.candles(netuid, 3600).then(cs => { candles = cs; drawChart(); }).catch(() => {});
  return () => { window.removeEventListener("portal:markets", drawStats); unsubBook(); unsubTrades(); };
}

async function register(ctx, view) {
  let reg = null, hotkey = "", busy = false;
  const panel = h("section.panel", {style: {maxWidth: "34rem"}});
  view.append(h("p", h("a.inline.small", {href: "#subnets"}, "← All subnets")), h("div.page-head", {style: {marginTop: ".6rem"}}, h("div", h("h1", "Register a subnet"),
    h("p.sub", "Registration burns SILT. Nothing is locked and nothing is refunded. The subnet is permanent."))), panel);
  const hotkeyInput = h("input", {autocomplete: "off", spellcheck: "false", placeholder: "Silt address (5…)", "aria-label": "Owner hotkey", style: {width: "100%"}, on: {input: e => { hotkey = e.target.value.trim(); drawAction(); }}});
  const action = h("div"), facts = h("dl.quote");
  panel.append(facts, h("label.field", h("span", "Owner hotkey (the subnet’s owner key; defaults to the connected account)"), hotkeyInput), h("p.small.sub", {style: {marginTop: ".5rem"}},
    "You can set a ticker (2–8 letters or digits, unique, SILT reserved) after registering, with siltcli. Explorers always show the netuid next to it."), action, notice());
  function drawFacts() {
    clear(facts,
      h("div", h("dt", "Burn now"), h("dd", reg ? h("b", amount(reg.burn) + " SILT") : "…")),
      h("div", h("dt", "If nobody registers"), h("dd", reg?.decaysToOneIn ?? "it decays back toward 1 SILT")),
      h("div", h("dt", "Next subnet"), h("dd", reg ? "SN" + reg.nextNetuid : "…")),
      h("div", h("dt", "Your free SILT"), h("dd", ctx.account ? amount(ctx.account.free) : "—")));
  }
  function validHotkey(k) { try { accountId(k); return true; } catch { return false; } }
  function drawAction() {
    const w = ctx.wallet.state;
    if (!hotkey && w.address && document.activeElement !== hotkeyInput) { hotkey = w.address; hotkeyInput.value = hotkey; }
    let label = "Burn and register", disabled = true, act = null;
    if (w.status !== "connected") { label = "Connect Silt Wallet"; disabled = false; act = ctx.openConnect; }
    else if (!reg) label = "Reading the burn…";
    else if (!hotkey || (!validHotkey(hotkey) && ctx.source.kind !== "mock")) label = "Enter a valid hotkey address";
    else if (ctx.account && ctx.account.free < reg.burn + 5_000_000n) label = "Not enough SILT for the burn and fee";
    else if (busy) label = "Waiting for Silt Wallet…";
    else { label = `Burn ${amount(reg.burn)} SILT and register`; disabled = false; act = submit; }
    clear(action, h("button.wide.primary", {type: "button", disabled, style: {marginTop: ".8rem"}, on: {click: () => act?.()}}, label));
  }
  async function submit() {
    busy = true; drawAction();
    const res = await sendTx(ctx, {pallet: "SubtensorModule", method: "register_network", args: {hotkey}}, {what: `Register a subnet · burn ${amount(reg.burn)} SILT`});
    busy = false;
    const added = res.events?.find(e => e.name === "NetworkAdded");
    reg = await ctx.source.registration(); drawFacts(); drawAction();
    const newNetuid = added?.data?.netuid ?? added?.data?.[0];
    if (newNetuid !== undefined) ctx.go("#subnets/" + newNetuid);
  }
  drawFacts(); drawAction();
  reg = await ctx.source.registration();
  drawFacts(); drawAction();
  const on = () => { drawFacts(); drawAction(); };
  for (const e of ["portal:account", "portal:wallet"]) window.addEventListener(e, on);
  return () => { for (const e of ["portal:account", "portal:wallet"]) window.removeEventListener(e, on); };
}
