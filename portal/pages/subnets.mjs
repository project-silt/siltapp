// E7 · Subnets: list, subnet page ("#subnets/<netuid>") and registration ("#subnets/register").
import {costBox} from "./cost.mjs";
import {readAddress} from "../lib/address.mjs";
import {drawNeurons, drawEmission, drawSettings, drawHolders} from "./subnet-tabs.mjs";
import {hashQuery, setHashQuery, accountLink, addressField, sparkChange, change, h, clear, tip, sparkFor, sparkCell, table, tabs, subnetTag, subnetName, price, percent, changeClass, compact, short, amount, stat, sparkline, sendTx, notice, blockLink} from "../ui.mjs";
import {priceValue, siltFor} from "../lib/units.mjs";
import {groupLevels} from "../lib/book.mjs";

export const title = ([n] = []) => n === "register" ? "Register a subnet" : n ? "Subnet " + n : "Subnets";

export async function render(ctx, view, [n]) {
  if (n === "register") return register(ctx, view);
  if (n) return detail(ctx, view, Number(n));
  return list(ctx, view);
}

async function list(ctx, view) {
  let query = "", sortKey = "netuid", sortDir = 1, rows = [], redrawSoon = null;
  const sparkReady = () => { redrawSoon ??= setTimeout(() => { redrawSoon = null; draw(); }, 150); };
  const body = h("div.scroll"), costSlot = h("div"); let costs = new Map(), stopCost = () => {};
  view.append(
    h("div.page-head", h("div", h("h1", "Subnets"), h("p.sub", "Every subnet is permanent. Registration burns SILT.")),
      h("div.row.wrap", h("input", {type: "search", placeholder: "Search subnets", "aria-label": "Search subnets", on: {input: e => { query = e.target.value.trim().toLowerCase(); draw(); }}}),
        h("a.button.primary", {href: "#subnets/register"}, "Register a subnet"))),
    costSlot, h("section.panel", body));
  ctx.source.registration().then(r => { const c = costBox(r.schedule, {compact: true}); stopCost = c.stop; clear(costSlot, c.el); }).catch(() => {});
  ctx.source.neuronCosts?.().then(m => { costs = m; draw(); }).catch(() => {});
  function draw() {
    const q = query.replace(/^sn\s*/, "");
    clear(body, table({id: "sn", sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); }, empty: rows.length ? "No subnet matches." : "Loading subnets…",
      rowAttrs: s => ({class: "clickable", on: {click: e => { if (!e.target.closest("a,button")) ctx.go("#subnets/" + s.netuid); }}}),
      rows: rows.filter(s => !query || String(s.netuid) === q || [s.ticker, s.name].some(x => x && x.toLowerCase().includes(query))),
      columns: [
        {key: "netuid", phone: "title", label: "Subnet", sort: s => s.netuid, cell: s => [h("a.plain", {href: "#subnets/" + s.netuid}, subnetTag(s)),
          !s.registeredAt && !s.ticker ? h("div.small.sub", {title: "Created with the chain rather than registered. It has no ticker and no market yet."}, "made with the chain · no market yet") : null]},
        {key: "owner", phone: "hide", narrow: true, label: "Owner", cell: s => s.owner ? accountLink(s.owner) : "—"},
        {key: "price", label: "Price (SILT)", num: true, sort: s => s.last ? priceValue(s.last) : null, cell: s => price(s.last)},
        {key: "h1", label: "1 h", num: true, phone: "hide", narrow: 2, sort: s => sparkChange(s.netuid, 1), cell: s => change(sparkChange(s.netuid, 1))},
        {key: "change", label: "24 h", num: true, sort: s => ctx.marketOf(s.netuid)?.change24h ?? null, cell: s => change(ctx.marketOf(s.netuid)?.change24h)},
        {key: "w1", label: "7 d", num: true, sort: s => sparkChange(s.netuid, 24 * 7), cell: s => change(sparkChange(s.netuid, 24 * 7))},
        {key: "spark", label: h("span.sr-only", "7-day price"), cell: s => sparkCell(sparkFor(ctx, s.netuid, sparkReady))},
        {key: "volume", label: "24 h volume (SILT)", num: true, sort: s => { const v = ctx.marketOf(s.netuid)?.volume24h; return v === null || v === undefined ? null : Number(v); }, cell: s => { const v = ctx.marketOf(s.netuid)?.volume24h; return v === null || v === undefined ? "—" : compact(v); }},
        {key: "cap", label: "Market cap (SILT)", num: true, sort: s => s.last ? Number(siltFor(s.supply, s.last)) : null, cell: s => s.last ? compact(siltFor(s.supply, s.last)) : "—"},
        {key: "reg", label: tip("Reg. cost (SILT)", "What it costs to register a miner or a validator on this subnet. Both pay the same burn, which doubles a little with each registration and halves over time."), num: true, narrow: true,
          sort: s => costs.get(s.netuid) ? Number(costs.get(s.netuid).burn) : null, cell: s => { const c = costs.get(s.netuid); return !c ? "…" : c.open ? amount(c.burn, {dp: 4}) : h("span.sub", {title: "Registration on this subnet is closed."}, "closed"); }},
        {key: "emission", label: tip("Emission / day (subnet token)", "New subnet tokens this subnet mints a day, shared by its miners, validators and owner. These are subnet tokens, not SILT."), num: true, sort: s => s.emissionPerDay === null ? null : Number(s.emissionPerDay), cell: s => s.emissionPerDay === null ? "—" : compact(s.emissionPerDay)},
      ]}));
  }
  draw();
  const onMarkets = () => draw();
  window.addEventListener("portal:markets", onMarkets);
  rows = await ctx.source.subnets();
  draw();
  return () => { window.removeEventListener("portal:markets", onMarkets); stopCost(); };
}

async function detail(ctx, view, netuid) {
  const subnets = await ctx.source.subnets();
  const s = subnets.find(x => x.netuid === netuid);
  if (!s) { view.append(h("div.panel", h("h1", "SN" + netuid), h("p.sub", "There is no subnet with this number yet."), h("p", h("a.inline", {href: "#subnets"}, "All subnets")))); return; }
  const tabsBox = h("div"), neuronsBox = h("section.panel", {style: {marginTop: "1rem"}}), emissionBox = h("div", {style: {marginTop: "1rem"}}), settingsBox = h("div", {style: {marginTop: "1rem"}}), holdersBox = h("section.panel", {style: {marginTop: "1rem"}});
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
    h("div", {style: {marginTop: "1rem"}, class: "sn-tabs"}, tabsBox),
    h("div", {id: "sn-market"},
    h("div.grid.cols-2", {style: {marginTop: "1rem"}},
      h("section.panel", h("div.panel-head", h("h2", "Subnet token price"), rangeBox), chart),
      h("section.panel", h("h2", "Details"), h("dl.quote",
        h("div", h("dt", "Netuid"), h("dd", String(netuid))),
        h("div", h("dt", "Ticker"), h("dd", s.ticker ?? "none set")),
        h("div", h("dt", "Owner"), h("dd", s.owner ? accountLink(s.owner) : "—")),
        h("div", h("dt", "Registered"), h("dd", s.registeredAt ? h("a.inline", {href: "#block/" + s.registeredAt}, "block " + s.registeredAt.toLocaleString("en-US")) : "—")),
        h("div", h("dt", "Subnet tokens in circulation"), h("dd", amount(s.supply, {dp: 0}))),
        h("div", h("dt", "Subnet token emission"), h("dd", s.emissionPerDay === null ? "—" : compact(s.emissionPerDay) + " a day")),
        h("div", h("dt", "Ticker history"), h("dd", s.tickerHistory?.length ? s.tickerHistory.map(t => `${t.ticker} from block ${t.from.toLocaleString("en-US")}`).join("; ") : "—"))))),
    h("div.grid.cols-2", {style: {marginTop: "1rem"}},
      h("section.panel", h("div.panel-head", h("h2", "Order book"), h("a.inline.small", {href: "#trade/" + netuid + "/advanced"}, "Trade →")), bookBox),
      h("section.panel", h("h2", "Recent trades"), tradesBox))),
    neuronsBox, emissionBox, settingsBox, holdersBox,
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Subnets are permanent: none can be dissolved or pruned."));

  function drawStats() {
    const m = ctx.marketOf(netuid);
    clear(statsBox,
      stat("Last price", m?.last ? price(m.last) + " SILT" : "never traded"),
      stat("24 h", change(m?.change24h)),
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
  // Sections: the market (above) and the taostats-style tabs, each read from the chain when first opened.
  const SECTIONS = [["market", "Market"], ["neurons", "Miners & validators"], ["emission", "Emission"], ["settings", "Settings"], ["holders", "Holders"]];
  let tab = SECTIONS.some(([k]) => k === hashQuery().get("sn.t")) ? hashQuery().get("sn.t") : "market", info, holders, history, refresh = null;
  const nstate = {filter: hashQuery().get("sn.f") ?? "all", redraw: () => { setHashQuery({"sn.f": nstate.filter === "all" ? null : nstate.filter}); drawTab(); }};
  const note = text => h("p.empty", text);
  async function ensure() {
    if (["neurons", "emission", "settings"].includes(tab) && info === undefined) { info = null; try { info = (await ctx.source.subnetDetail(netuid)) ?? false; } catch { info = false; } drawTab(); }
    if (tab === "holders" && holders === undefined) { holders = null; try { holders = await ctx.source.alphaHolders(); } catch { holders = false; } drawTab(); }
    if (tab === "emission" && history === undefined) {
      history = null;
      if (!ctx.source.emissionHistory) history = false;
      else ctx.source.emissionHistory(netuid).then(rows => { history = rows ?? false; drawTab(); }).catch(() => { history = false; drawTab(); });
    }
  }
  function drawTab() {
    clear(tabsBox, tabs(SECTIONS, tab, v => { tab = v; setHashQuery({"sn.t": v === "market" ? null : v}); drawTab(); }, "Subnet sections"));
    document.getElementById("sn-market").hidden = tab !== "market";
    for (const [k, box] of [["neurons", neuronsBox], ["emission", emissionBox], ["settings", settingsBox], ["holders", holdersBox]]) box.hidden = tab !== k;
    const loading = info === undefined || info === null, bad = info === false;
    if (tab === "neurons") loading ? clear(neuronsBox, note("Reading the subnet's neurons from the chain…")) : bad ? clear(neuronsBox, note("Couldn't read this subnet's neurons from the chain.")) : drawNeurons(ctx, s, info, neuronsBox, nstate);
    if (tab === "emission") loading || bad ? clear(emissionBox, h("section.panel", note(bad ? "Couldn't read the emission details." : "Reading the emission details…"))) : drawEmission(ctx, s, info, emissionBox, history === false ? null : history ?? undefined);
    if (tab === "settings") loading || bad ? clear(settingsBox, h("section.panel", note(bad ? "Couldn't read the settings." : "Reading the settings…"))) : drawSettings(ctx, s, info, settingsBox);
    if (tab === "holders") drawHolders(ctx, s, holders === undefined || holders === null ? undefined : holders === false ? null : holders, holdersBox);
    ensure();
  }
  refresh = setInterval(async () => { if (tab === "market" || tab === "holders" || !info) return; try { info = (await ctx.source.subnetDetail(netuid)) || info; drawTab(); } catch { /* keep what is shown */ } }, 30000);
  drawStats(); drawChart(); drawTrades(undefined); drawTab();
  window.addEventListener("portal:markets", drawStats);
  const unsubBook = ctx.source.onBook(netuid, drawBook);
  const unsubTrades = ctx.source.onTrades(netuid, drawTrades);
  ctx.source.candles(netuid, 3600).then(cs => { candles = cs; drawChart(); }).catch(() => {});
  return () => { window.removeEventListener("portal:markets", drawStats); unsubBook(); unsubTrades(); clearInterval(refresh); };
}

const canonical = a => { const r = a ? readAddress(a) : null; return r?.ok ? r.account : a; }; // the wallet's address in the same form as the typed one
const SEPARATE_HOTKEY = "Use a separate hotkey. Your main account should never be the hotkey, because hotkeys run on servers.";

async function register(ctx, view) {
  let reg = null, hotkey = "", busy = false;
  const panel = h("section.panel", {style: {maxWidth: "34rem"}});
  view.append(h("p", h("a.inline.small", {href: "#subnets"}, "← All subnets")), h("div.page-head", {style: {marginTop: ".6rem"}}, h("div", h("h1", "Register a subnet"),
    h("p.sub", "Registration burns SILT. Nothing is locked and nothing is refunded. The subnet is permanent."))), panel);
  const owner = addressField({label: "Subnet’s hotkey (Silt address)", stopScreen: false, mock: ctx.source.kind === "mock", onChange: st => { hotkey = st.ok ? st.account : ""; ownerState = st; drawAction(); }});
  const hotkeyInput = owner.input;
  let ownerState = {ok: false};
  const action = h("div"), facts = h("dl.quote");
  const same = h("p.result.err", {role: "alert", hidden: true}, SEPARATE_HOTKEY); // shown while the hotkey typed is the connected account
  const cost = h("div"); let stopCost = () => {};
  panel.append(cost, facts, h("label.field", h("span", "Subnet’s hotkey (Silt address)"), h("span.small.sub", {style: {display: "block"}}, "Your account (the coldkey) owns the subnet and pays the burn. The hotkey is a separate key that runs on your servers. To make one, run siltcli wallet new-hotkey -w <wallet> -H <name>, or add a new account in Silt Wallet and use it only as a hotkey."), owner.el, same), h("p.small.sub", {style: {marginTop: ".5rem"}},
    "The chain gives each subnet a symbol from its fixed list, and the owner can switch to another unused one with siltcli. Choosing your own ticker (1–8 capital letters or digits, starting with a letter; SILT reserved) is being built. Explorers always show the netuid next to it."), action, notice());
  function drawFacts() {
    clear(facts,
      h("div", h("dt", "Next subnet"), h("dd", reg ? "SN" + reg.nextNetuid : "…")),
      h("div", h("dt", "Your free SILT"), h("dd", ctx.account ? amount(ctx.account.free) : "—")));
  }
  function drawAction() {
    const w = ctx.wallet.state;
    // The connected account (the coldkey) must never be the hotkey: hotkeys run on servers.
    const isMain = !!w.address && ownerState.ok && ownerState.account === canonical(w.address);
    same.hidden = !isMain;
    let label = "Burn and register", disabled = true, act = null;
    if (w.status !== "connected") { label = "Connect Silt Wallet"; disabled = false; act = ctx.openConnect; }
    else if (!reg) label = "Reading the burn…";
    else if (!ownerState.ok) label = ownerState.message ? "Check the hotkey address" : "Enter the hotkey address";
    else if (isMain) label = "Use a separate hotkey";
    else if (ownerState.known === null) label = "Checking the address…";
    else if (ctx.account && ctx.account.free < reg.burn + 5_000_000n) label = "Not enough SILT for the burn and fee";
    else if (busy) label = "Waiting for Silt Wallet…";
    else { label = `Burn ${amount(reg.burn)} SILT and register`; disabled = false; act = submit; }
    clear(action, h("button.wide.primary", {type: "button", disabled, style: {marginTop: ".8rem"}, on: {click: () => act?.()}}, label));
  }
  async function submit() {
    // A hotkey is new by nature: any valid address is accepted, no warning (Lee, Dec 17), but never the connected account.
    if (!hotkey || hotkey === canonical(ctx.wallet.state.address)) return;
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
  if (reg.schedule) { const c = costBox(reg.schedule); stopCost = c.stop; clear(cost, c.el); } else clear(cost, h("dl.quote", h("div", h("dt", "Burn now"), h("dd", h("b", amount(reg.burn) + " SILT")))));
  drawFacts(); drawAction();
  const on = () => { drawFacts(); drawAction(); };
  for (const e of ["portal:account", "portal:wallet"]) window.addEventListener(e, on);
  return () => { stopCost(); for (const e of ["portal:account", "portal:wallet"]) window.removeEventListener(e, on); };
}
