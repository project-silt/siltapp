// E3 · Markets: every SILT/alpha pair, live.
import {change, h, clear, tip, table, tabs, stat, subnetTag, subnetName, price, percent, compact, changeClass, sparkFor, sparkCell} from "../ui.mjs";
import {priceValue} from "../lib/units.mjs";

const FAV = "siltapp.portal.favourites";

const favs = () => { try { return new Set(JSON.parse(localStorage.getItem(FAV) ?? "[]")); } catch { return new Set(); } };

export const title = () => "Markets";

const NEW_BLOCKS = 7 * 28_800; // "New": registered in the last 7 days at 3 s blocks

export async function render(ctx, view) {
  let filter = "all", query = "", sortKey = "volume", sortDir = -1, fav = favs();
  const lastSeen = new Map();
  const totals = h("p.sub.totals"), side = h("aside.movers-side"), body = h("div.scroll");
  let redrawSoon = null;
  const sparkReady = () => { redrawSoon ??= setTimeout(() => { redrawSoon = null; draw(); }, 150); };
  const search = h("input", {type: "search", placeholder: "Search ticker, name or SN…", "aria-label": "Search markets", on: {input: e => { query = e.target.value.trim().toLowerCase(); draw(); }}});
  const tabBox = h("span");
  // StellarX's market list: a filter bar and the table, with Top gainers / Top losers beside it.
  view.append(
    h("div.page-head", h("div", h("h1", "Markets"), totals)),
    h("div.markets-layout",
      h("section.panel.markets-main", h("div.filter-bar", tabBox, search), body),
      side),
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Market cap = subnet tokens in circulation × last price. Prices update every block; “—” means the pair has never traded."));

  function toggleFav(netuid) {
    fav.has(netuid) ? fav.delete(netuid) : fav.add(netuid);
    try { localStorage.setItem(FAV, JSON.stringify([...fav])); } catch { /* private mode */ }
    draw();
  }

  const moverList = (title, rows) => h("section.panel.mover-list", h("h3", title),
    rows.length ? h("table", h("tbody", rows.map(m => h("tr.clickable", {on: {click: () => ctx.go("#trade/" + m.netuid + "/advanced")}},
      h("td", h("b", subnetName(m))), h("td.num", price(m.last)), h("td.num", change(m.change24h))))))
      : h("p.small.sub", "None in the last 24 hours."));

  let loaded = ctx.markets.length > 0;
  function draw() {
    const ms = ctx.markets;
    clear(tabBox, tabs([["all", "All"], ["fav", "★ Starred"], ["new", "New"]], filter, v => { filter = v; draw(); }, "Filter markets"));
    if (!loaded) {
      clear(totals, h("span.skeleton", {style: {width: "22rem"}}, "\u00a0"));
      clear(body, table({columns: [{key: "a", label: "Pair", cell: () => ""}], rows: [], empty: "Loading markets…"}));
      clear(side); return;
    }
    const traded = ms.filter(m => m.last);
    const vol = traded.reduce((s, m) => s + (m.volume24h ?? 0n), 0n);
    const indexed = ms.some(m => m.volume24h !== null);
    clear(totals, `${ms.length} pairs`, indexed ? ` · ${compact(vol)} SILT volume 24 h · ${traded.reduce((s, m) => s + (m.trades24h ?? 0), 0).toLocaleString("en-US")} trades` : "", " · on Silt’s on-chain order book");
    const moved = traded.filter(m => typeof m.change24h === "number");
    clear(side,
      moverList("Top gainers", moved.filter(m => m.change24h > 0).sort((a, b) => b.change24h - a.change24h).slice(0, 5)),
      moverList("Top losers", moved.filter(m => m.change24h < 0).sort((a, b) => a.change24h - b.change24h).slice(0, 5)));
    const q = query.replace(/^sn\s*/, "");
    const best = ctx.source.head?.()?.best ?? 0;
    const matches = m => !query || String(m.netuid) === q || [m.ticker, m.name].some(x => x && x.toLowerCase().includes(query));
    const rows = ms.filter(m => (filter === "all" || (filter === "fav" ? fav.has(m.netuid) : m.registeredAt && best - m.registeredAt < NEW_BLOCKS)) && matches(m));
    const flashes = new Map();
    for (const m of ms) {
      const v = m.last ? priceValue(m.last) : null, before = lastSeen.get(m.netuid);
      if (before !== undefined && v !== null && before !== v) flashes.set(m.netuid, v > before ? "flash-up" : "flash-down");
      lastSeen.set(m.netuid, v);
    }
    clear(body, table({id: "mk",
      sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); },
      empty: filter === "fav" ? "No starred pairs yet: tap ☆ on a market." : filter === "new" ? "No subnet registered in the last 7 days." : query ? "No market matches “" + query + "”." : "No subnets yet.",
      rowAttrs: m => ({class: "clickable " + (flashes.get(m.netuid) ?? ""), on: {click: e => { if (!e.target.closest("button, a")) ctx.go("#trade/" + m.netuid + "/advanced"); }}}),
      columns: [
        {key: "fav", phone: "hide", label: h("span.sr-only", "Star"), cell: m => h("button.fav", {type: "button", "aria-pressed": String(fav.has(m.netuid)), "aria-label": "Star " + (m.ticker ?? "SN" + m.netuid), on: {click: () => toggleFav(m.netuid)}}, fav.has(m.netuid) ? "★" : "☆")},
        {key: "subnet", phone: "title", label: "Pair", sort: m => m.netuid, cell: m => h("div.two",
          h("span", h("span.glyph", {"aria-hidden": "true"}, m.glyph || "·"), " ", h("b", subnetName(m)), h("span.sub", " / SILT")),
          h("a.sub.small", {href: "#subnets/" + m.netuid, title: "About this subnet"}, (m.name ? m.name + " (SN" + m.netuid + ")" : "SN" + m.netuid)))},
        {key: "last", label: "Last price (SILT)", num: true, sort: m => m.last ? priceValue(m.last) : null, cell: m => h("div.two", h("span", price(m.last)),
          h("span.sub.small", {title: m.depth ? `Within 2% of the middle price: ${compact(m.depth.bid)} SILT bid, ${compact(m.depth.ask)} SILT ask` : ""}, m.spread !== null ? "spread " + percent(m.spread).replace("+", "") : !m.bid && !m.ask ? "empty book" : !m.bid ? "no bids" : "no asks"))},
        {key: "change", label: "24 h", num: true, sort: m => m.change24h, cell: m => change(m.change24h)},
        {key: "spark", label: "7 d", cell: m => sparkCell(sparkFor(ctx, m.netuid, sparkReady))},
        {key: "volume", label: "Volume 24 h (SILT)", num: true, sort: m => m.volume24h === null ? null : Number(m.volume24h), cell: m => m.volume24h === null ? "—" : compact(m.volume24h)},
        {key: "cap", label: "Market cap (SILT)", num: true, sort: m => m.cap === null ? null : Number(m.cap), cell: m => m.cap === null ? "—" : compact(m.cap)},
      ],
      rows,
    }));
  }
  const onMarkets = () => { loaded = true; draw(); };
  window.addEventListener("portal:markets", onMarkets);
  draw();
  if (!loaded) { ctx.markets = await ctx.source.markets(); loaded = true; draw(); }
  return () => window.removeEventListener("portal:markets", onMarkets);
}
