// E4 · Trade, simple mode (swap). "#trade/<netuid>" · advanced mode is "#trade/<netuid>/advanced".
import {orderLeft, restingNote, h, clear, tip, subnetName, price, percent, amount, sendTx, feeFor, feeText, FEE_TITLE, offerTemplate} from "../ui.mjs";
import {parseAmount, formatAmount} from "../lib/units.mjs";
import {quoteBuy, quoteSell, guardPrice, impactLevel, effectiveImpact, excludeOwn, ownCrossed} from "../lib/book.mjs";

const TOL = "siltapp.portal.tolerance";
const DEPOSIT = 10_000_000n; // every order holds this before matching, returned when it closes
const FEE_FALLBACK = 3_100_000n; // until the chain answers

export const title = () => "Trade";

function gearIcon() {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "20"); svg.setAttribute("height", "20"); svg.setAttribute("aria-hidden", "true");
  for (const d of ["M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"]) {
    const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "1.7"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round"); svg.append(p);
  }
  return svg;
}

export async function render(ctx, view, [n, mode]) {
  if (!ctx.markets.length) ctx.markets = await ctx.source.markets();
  const netuid = Number(n) || pickDefault(ctx.markets);
  if (!n) { history.replaceState(null, "", "#trade/" + netuid + (mode ? "/" + mode : "")); }
  if (ctx.markets.length && !ctx.marketOf(netuid)) {
    view.append(h("div.panel", h("h1", "SN" + netuid), h("p.sub", "There is no subnet with this number yet."), h("p", h("a.inline", {href: "#markets"}, "All markets"))));
    return;
  }
  if (mode === "advanced") return (await import("./advanced.mjs")).render(ctx, view, netuid);
  return swap(ctx, view, netuid);
}

function pickDefault(ms) {
  const traded = [...ms].filter(m => m.bid || m.ask).sort((a, b) => Number((b.volume24h ?? 0n) - (a.volume24h ?? 0n)) || a.netuid - b.netuid);
  return traded[0]?.netuid ?? ms[0]?.netuid ?? 1;
}

export function modeTabs(netuid, current) {
  return h("div.tabs", {role: "tablist", "aria-label": "Trade mode"},
    h("a.button", {href: "#trade/" + netuid, role: "tab", "aria-selected": String(current === "swap"), class: current === "swap" ? "on" : ""}, "Swap"),
    h("a.button", {href: "#trade/" + netuid + "/advanced", role: "tab", "aria-selected": String(current === "advanced"), class: current === "advanced" ? "on" : ""}, "Advanced"));
}

export function pairSelect(ctx, netuid, onPick) {
  return h("select", {"aria-label": "Subnet subnet token", on: {change: e => onPick(Number(e.target.value))}},
    ctx.markets.map(m => h("option", {value: String(m.netuid), selected: m.netuid === netuid}, subnetName(m) + (m.ticker ? " · SN" + m.netuid : ""))));
}

async function swap(ctx, view, netuid) {
  let side = "buy", edited = "pay", text = "", tol = Number(localStorage.getItem(TOL)) || 100, book = null, confirmHigh = false, busy = false;
  const m = () => ctx.marketOf(netuid) ?? {netuid, glyph: "", ticker: null};
  const unit = () => subnetName(m());

  // One centred card, like StellarX's Swap: nothing but the two amounts and one button until you
  // type; details collapse into one line; the price limit sits behind the gear.
  const card = h("section.panel.swap-card");
  let detailsOpen = false, gearOpen = false;
  const learn = h("details.swap-learn", h("summary", "Learn how swaps work"), h("p.small.sub",
    "A swap is one order on Silt’s order book that fills right away: it takes the cheapest offers up to your price limit. If the book moves before your swap is included and part can’t fill within the limit, that part stays on the book as an open order (with a refundable deposit) until it fills or you cancel it. For limit orders, the book and your open orders, use ",
    h("a.inline", {href: "#trade/" + netuid + "/advanced"}, "Advanced"), "."));
  view.append(h("div.swap-page", h("div.swap-top", modeTabs(netuid, "swap")), card, learn));

  const payInput = h("input", {inputmode: "decimal", autocomplete: "off", placeholder: "0", "aria-label": "You pay", on: {input: e => { edited = "pay"; text = e.target.value; confirmHigh = false; draw(); }}});
  const getInput = h("input", {inputmode: "decimal", autocomplete: "off", placeholder: "0", "aria-label": "You get", on: {input: e => { edited = "get"; text = e.target.value; confirmHigh = false; draw(); }}});

  let lastUnitKey = "", buttonAction = null;
  const tolBox = h("div.tolerance.gear-pop", {hidden: true});
  const gear = h("button.gear", {type: "button", "aria-label": "Price limit", "aria-expanded": "false", title: "Price limit", on: {click: () => { gearOpen = !gearOpen; draw(); }}}, gearIcon());
  const cancelNote = h("p.small.warn");
  const summaryBtn = h("button.quote-line", {type: "button", "aria-expanded": "false", on: {click: () => { detailsOpen = !detailsOpen; draw(); }}});
  const payUnitSlot = h("span"), getUnitSlot = h("span");
  const balanceLine = h("p.small.sub", {style: {textAlign: "right", marginTop: ".25rem"}});
  const quoteDl = h("dl.quote");
  const button = h("button.wide", {type: "button", on: {click: () => buttonAction?.()}});
  const resultBox = h("div", {"aria-live": "polite"});
  card.append(
    h("div.row.between.swap-head", h("h2", "Swap"), gear), tolBox,
    h("label.field", h("span", "You pay"), h("div.amount-box", payInput, payUnitSlot)),
    balanceLine,
    h("div.flip", h("button", {type: "button", "aria-label": "Swap direction", on: {click: () => { side = side === "buy" ? "sell" : "buy"; edited = edited === "pay" ? "get" : "pay"; confirmHigh = false; draw(); }}}, "⇅")),
    h("label.field", h("span", "You get (estimate)"), h("div.amount-box", getInput, getUnitSlot)),
    summaryBtn, quoteDl, cancelNote, button, resultBox);

  // The account's open offers on this market; null while connected but not yet read.
  const myOffers = () => ctx.wallet.state.status !== "connected" ? [] : Array.isArray(ctx.account?.offers) ? ctx.account.offers.filter(o => o.netuid === netuid) : null;
  function quote() {
    const g = parseAmount(text);
    if (!book || !g) return null;
    const mine = myOffers() ?? [], own = excludeOwn(book, side, mine);   // the chain never trades you against yourself
    const q = side === "buy" ? quoteBuy(own, edited === "pay" ? {spend: g} : {receive: g}) : quoteSell(own, edited === "pay" ? {spend: g} : {receive: g});
    const guard = guardPrice(q, tol, side);
    return {...q, input: g, guard, cancels: ownCrossed(mine, side, guard)};
  }

  function balances() {
    const a = ctx.account;
    if (!a) return null;
    const al = a.alpha.find(x => x.netuid === netuid);
    return {silt: a.free, alpha: al?.free ?? 0n, staked: al?.staked ?? 0n};
  }

  function draw() {
    const q = quote(), b = balances(), connected = ctx.wallet.state.status === "connected";
    const payUnit = side === "buy" ? "SILT" : unit(), getUnit = side === "buy" ? unit() : "SILT";
    const payAmount = q ? (edited === "pay" ? q.input : side === "buy" ? q.silt : q.alpha) : null;
    const getAmount = q ? (edited === "get" ? q.input : side === "buy" ? q.alpha : q.silt) : null;
    if (document.activeElement !== payInput) payInput.value = edited === "pay" ? text : payAmount ? formatAmount(payAmount, {dp: 6, group: false}) : "";
    if (document.activeElement !== getInput) getInput.value = edited === "get" ? text : getAmount ? formatAmount(getAmount, {dp: 6, group: false}) : "";
    const balance = b ? (side === "buy" ? b.silt : b.alpha) : null;
    const feeMax = feeFor(ctx, offerTemplate(netuid, side), draw);
    const FEE_HINT = feeMax ?? FEE_FALLBACK;

    // Button state, in order of what the user needs to fix first.
    let label, action = null, cls = side === "buy" ? "buy" : "sell", disabled = true;
    const impactKey = side + ":" + netuid + ":" + String(q?.input ?? ""), eff = effectiveImpact(q, ctx.marketOf?.(netuid)?.last), level = impactLevel(eff.impact);
    if (!book) label = "Loading the order book…";
    else if (!(side === "buy" ? book.asks.length : book.bids.length)) label = side === "buy" ? `No one is selling ${unit()} yet` : `No one is buying ${unit()} yet`;
    else if (!q) label = "Enter an amount";
    else if (!q.alpha) label = "Amount too small";
    else if (!connected) { label = "Connect Silt Wallet"; action = ctx.openConnect; disabled = false; cls = "primary"; }
    else if (!ctx.wallet.networkMatches()) label = "Switch Silt Wallet’s network";
    else if (balance !== null && payAmount > balance) label = `Not enough ${payUnit}`;
    else if (side === "buy" && b && payAmount + FEE_HINT + DEPOSIT > b.silt) label = "Keep a little SILT for the fee and order deposit";
    else if (side === "sell" && b && b.silt < FEE_HINT + DEPOSIT) label = "Not enough SILT for the fee and order deposit";
    else if (myOffers() === null) label = "Reading your open orders…";
    else if (!q.complete) label = `Only ${amount(side === "buy" ? q.alpha : q.silt)} ${getUnit} available under your max price`;
    else if (busy) label = "Waiting for Silt Wallet…";
    else {
      disabled = false; action = submit;
      const ok = !!confirmHigh && confirmHigh.key === impactKey && eff.impact <= confirmHigh.impact + 0.0005;
      label = level === "high" && !ok ? `Price impact ${percent(eff.impact).replace("+", "")}: review` : `${side === "buy" ? "Buy" : "Sell"} ${amount(q.alpha)} ${unit()}`;
      if (level === "high" && !ok) action = () => { confirmHigh = {key: impactKey, impact: eff.impact}; draw(); };
      else if (level === "high") label = "Confirm: " + label;
    }

    cancelNote.hidden = !q?.cancels?.length;
    if (q?.cancels?.length) clear(cancelNote, "You have your own open ", q.cancels.length === 1 ? "order" : "orders", " at this price: ", q.cancels.map(o => orderLeft(ctx, o)).join("; "), ". Silt never trades you against yourself, so ", q.cancels.length === 1 ? "it will be cancelled and refunded" : "they will be cancelled and refunded", " and this swap fills from other people’s offers only.");
    tolBox.hidden = !gearOpen; gear.setAttribute("aria-expanded", String(gearOpen));
    summaryBtn.hidden = !q; quoteDl.hidden = !q || !detailsOpen; summaryBtn.setAttribute("aria-expanded", String(detailsOpen));
    if (q) clear(summaryBtn, h("span.mono", `1 ${unit()} = ${q.average ? fmtNum(q.average) : "—"} SILT`), " · impact ", h("span", {class: "impact-" + level}, percent(eff.impact ?? 0).replace("+", "")), " · fee ", feeText(feeMax).replace("up to ", "≤ "), h("span.chev", detailsOpen ? " ▴" : " ▾"));
    clear(tolBox, tip("Price limit", "How far past the worst price your swap needs it may fill. Fills what it can up to your price limit. Anything left stays on the book as an open order (with a refundable deposit) until it fills or you cancel it."), [50, 100, 200, 500].map(v => h("button", {type: "button", "aria-pressed": String(tol === v), on: {click: () => { tol = v; localStorage.setItem(TOL, String(v)); draw(); }}}, "+" + v / 100 + "%")));
    const unitKey = side + ":" + ctx.markets.length + ":" + netuid;
    if (unitKey !== lastUnitKey) {
      lastUnitKey = unitKey;
      clear(payUnitSlot, side === "buy" ? h("span.chip", "SILT") : pairSelect(ctx, netuid, go));
      clear(getUnitSlot, side === "sell" ? h("span.chip", "SILT") : pairSelect(ctx, netuid, go));
    }
    clear(balanceLine, b ? ["Balance ", amount(balance), " ", payUnit, " · ", h("button.link", {type: "button", on: {click: () => { edited = "pay"; text = formatAmount(side === "buy" ? (balance > FEE_HINT * 2n + DEPOSIT ? balance - FEE_HINT * 2n - DEPOSIT : 0n) : balance, {dp: 9, group: false}); draw(); }}}, "Max")] : "\u00a0");
    clear(quoteDl,
        row("Average price", q?.average ? fmtNum(q.average) + " SILT" : "—"),
        row("Best price now", price(side === "buy" ? book?.asks[0]?.price : book?.bids[0]?.price) + " SILT"),
        row(tip("Price impact", "How much worse your average price is than the best price now, or than the last trade price, whichever is bigger. A bigger swap reaches deeper into the book."), q ? h("span", {class: "impact-" + level}, percent(eff.impact ?? 0).replace("+", ""), eff.vsLast !== null && eff.vsLast <= -0.005 ? h("span.sub", ` · ${percent(-eff.vsLast).replace("+", "")} better than the last trade`) : "") : "—"),
        row(tip(side === "buy" ? "Highest price you pay" : "Lowest price you accept", "Set by your price limit. Every part of the swap fills at this price or better, never worse."), q?.guard ? price(q.guard) + " SILT" : "—"),
        row(tip("Left on the book", "Nothing, at today’s book: the swap is sized to fill within your price limit. If the book moves before it is included, any part that can’t fill at your limit stays on the book as an open order (with a refundable deposit) until it fills or you cancel it."), "nothing now"),
        side === "buy" ? row(tip("Goes to", "If you’ve chosen an auto-stake validator in Silt Wallet, the subnet tokens you buy are staked to it and earns from day one; otherwise it stays free in your account."), h("span.small", "your account")) : null,
        row(h("span", {title: FEE_TITLE}, "Network fee"), h("span", {title: FEE_TITLE}, feeText(feeMax))));
    button.className = "wide " + cls; button.disabled = disabled; button.textContent = label; buttonAction = action;

  }
  const row = (k, v) => h("div", h("dt", k), h("dd", v));
  const fmtNum = v => v.toPrecision(5);
  const go = id => ctx.go("#trade/" + id);

  async function submit() {
    const q = quote();
    if (!q?.guard) return;
    const amountArg = side === "buy" ? (edited === "pay" ? q.input : q.silt) : (edited === "pay" ? q.input : q.alpha);
    const what = side === "buy" ? `Buy ${amount(q.alpha)} ${unit()} · ${amount(amountArg)} SILT` : `Sell ${amount(amountArg)} ${unit()} · ≈ ${amount(q.silt)} SILT`;
    busy = true; draw();
    const res = await sendTx(ctx, {pallet: "OrderBook", method: "place_offer", args: {netuid, side: side === "buy" ? "Buy" : "Sell", amount: String(amountArg), price: q.guard, stake_to: null, from_hotkey: null, on_limit: "Cancel"}},
      {what, into: resultBox, onInBlock: s => { text = ""; draw(); const n = restingNote(s?.events, netuid); if (n) resultBox.append(n); }});
    busy = false; confirmHigh = false; draw();
    return res;
  }

  const unsubBook = ctx.source.onBook(netuid, b => { book = b; draw(); });
  const onEvt = () => draw();
  for (const e of ["portal:account", "portal:wallet", "portal:markets"]) window.addEventListener(e, onEvt);
  draw();
  return () => { unsubBook(); for (const e of ["portal:account", "portal:wallet", "portal:markets"]) window.removeEventListener(e, onEvt); };
}

