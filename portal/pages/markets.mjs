// E3 · Markets: every SILT/alpha pair, live.
import {h, clear, tip, table, tabs, stat, subnetTag, price, percent, compact, changeClass} from "../ui.mjs";
import {priceValue} from "../lib/units.mjs";

const FAV = "siltapp.portal.favourites";
const favs = () => { try { return new Set(JSON.parse(localStorage.getItem(FAV) ?? "[]")); } catch { return new Set(); } };

export const title = () => "Markets";

export async function render(ctx, view) {
  let filter = "all", query = "", sortKey = "volume", sortDir = -1, fav = favs();
  const lastSeen = new Map();
  const stats = h("div.stats"), body = h("div.scroll");
  const search = h("input", {type: "search", placeholder: "Search ticker, name or SN…", "aria-label": "Search markets", on: {input: e => { query = e.target.value.trim().toLowerCase(); draw(); }}});
  const tabBox = h("span");
  view.append(
    h("div.page-head", h("div", h("h1", "Markets"), h("p.sub", "Every subnet alpha traded against SILT on Silt’s on-chain order book.")), h("div.row.wrap", tabBox, search)),
    stats, h("section.panel", body),
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Market cap = alpha in circulation × last price. Depth ±2% = SILT on the bid / ask side within 2% of the mid price. “—” means the pair has never traded. Prices update every block."));

  function toggleFav(netuid) {
    fav.has(netuid) ? fav.delete(netuid) : fav.add(netuid);
    try { localStorage.setItem(FAV, JSON.stringify([...fav])); } catch { /* private mode */ }
    draw();
  }

  function draw() {
    const ms = ctx.markets;
    const traded = ms.filter(m => m.last);
    const vol = traded.reduce((s, m) => s + (m.volume24h ?? 0n), 0n);
    const cap = traded.reduce((s, m) => s + (m.cap ?? 0n), 0n);
    const indexed = ms.some(m => m.volume24h !== null);
    clear(stats, stat("Pairs", String(ms.length)), stat("24 h volume", indexed ? compact(vol) + " SILT" : "—"),
      stat("Trades, 24 h", indexed ? traded.reduce((s, m) => s + (m.trades24h ?? 0), 0).toLocaleString("en-US") : "—"), stat("Alpha market cap", compact(cap) + " SILT"));
    clear(tabBox, tabs([["all", "All"], ["fav", "★ Favourites"]], filter, v => { filter = v; draw(); }, "Filter markets"));
    const q = query.replace(/^sn\s*/, "");
    const matches = m => !query || String(m.netuid) === q || [m.ticker, m.name].some(x => x && x.toLowerCase().includes(query));
    const rows = ms.filter(m => (filter === "all" || fav.has(m.netuid)) && matches(m));
    const flashes = new Map();
    for (const m of ms) {
      const v = m.last ? priceValue(m.last) : null, before = lastSeen.get(m.netuid);
      if (before !== undefined && v !== null && before !== v) flashes.set(m.netuid, v > before ? "flash-up" : "flash-down");
      lastSeen.set(m.netuid, v);
    }
    clear(body, table({
      sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); },
      empty: filter === "fav" ? "No favourites yet: tap ☆ on a market." : query ? "No market matches “" + query + "”." : "No subnets yet.",
      rowAttrs: m => ({class: "link " + (flashes.get(m.netuid) ?? ""), on: {click: e => { if (!e.target.closest("button")) ctx.go("#trade/" + m.netuid); }}}),
      columns: [
        {key: "fav", label: h("span.sr-only", "Favourite"), cell: m => h("button.fav", {type: "button", "aria-pressed": String(fav.has(m.netuid)), "aria-label": "Favourite " + (m.ticker ?? "SN" + m.netuid), on: {click: () => toggleFav(m.netuid)}}, fav.has(m.netuid) ? "★" : "☆")},
        {key: "subnet", label: "Subnet", sort: m => m.netuid, cell: m => h("a.plain", {href: "#subnets/" + m.netuid, title: "About this subnet"}, subnetTag(m))},
        {key: "last", label: "Last price (SILT)", num: true, sort: m => m.last ? priceValue(m.last) : null, cell: m => price(m.last)},
        {key: "change", label: "24 h", num: true, sort: m => m.change24h, cell: m => h("span", {class: changeClass(m.change24h)}, percent(m.change24h))},
        {key: "volume", label: "24 h volume", num: true, sort: m => m.volume24h === null ? null : Number(m.volume24h), cell: m => m.volume24h === null ? "—" : compact(m.volume24h)},
        {key: "spread", label: "Spread", num: true, sort: m => m.spread, cell: m => m.spread !== null ? percent(m.spread).replace("+", "") : h("span.sub", !m.bid && !m.ask ? "empty book" : !m.bid ? "no bids" : "no asks")},
        {key: "depth", label: tip("Depth ±2% (bid / ask)", "SILT waiting to buy / sell within 2% of the middle price: how much you could trade without moving the price far."), num: true, sort: m => Number(m.depth.bid + m.depth.ask), cell: m => compact(m.depth.bid) + " / " + compact(m.depth.ask)},
        {key: "cap", label: "Market cap", num: true, sort: m => m.cap === null ? null : Number(m.cap), cell: m => m.cap === null ? "—" : compact(m.cap)},
        {key: "go", label: "", cell: m => h("a.button.small", {href: "#trade/" + m.netuid}, "Trade")},
      ],
      rows,
    }));
  }
  const onMarkets = () => draw();
  window.addEventListener("portal:markets", onMarkets);
  draw();
  if (!ctx.markets.length) ctx.markets = await ctx.source.markets(), draw();
  return () => window.removeEventListener("portal:markets", onMarkets);
}

