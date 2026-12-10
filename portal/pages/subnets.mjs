// E7 · Subnets: list, subnet page ("#subnets/<netuid>") and registration ("#subnets/register").
import {h, clear, table, subnetTag, subnetName, price, compact, short, amount, stat, sparkline, sendTx, notice} from "../ui.mjs";
import {priceValue, siltFor} from "../lib/units.mjs";
import {accountId} from "../../vendor/address.mjs";

export const title = ([n] = []) => n === "register" ? "Register a subnet" : n ? "Subnet " + n : "Subnets";

export async function render(ctx, view, [n]) {
  if (n === "register") return register(ctx, view);
  if (n) return detail(ctx, view, Number(n));
  return list(ctx, view);
}

async function list(ctx, view) {
  let query = "", sortKey = "netuid", sortDir = 1, rows = [];
  const body = h("div.scroll");
  view.append(
    h("div.page-head", h("div", h("h1", "Subnets"), h("p.sub", "Every subnet is permanent. Registration burns SILT: it starts at 1 SILT, doubles with each registration and decays back toward 1.")),
      h("div.row.wrap", h("input", {type: "search", placeholder: "Search ticker, name or SN…", "aria-label": "Search subnets", on: {input: e => { query = e.target.value.trim().toLowerCase(); draw(); }}}),
        h("a.button.primary", {href: "#subnets/register"}, "Register a subnet"))),
    h("section.panel", body));
  function draw() {
    const q = query.replace(/^sn\s*/, "");
    clear(body, table({sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); }, empty: rows.length ? "No subnet matches." : "Loading subnets…",
      rowAttrs: s => ({class: "link", on: {click: () => ctx.go("#subnets/" + s.netuid)}}),
      rows: rows.filter(s => !query || String(s.netuid) === q || [s.ticker, s.name].some(x => x && x.toLowerCase().includes(query))),
      columns: [
        {key: "netuid", label: "Subnet", sort: s => s.netuid, cell: s => subnetTag(s)},
        {key: "owner", label: "Owner", cell: s => s.owner ? h("span.mono.small", short(s.owner)) : "—"},
        {key: "price", label: "Alpha price (SILT)", num: true, sort: s => s.last ? priceValue(s.last) : null, cell: s => price(s.last)},
        {key: "emission", label: "Alpha emission / day", num: true, sort: s => s.emissionPerDay === null ? null : Number(s.emissionPerDay), cell: s => s.emissionPerDay === null ? "—" : compact(s.emissionPerDay)},
        {key: "supply", label: "Alpha in circulation", num: true, sort: s => Number(s.supply), cell: s => compact(s.supply)},
        {key: "registered", label: "Registered", num: true, sort: s => s.registeredAt, cell: s => s.registeredAt ? "block " + s.registeredAt.toLocaleString("en-US") : "—"},
      ]}));
  }
  draw();
  rows = await ctx.source.subnets();
  draw();
}

async function detail(ctx, view, netuid) {
  const subnets = await ctx.source.subnets();
  const s = subnets.find(x => x.netuid === netuid);
  if (!s) { view.append(h("div.panel", h("h1", "SN" + netuid), h("p.sub", "There is no subnet with this number yet."), h("p", h("a.inline", {href: "#subnets"}, "All subnets")))); return; }
  const m = ctx.marketOf(netuid);
  const chart = h("div");
  view.append(
    h("p", h("a.inline.small", {href: "#subnets"}, "← All subnets")),
    h("section.panel", {style: {marginTop: ".6rem"}},
      h("div.row.wrap", {style: {gap: ".9rem"}}, h("span.glyph", {style: {minWidth: "3rem", height: "3rem", fontSize: "1.4rem"}}, s.glyph || "·"),
        h("div", h("h1", subnetName(s), " ", h("span.sub", {style: {fontWeight: "400"}}, s.ticker ? "SN" + netuid : "")), h("p.sub", [s.name, s.about].filter(Boolean).join(" · ") || "No description set by the owner.")),
        h("span.grow"), h("a.button.primary", {href: "#trade/" + netuid}, "Trade " + subnetName(s))),
      h("div.stats", {style: {marginTop: "1rem"}},
        stat("Alpha price", price(s.last) + (s.last ? " SILT" : "")),
        stat("Market cap", s.last ? compact(siltFor(s.supply, s.last)) + " SILT" : "—"),
        stat("Alpha emission / day", s.emissionPerDay === null ? "—" : compact(s.emissionPerDay)),
        stat("Split: miners / validators / owner", `${s.split.miners} / ${s.split.validators} / ${s.split.owner}`)),
      h("div.grid.cols-2",
        h("div", h("h3", "Alpha price, 7 days"), chart),
        h("div", h("h3", "Details"), h("dl.quote",
          h("div", h("dt", "Netuid"), h("dd", String(netuid))),
          h("div", h("dt", "Ticker"), h("dd", s.ticker ?? "none set")),
          h("div", h("dt", "Glyph"), h("dd", s.glyph || "none (after the first 439 subnets)")),
          h("div", h("dt", "Owner"), h("dd", s.owner ? h("a.inline.mono.small", {href: "../#accounts/" + s.owner}, short(s.owner)) : "—")),
          h("div", h("dt", "Registered"), h("dd", s.registeredAt ? "block " + s.registeredAt.toLocaleString("en-US") : "—")),
          h("div", h("dt", "Alpha in circulation"), h("dd", amount(s.supply, {dp: 0}))),
          h("div", h("dt", "Ticker history"), h("dd", s.tickerHistory?.length ? s.tickerHistory.map(t => `${t.ticker} from block ${t.from.toLocaleString("en-US")}`).join("; ") : "—")))))),
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Subnets are permanent: none can be dissolved or pruned. The alpha price is for display only; no protocol rule reads it."));
  const cs = await ctx.source.candles(netuid, 3600);
  clear(chart, cs?.length > 1 ? sparkline(cs.slice(-24 * 7).map(c => [c.time, c.close])) : h("p.empty", cs === null ? "Price history appears when the indexer is running." : m?.last ? "Not enough trades yet." : "Never traded."));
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
