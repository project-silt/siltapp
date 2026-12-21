// E5 · Trade, advanced mode: candles, order book, order form, recent trades, depth, my orders.
import {restingNote, change, ago, tip, h, clear, tabs, subnetName, price, percent, changeClass, amount, compact, notice, sendTx, table, orderLeft, feeFor, feeText, FEE_TITLE, offerTemplate} from "../ui.mjs";
import {modeTabs, pairSelect} from "./trade.mjs";
import {parseAmount, parsePrice, formatAmount, priceValue, siltFor, alphaFor, comparePrice, formatPrice} from "../lib/units.mjs";
import {excludeOwn, ownCrossed, effectiveImpact, impactLevel, quoteBuy, quoteSell, guardPrice, groupLevels, groupingSteps, depthCurve, spread} from "../lib/book.mjs";

const FEE_FALLBACK = 3_100_000n, DEPOSIT = 10_000_000n;
const CHARTS = "../../vendor/lightweight-charts/lightweight-charts.standalone.production.mjs";

export async function render(ctx, view, netuid) {
  let confirmHigh = false, book = null, trades = null, step = null, chartMode = "candles", interval = 3600, orderTab = "open", editing = null;
  const form = {side: "buy", type: "limit", price: "", amount: ""};
  const m = () => ctx.marketOf(netuid) ?? {netuid, glyph: "", ticker: null};
  // Price axis decimals: about five significant figures for this market's price.
  const axisFormat = last => { const v = last ? priceValue(last) : 1, dp = Math.min(9, Math.max(2, 4 - Math.floor(Math.log10(v)))); return {type: "price", precision: dp, minMove: 10 ** -dp}; };
  const unit = () => subnetName(m());
  const go = id => ctx.go("#trade/" + id + "/advanced");

  const head = h("div.panel.adv-head"), chartPanel = h("section.panel.chart-panel", {style: {gridArea: "chart"}}), bookPanel = h("section.panel.book", {style: {gridArea: "book"}});
  const formPanel = h("section.panel.form-panel", {style: {gridArea: "form"}}), tradesPanel = h("section.panel.trades", {style: {gridArea: "trades"}}), ordersPanel = h("section.panel.orders", {style: {gridArea: "orders"}});
  const balancesPanel = h("section.panel.balances", {style: {gridArea: "balances"}});
  // A market page fills the screen like an exchange's: no page scroll on desktop.
  document.body.classList.add("full");
  // Phones: one panel at a time, behind tabs (Chart / Book / Trades / Order).
  const adv = h("div.adv", {"data-tab": "chart"}, chartPanel, bookPanel, formPanel, tradesPanel, ordersPanel, balancesPanel);
  const phoneTabs = h("div.adv-tabs");
  const drawPhoneTabs = () => clear(phoneTabs, tabs([["chart", "Chart"], ["book", "Book"], ["trades", "Trades"], ["order", "Order"]], adv.dataset.tab, v => { adv.dataset.tab = v; drawPhoneTabs(); }, "Market panels"));
  drawPhoneTabs();
  view.append(h("div.adv-page", head, phoneTabs, adv));
  function drawBalances() {
    const a = ctx.account, connected = ctx.wallet.state.status === "connected", al = a?.alpha.find(x => x.netuid === netuid);
    clear(balancesPanel, h("h3", "Balances"), !connected ? h("p.small.sub", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to see balances.")
      : h("dl.bal", h("div", h("dt", "SILT"), h("dd", a ? amount(a.free) : "—")), h("div", h("dt", unit()), h("dd", al ? amount(al.free) : "0")),
        h("div", h("dt", h("span.sub", unit() + " staked")), h("dd.sub", al ? amount(al.staked) : "0"))));
  }

  // ---- Header -----------------------------------------------------------------------------
  function drawHead() {
    const mk = m();
    clear(head, pairSelect(ctx, netuid, go),
      h("div.big-price", h("span.mono", price(mk.last)), h("span.small.sub", " SILT")), hstat("24 h", change(mk.change24h)),
      hstat("24 h high / low", mk.high24h ? mk.high24h.toPrecision(5) + " / " + mk.low24h.toPrecision(5) : "—"),
      hstat("24 h volume", mk.volume24h == null ? "—" : compact(mk.volume24h) + " SILT"),
      hstat("Spread", book && spread(book) !== null ? percent(spread(book)).replace("+", "") : "—"),
      h("span.grow"), modeTabs(netuid, "advanced"));
  }
  const hstat = (k, v, cls) => h("dl.stat", h("dt", k), h("dd", {class: cls}, v));

  // ---- Chart ------------------------------------------------------------------------------
  const chartBox = h("div.chart-box");
  let chart = null, candleSeries = null, lineSeries = null, volumeSeries = null, lastCandleFetch = 0;
  const color = name => { const p = h("span", {style: {color: `var(${name})`}}); document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  function drawChartPanel() {
    clear(chartPanel, h("div.row.between", tabs([[3600, "1h"], [4 * 3600, "4h"], [86400, "1d"]], interval, v => { interval = v; loadCandles(true); drawChartPanel(); }, "Candle interval"),
      tabs([["candles", "Candles"], ["line", "Line"], ["depth", "Depth"]], chartMode, v => { chartMode = v; drawChartPanel(); drawChart(); }, "Chart")), chartBox);
  }
  async function ensureChart() {
    if (chart) return chart;
    const LC = await import(CHARTS);
    const text = color("--sub"), line = color("--quiet-line");
    chart = LC.createChart(chartBox, {autoSize: true, layout: {attributionLogo: false /* the footer carries the attribution and link; the logo needs inline CSS */, background: {type: "solid", color: "transparent"}, textColor: text, fontFamily: getComputedStyle(document.body).fontFamily},
      grid: {vertLines: {color: line}, horzLines: {color: line}}, rightPriceScale: {borderColor: line}, timeScale: {borderColor: line, timeVisible: true}, crosshair: {mode: 1}});
    const up = color("--bid"), down = color("--ask");
    candleSeries = chart.addCandlestickSeries({upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false,
      priceFormat: axisFormat(m().last)});
    lineSeries = chart.addLineSeries({color: color("--accent"), lineWidth: 2, priceFormat: axisFormat(m().last), visible: false});
    volumeSeries = chart.addHistogramSeries({priceScaleId: "", priceFormat: {type: "volume"}, color: color("--line"), lastValueVisible: false, priceLineVisible: false});
    volumeSeries.priceScale().applyOptions({scaleMargins: {top: 0.82, bottom: 0}});
    candleSeries.priceScale().applyOptions({scaleMargins: {top: 0.08, bottom: 0.22}});
    return chart;
  }
  async function loadCandles(fit = false) {
    lastCandleFetch = Date.now();
    const cs = await ctx.source.candles(netuid, interval);
    if (chartMode !== "candles") return;
    if (!cs || !cs.length) {
      chart?.remove(); chart = null;
      clear(chartBox, h("p.empty", cs === null ? "Candles appear when the indexer is running. The order book and form work without it." : "No trades yet on this pair."));
      return;
    }
    if (!chart) { clear(chartBox); await ensureChart(); }
    candleSeries.setData(cs.map(c => ({time: c.time, open: c.open, high: c.high, low: c.low, close: c.close})));
    lineSeries.setData(cs.map(c => ({time: c.time, value: c.close})));
    candleSeries.applyOptions({visible: chartMode === "candles"}); lineSeries.applyOptions({visible: chartMode === "line"});
    volumeSeries.setData(cs.map(c => ({time: c.time, value: c.volume, color: c.close >= c.open ? color("--up-fill") : color("--rose")})));
    // fitContent on a young market stretches a handful of candles across the panel: below ~40
    // candles keep a normal bar width, pinned to the right edge.
    if (fit) { if (cs.length >= 40) chart.timeScale().fitContent(); else { chart.timeScale().applyOptions({barSpacing: 12}); chart.timeScale().scrollToRealTime(); } }
  }
  function drawChart() {
    if (chartMode !== "depth") {
      if (!chart) { loadCandles(true); return; }
      candleSeries.applyOptions({visible: chartMode === "candles"}); lineSeries.applyOptions({visible: chartMode === "line"}); return;
    }
    chart?.remove(); chart = null;
    clear(chartBox, depthSvg(book));
  }

  // ---- Book -------------------------------------------------------------------------------
  function drawBook() {
    if (!book) { clear(bookPanel, h("h3", "Order book"), h("p.empty", "Loading…")); return; }
    const steps = groupingSteps(book.asks[0]?.price ?? book.bids[0]?.price);
    if (step === null || !steps.includes(step)) step = steps[1] ?? 0; // default: four significant figures
    const mine = new Set((ctx.account?.offers ?? []).filter(o => o.netuid === netuid).map(o => o.side + ":" + priceValue(o.price)));
    // As many levels per side as the panel fits (full-screen layout), else 12.
    const fit = document.body.classList.contains("full") && bookPanel.clientHeight > 0 && getComputedStyle(bookPanel).overflowY === "auto";
    const per = fit ? Math.max(4, Math.min(12, Math.floor((bookPanel.clientHeight - 150) / 49))) : 12;
    const asks = groupLevels(book.asks.slice(0, 40), "ask", step).slice(0, per), bids = groupLevels(book.bids.slice(0, 40), "bid", step).slice(0, per);
    const max = [...asks, ...bids].reduce((s, g) => g.silt > s ? g.silt : s, 1n);
    const dp = step > 0 ? Math.max(0, Math.round(-Math.log10(step))) : Math.max(2, 5 - Math.floor(Math.log10(asks[0]?.price ?? bids[0]?.price ?? 1)));
    const level = (g, side) => {
      const tr = h("tr.level", {class: (side === "ask" ? "ask-row" : "bid-row") + ([...mine].some(k => k.endsWith(":" + priceValue(g.exact))) ? " mine" : ""),
        title: `${g.offers} offer${g.offers > 1 ? "s" : ""}. Click to use this price.`, on: {click: () => fillFrom(g, side)}},
        h("td", {class: side === "ask" ? "ask" : "bid"}, g.price.toFixed(dp)), h("td.num", amount(g.alpha, {dp: 2, min: 2})), h("td.num", amount(g.silt, {dp: 2, min: 2})));
      tr.style.setProperty("--w", (Number(g.silt * 1000n / max) / 10) + "%");
      return tr;
    };
    clear(bookPanel,
      h("div.row.between", h("h3", "Order book"), h("select", {"aria-label": "Group prices", on: {change: e => { step = Number(e.target.value); drawBook(); }}},
        steps.map(s => h("option", {value: String(s), selected: s === step}, s === 0 ? "exact" : "group " + s.toPrecision(1))))),
      h("table", h("thead", h("tr", h("th", "Price"), h("th.num", unit()), h("th.num", "SILT"))),
        h("tbody", [...asks].reverse().map(g => level(g, "ask")),
          h("tr.spread-row", h("td", {colSpan: 3}, book.asks[0] && book.bids[0] ? [formatPrice(book.asks[0].price), " ", h("span.small.sub", "spread " + percent(spread(book)).replace("+", ""))] : h("span.sub", !book.asks[0] && !book.bids[0] ? "Empty book" : !book.bids[0] ? "No bids" : "No asks"))),
          bids.map(g => level(g, "bid")))),
      h("p.small.sub", {style: {marginTop: ".4rem"}}, "Click a level to fill the form. • marks your own orders."));
  }
  function fillFrom(g, side) {
    form.side = side === "ask" ? "buy" : "sell";
    form.type = "limit";
    form.price = formatPrice(g.exact, 9).replace(/,/g, "");
    form.amount = formatAmount(g.cumAlpha, {dp: 4, group: false});
    drawForm(true);
  }

  // ---- Order form -------------------------------------------------------------------------
  const priceInput = h("input", {inputmode: "decimal", autocomplete: "off", "aria-label": "Price in SILT", on: {input: e => { form.price = e.target.value; drawForm(); }}});
  const amountInput = h("input", {inputmode: "decimal", autocomplete: "off", "aria-label": "Amount", on: {input: e => { form.amount = e.target.value; confirmHigh = false; drawForm(); }}});
  const formTop = h("div"), formMid = h("div.order-form"), formBottom = h("div");
  const priceLabel = h("span"), amountLabel = h("span"), pctBox = h("div.pct"), dlBox = h("dl");
  const priceField = h("label.field", priceLabel, priceInput), amountField = h("label.field", amountLabel, amountInput);
  const marketNote = h("p.small.sub", "Market: fills now at the best prices, up to 1% past the last level the quote needs; anything the price limit stops stays on the book as an open order.");
  formMid.append(priceField, marketNote, amountField, pctBox, dlBox);
  const formResult = h("div", {"aria-live": "polite"}), ordersResult = h("div", {"aria-live": "polite"});
  formPanel.append(formTop, formMid, formBottom, formResult);
  function drawForm(syncInputs = false) {
    if (syncInputs || document.activeElement !== priceInput) priceInput.value = form.price;
    if (syncInputs || document.activeElement !== amountInput) amountInput.value = form.amount;
    const a = ctx.account, al = a?.alpha.find(x => x.netuid === netuid);
    const qty = parseAmount(form.amount), limit = form.type === "limit" ? parsePrice(form.price, form.side === "buy" ? "down" : "up") : null;
    let q = null, total = null, crossing = null, eff = {impact: null}, guard = null, cancels = [];
    // The chain never trades you against your own offers (it cancels them), so quote without them.
    const mine = ctx.wallet.state.status !== "connected" ? [] : Array.isArray(a?.offers) ? a.offers.filter(o => o.netuid === netuid) : null;
    const open = excludeOwn(book, form.side, mine ?? []);
    if (qty && book) {
      if (form.type === "market") { q = form.side === "buy" ? quoteBuy(open, {receive: qty}) : quoteSell(open, {spend: qty}); total = q.silt; eff = effectiveImpact(q, m().last); guard = guardPrice(q, 100, form.side); cancels = ownCrossed(mine ?? [], form.side, guard); }
      else if (limit) {
        total = siltFor(qty, limit, form.side === "buy" ? "up" : "down");
        const best = form.side === "buy" ? open.asks[0]?.price : open.bids[0]?.price; cancels = ownCrossed(mine ?? [], form.side, limit);
        if (best && (form.side === "buy" ? comparePrice(best, limit) <= 0 : comparePrice(best, limit) >= 0)) crossing = form.side === "buy" ? quoteBuy({asks: open.asks.filter(l => comparePrice(l.price, limit) <= 0)}, {spend: total}) : quoteSell({bids: open.bids.filter(l => comparePrice(l.price, limit) >= 0)}, {spend: qty});
      }
    }
    const avail = form.side === "buy" ? a?.free ?? null : al?.free ?? null;
    const feeMax = feeFor(ctx, offerTemplate(netuid, form.side), () => drawForm());
    const FEE_HINT = feeMax ?? FEE_FALLBACK;
    const connected = ctx.wallet.state.status === "connected";
    const impactKey = form.side + ":" + netuid + ":" + String(qty ?? ""), okHigh = !!confirmHigh && confirmHigh.key === impactKey && eff.impact <= confirmHigh.impact + 0.0005;
    let label = `${form.side === "buy" ? "Buy" : "Sell"} ${unit()}`, disabled = true, action = null;
    if (!connected) { label = "Connect Silt Wallet"; disabled = false; action = ctx.openConnect; }
    else if (mine === null) label = "Reading your open orders…";
    else if (!qty) label = "Enter an amount";
    else if (form.type === "limit" && !limit) label = "Enter a price";
    else if (form.type === "market" && !q?.complete) label = "Not enough on the book";
    else if (form.side === "buy" && avail !== null && total + FEE_HINT + DEPOSIT > avail) label = "Not enough SILT";
    else if (form.side === "sell" && avail !== null && qty > avail) label = `Not enough free ${unit()}`;
    else if (form.side === "sell" && a && a.free < FEE_HINT + DEPOSIT) label = "Not enough SILT for the fee and order deposit";
    else if (form.type === "market" && impactLevel(eff.impact) === "high" && !okHigh) { disabled = false; action = () => { confirmHigh = {key: impactKey, impact: eff.impact}; drawForm(); }; label = `Price impact ${percent(eff.impact).replace("+", "")}: review`; }
    else { disabled = false; action = () => place(qty, limit, q, total); label = form.type === "market" ? (impactLevel(eff.impact) === "high" ? "Confirm: " : "") + `${form.side === "buy" ? "Buy" : "Sell"} ${amount(qty)} ${unit()} now` : `Place ${form.side} order`; }

    clear(formTop, h("div.tabs.sides", ["buy", "sell"].map(s => h("button", {type: "button", "data-side": s, class: form.side === s ? "on" : "", "aria-pressed": String(form.side === s), on: {click: () => { form.side = s; confirmHigh = false; drawForm(); }}}, s === "buy" ? "Buy" : "Sell"))),
      h("div.row", {style: {margin: ".6rem 0"}}, tabs([["limit", "Limit"], ["market", "Market"]], form.type, v => { form.type = v; confirmHigh = false; drawForm(); }, "Order type")));
    priceField.hidden = form.type !== "limit"; marketNote.hidden = form.type === "limit";
    priceLabel.textContent = "Price (SILT per " + unit() + ")"; amountLabel.textContent = "Amount (" + unit() + ")";
    clear(pctBox, [25, 50, 75, 100].map(p => h("button", {type: "button", disabled: avail === null, on: {click: () => {
        if (avail === null) return;
        if (form.side === "sell") form.amount = formatAmount(avail * BigInt(p) / 100n, {dp: 4, group: false});
        else {
          const usable = avail > FEE_HINT + DEPOSIT ? (avail - FEE_HINT - DEPOSIT) * BigInt(p) / 100n : 0n;
          const at = limit ?? (book?.asks[0]?.price ?? null);
          form.amount = at ? formatAmount(form.type === "market" ? quoteBuy(open, {spend: usable}).alpha : alphaFor(usable, at), {dp: 4, group: false}) : "";
        }
        drawForm(true);
      }}}, p + "%")));
    clear(dlBox,
        frow("Available", avail === null ? "—" : amount(avail) + " " + (form.side === "buy" ? "SILT" : unit())),
        frow("Total", total === null ? "—" : (form.type === "market" ? "≈ " : "") + amount(total) + " SILT"),
        form.type === "market" && q?.complete ? frow(tip("Price impact", "How much worse your average price is than the best price now, or than the last trade price, whichever is bigger."), h("span", {class: "impact-" + impactLevel(eff.impact)}, percent(eff.impact ?? 0).replace("+", ""))) : null,
        form.type === "market" && guard ? frow(tip(form.side === "buy" ? "Highest price you pay" : "Lowest price you accept", "1% past the worst price your order needs. Anything the book can’t fill at this price or better stays on the book as an open order."), formatPrice(guard) + " SILT") : null,
        cancels.length ? frow(tip("Cancels your own order", "Silt never trades you against yourself. Your own offers at this price or better are cancelled and refunded first, and the order fills from other people’s offers."), cancels.map(o => orderLeft(ctx, o)).join("; ")) : null,
        crossing && form.side === "buy" ? frow("Most it spends now", `${amount(crossing.silt)} SILT`) : null,
        crossing && form.side === "buy" ? frow("May buy up to", `${amount(crossing.alpha)} ${unit()}, more than you typed if the price is below your limit`) : null,
        crossing && form.side === "buy" ? h("p.small", {style: {color: "var(--warn, #b45309)"}}, `Your buy limit crosses the book. The chain spends all ${amount(total)} SILT this order sends while offers are at or below your price, so it can buy more than the ${amount(qty)} ${unit()} you typed. To get close to that amount, use a Market order.`) : null,
        crossing && form.side === "sell" ? frow("Fills now", `${amount(crossing.alpha)} ${unit()}; the rest rests on the book`) : null,
        form.type === "limit" ? frow(tip("Order deposit", "Every resting order holds a small SILT deposit so the book can’t be spammed. You get it back in full when the order fills or you cancel it."), amount(DEPOSIT) + " SILT, returned") : null,
        frow(h("span", {title: FEE_TITLE}, "Network fee"), h("span", {title: FEE_TITLE}, feeText(feeMax))));
    clear(formBottom, h("button.wide", {type: "button", class: form.side === "buy" ? "buy" : "sell", disabled, on: {click: () => action?.()}, style: {marginTop: ".6rem"}}, label), notice());
  }
  const frow = (k, v) => h("div", h("dt", k), h("dd", v));

  async function place(qty, limit, q, total) {
    const side = form.side === "buy" ? "Buy" : "Sell";
    let args, what;
    if (form.type === "market") {
      const guard = guardPrice(q, 100, form.side);
      args = {netuid, side, amount: String(form.side === "buy" ? q.silt : qty), price: guard, stake_to: null, from_hotkey: null, on_limit: "Cancel"};
      what = `${side} ${amount(qty)} ${unit()} now`;
    } else {
      args = {netuid, side, amount: String(form.side === "buy" ? total : qty), price: limit, stake_to: null, from_hotkey: null, on_limit: "Rest"};
      what = `${side} ${amount(qty)} ${unit()} at ${formatPrice(limit)}`;
    }
    await sendTx(ctx, {pallet: "OrderBook", method: "place_offer", args}, {what, into: formResult, onInBlock: s => { form.amount = ""; confirmHigh = false; drawForm(true); const n = form.type === "market" ? restingNote(s?.events, netuid) : null; if (n) formResult.append(n); }});
  }

  // ---- Trades -----------------------------------------------------------------------------
  function drawTrades() {
    clear(tradesPanel, h("h3", "Recent trades"), trades === null ? h("p.empty", "Recent trades appear when the indexer is running.") :
      h("table", h("thead", h("tr", h("th", "Price"), h("th.num", unit()), h("th.num", "Age"))),
        h("tbody", trades.length ? trades.slice(0, 14).map(t => h("tr", h("td", {class: t.side === "Buy" ? "bid" : "ask"}, formatPrice(t.price)), h("td.num", amount(t.alpha, {dp: 2})), h("td.num.sub", {title: "Block " + t.block.toLocaleString("en-US")}, t.time ? ago(t.time) : t.block.toLocaleString("en-US"))))
          : h("tr", h("td.empty", {colSpan: 3}, "No trades yet.")))));
  }

  // ---- My orders --------------------------------------------------------------------------
  let history = null;
  async function drawOrders() {
    const a = ctx.account, connected = ctx.wallet.state.status === "connected";
    const offers = a?.offers ?? [];
    const head = h("div.row.between", tabs([["open", `Open orders (${offers.length})`], ["history", "Order history"]], orderTab, v => { orderTab = v; drawOrders(); }, "Your orders"),
      orderTab === "open" && offers.length > 1 ? h("button.small", {type: "button", on: {click: cancelAll}}, "Cancel all") : null);
    if (!connected) { clear(ordersPanel, head, h("p.empty", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to see and manage your orders.")); return; }
    if (orderTab === "history") {
      if (history === null) history = (await ctx.source.activity(ctx.wallet.state.address)) ?? false;
      const rows = history ? history.filter(r => /buy|sell|swap|order/i.test(r.kind)) : [];
      clear(ordersPanel, head, history === false ? h("p.empty", "Order history appears when the indexer is running.") :
        table({id: "oh", rows, empty: "No orders yet.", columns: [
          {key: "kind", label: "Order", cell: r => h("b", r.kind)}, {key: "s", label: "Details", cell: r => r.summary},
          {key: "b", label: "Block", num: true, cell: r => r.block?.toLocaleString("en-US") ?? "—"},
          {key: "st", label: "Status", cell: r => h("span.chip", {class: r.status === "final" ? "ok" : r.status === "failed" ? "warn" : ""}, r.status === "final" ? "confirmed" : r.status)}]}));
      return;
    }
    clear(ordersPanel, head, ordersResult, h("div.scroll", table({rows: offers, empty: "No open orders.", columns: [
      {key: "pair", label: "Pair", cell: o => subnetName(ctx.marketOf(o.netuid) ?? {netuid: o.netuid}) + " / SILT"},
      {key: "side", label: "Side", cell: o => h("span", {class: o.side === "Buy" ? "bid" : "ask"}, o.side)},
      {key: "price", label: "Price", num: true, cell: o => editing === o.id ? editField(o, "price") : formatPrice(o.price)},
      {key: "left", label: "Left", num: true, cell: o => editing === o.id ? editField(o, "amount") : orderLeft(ctx, o)},
      {key: "filled", label: "Filled", num: true, cell: o => o.original ? percent(Number(o.original - o.amount) / Number(o.original)).replace("+", "") : "—"},
      {key: "placed", label: "Placed", num: true, cell: o => o.block ? "block " + o.block.toLocaleString("en-US") : "—"},
      {key: "act", label: "", cell: o => editing === o.id
        ? [h("button.small", {type: "button", on: {click: () => saveEdit(o)}}, "Save"), " ", h("button.small", {type: "button", on: {click: () => { editing = null; drawOrders(); }}}, "Keep")]
        : [h("button.small", {type: "button", on: {click: () => { editing = o.id; edits = {price: formatPrice(o.price, 9).replace(/,/g, ""), amount: formatAmount(o.amount, {dp: 9, group: false})}; drawOrders(); }}}, "Edit"), " ",
           h("button.small", {type: "button", on: {click: () => cancel(o)}}, "Cancel")]},
    ]})), h("p.small.sub", {style: {marginTop: ".4rem"}}, "Editing keeps your place in the queue only when you lower the amount at the same price. Cancelling returns the escrow and the 0.01 SILT deposit."));
  }
  let edits = {};
  const editField = (o, k) => h("input", {value: edits[k], "aria-label": k, style: {width: "8rem"}, on: {input: e => { edits[k] = e.target.value; }}});
  async function saveEdit(o) {
    const p = parsePrice(edits.price, o.side === "Buy" ? "down" : "up"), amt = parseAmount(edits.amount);
    if (!p || amt === null) return;
    editing = null; drawOrders();
    await sendTx(ctx, {pallet: "OrderBook", method: "update_offer", args: {offer_id: String(o.id), new_amount: String(amt), new_price: p}}, {into: ordersResult, what: `Change order #${o.id}`});
  }
  const cancel = o => sendTx(ctx, {pallet: "OrderBook", method: "cancel_offer", args: {offer_id: String(o.id)}}, {into: ordersResult, what: `Cancel ${o.side.toLowerCase()} order #${o.id}`});
  async function cancelAll() { for (const o of [...(ctx.account?.offers ?? [])]) { const r = await cancel(o); if (r.status === "rejected") break; } }

  // ---- Wiring -----------------------------------------------------------------------------
  let lastBookH = 0;
  const bookSize = new ResizeObserver(() => { const hh = bookPanel.clientHeight; if (Math.abs(hh - lastBookH) > 20) { lastBookH = hh; drawBook(); } });
  bookSize.observe(bookPanel);
  drawHead(); drawChartPanel(); drawBook(); drawForm(true); drawTrades(); drawOrders(); drawBalances();
  loadCandles(true);
  const unsubBook = ctx.source.onBook(netuid, b => { book = b; drawBook(); drawForm(); drawHead(); if (chartMode === "depth") clear(chartBox, depthSvg(book)); });
  const unsubTrades = ctx.source.onTrades(netuid, t => { trades = t; drawTrades(); if (chartMode !== "depth" && chart && Date.now() - lastCandleFetch > 10000) loadCandles(); });
  const onMarkets = () => drawHead();
  const onAccount = () => { drawForm(); drawBook(); drawBalances(); history = null; if (editing === null) drawOrders(); };
  window.addEventListener("portal:markets", onMarkets);
  window.addEventListener("portal:account", onAccount);
  window.addEventListener("portal:wallet", onAccount);
  return () => { bookSize.disconnect(); document.body.classList.remove("full"); unsubBook(); unsubTrades(); chart?.remove(); window.removeEventListener("portal:markets", onMarkets); window.removeEventListener("portal:account", onAccount); window.removeEventListener("portal:wallet", onAccount); };
}

export const title = () => "Trade";

/** Cumulative depth as SVG (bids left, asks right). */
function depthSvg(book) {
  const {bids, asks} = depthCurve(book ?? {bids: [], asks: []});
  const wrap = h("div.depth", {style: {height: "100%"}});
  if (!bids.length && !asks.length) { wrap.append(h("p.empty", "The book is empty.")); return wrap; }
  const W = 800, H = 360, xs = [...bids, ...asks].map(p => p[0]), ys = [...bids, ...asks].map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys) || 1;
  const sx = x => 40 + (x - x0) / (x1 - x0 || 1) * (W - 80), sy = y => H - 24 - y / y1 * (H - 48);
  const step = (pts, dir) => { if (!pts.length) return ""; let d = `M${sx(pts[0][0])} ${sy(0)}`; let prev = 0; for (const [x, y] of pts) { d += ` L${sx(x)} ${sy(prev)} L${sx(x)} ${sy(y)}`; prev = y; } d += ` L${sx(dir < 0 ? x0 : x1)} ${sy(prev)} L${sx(dir < 0 ? x0 : x1)} ${sy(0)} Z`; return d; };
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Cumulative depth: bids on the left, asks on the right, in SILT");
  for (const [d, cls] of [[step(bids, -1), "b"], [step(asks, 1), "a"]]) { const p = document.createElementNS(ns, "path"); p.setAttribute("d", d); p.setAttribute("class", cls); p.setAttribute("fill-opacity", ".8"); svg.append(p); }
  for (const [x, anchor] of [[x0, "start"], [x1, "end"]]) { const t = document.createElementNS(ns, "text"); t.setAttribute("x", sx(x)); t.setAttribute("y", H - 6); t.setAttribute("text-anchor", anchor); t.setAttribute("class", "axis"); t.setAttribute("fill", "currentColor"); t.setAttribute("font-size", "12"); t.textContent = x.toPrecision(4); svg.append(t); }
  const t = document.createElementNS(ns, "text"); t.setAttribute("x", 40); t.setAttribute("y", 16); t.setAttribute("fill", "currentColor"); t.setAttribute("font-size", "12"); t.textContent = y1.toLocaleString("en-US", {maximumFractionDigits: 0}) + " SILT"; svg.append(t);
  wrap.append(svg);
  return wrap;
}
