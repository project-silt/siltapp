// E8 · Portfolio: balances (SILT and alpha, free / staked / in orders), value in SILT, open orders,
// staking. "#portfolio/<address>" shows any address read-only, with no wallet.
import {hashQuery, setHashQuery, addressView, addressField, when, h, clear, table, stat, amount, compact, subnetName, price, short, sendTx, orderLeft, copyButton, txLink, blockLink, ago} from "../ui.mjs";
import {siltFor, parseAmount, formatAmount} from "../lib/units.mjs";
import {readAddress} from "../lib/address.mjs";

export const title = () => location.hash.startsWith("#account") ? "Account" : "Portfolio";

export async function render(ctx, view, [address]) {
  if (address?.startsWith("silt_")) {
    // A pasted silt_ is converted; one that doesn't read is refused with the reason and never shown or queried (W7).
    const r = readAddress(address);
    if (!r.ok) { view.append(h("section.panel", h("p.bad", r.message))); return; }
    address = r.account;
  }
  let viewed = address ?? null, acct = null, unsub = null, staking = null, alphaAction = null;
  const head = h("div.page-head"), stats = h("div.stats"), balances = h("section.panel"), lower = h("div.grid.cols-2", {style: {marginTop: "1rem"}});
  const history = h("section.panel", {style: {marginTop: "1rem"}});
  let historyRows = null, historyFor = null;
  view.append(head, stats, balances, lower, history);
  const headTitle = h("div");
  head.append(headTitle, h("form.row", {on: {submit: e => { e.preventDefault(); const r = readAddress(e.target.elements.addr.value); if (r.ok) ctx.go("#portfolio/" + r.account); else { e.target.elements.addr.setCustomValidity(r.message); e.target.reportValidity(); } }}},
    h("input", {name: "addr", placeholder: "View any Silt address…", "aria-label": "Silt address to view", spellcheck: "false", on: {input: e => e.target.setCustomValidity("")}}), h("button", {type: "submit"}, "View")));

  const who = () => viewed ?? ctx.wallet.state.address;
  const readOnly = () => !!viewed && viewed !== ctx.wallet.state.address;

  function watch() {
    unsub?.(); unsub = null; acct = null;
    const a = who();
    if (a) unsub = ctx.source.onAccount(a, x => { acct = x; draw(); });
    loadHistory();
    draw();
  }

  // An account made before Silt v2 says so, in plain words, on its own page only.
  function olderNote(a) {
    const p = h("p.small.sub", {hidden: true}, "This is an older account type; it works normally.");
    if (/^5/.test(a)) Promise.resolve(ctx.source.addressInfo?.([a])).then(m => { if (m?.get(a)?.v1) p.hidden = false; }).catch(() => {});
    return p;
  }
  function draw() {
    const a = who();
    clear(headTitle, h("h1", readOnly() || location.hash.startsWith("#account") ? "Account" : "Portfolio"),
      a ? h("p.sub.small", addressView(a, {full: true, link: false}), readOnly() ? h("span.chip", {style: {marginLeft: ".5rem"}}, "read-only") : null) : null,
      a ? olderNote(a) : null);
    if (!a) {
      clear(stats); clear(lower);
      clear(balances, h("div.empty", h("p", "Connect Silt Wallet to see your balances, orders and stake, or view any address read-only."),
        h("p", {style: {marginTop: ".7rem"}}, h("button.primary", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"))));
      return;
    }
    if (!acct) { clear(balances, h("p.empty", "Loading balances…")); return; }
    const inOrdersSilt = acct.offers.filter(o => o.side === "Buy").reduce((s, o) => s + o.amount, 0n);
    const rows = [{netuid: 0, unit: "SILT", free: acct.free, staked: acct.staking.bonded, inOrders: inOrdersSilt, value: acct.free + acct.staking.bonded + inOrdersSilt, price: null}];
    let alphaValue = 0n;
    for (const x of acct.alpha) {
      const m = ctx.marketOf(x.netuid) ?? {netuid: x.netuid, glyph: ""};
      const total = x.free + x.staked + (x.inOrders ?? 0n);
      const value = m.last ? siltFor(total, m.last) : null;
      if (value) alphaValue += value;
      rows.push({netuid: x.netuid, m, unit: subnetName(m), free: x.free, staked: x.staked, inOrders: x.inOrders ?? 0n, value, price: m.last, stakes: x.stakes});
    }
    clear(stats, stat("Total value", compact(rows[0].value + alphaValue) + " SILT"), stat("Free SILT", amount(acct.free, {dp: 2})),
      stat("Staked SILT", amount(acct.staking.bonded, {dp: 2})), stat("Subnet token value", compact(alphaValue) + " SILT"));
    clear(balances, h("h2", "Balances"), acct.stakeUnread ? h("p.small.warn", "Your staked subnet tokens couldn’t be read just now, so stakes and the total value are incomplete. Nothing has been unstaked; reload to try again.") : null, h("div.scroll", table({rows, columns: [
      {key: "asset", phone: "title", label: "Asset", cell: r => r.netuid ? h("span.subnet", h("span.glyph", r.m.glyph || "·"), h("b", r.unit), h("span.sub.small", r.m.ticker ? "SN" + r.netuid : "")) : h("span.subnet", h("span.glyph", "S"), h("b", "SILT"))},
      {key: "free", label: "Free", num: true, cell: r => amount(r.free)},
      {key: "staked", label: "Staked", num: true, cell: r => r.netuid !== 0 && acct.stakeUnread ? h("span.warn", {title: "Your staked subnet tokens could not be read just now. It has not gone anywhere; reload to try again."}, "couldn’t be read") : amount(r.staked)},
      {key: "orders", label: "In open orders", num: true, cell: r => amount(r.inOrders)},
      {key: "price", label: "Price (SILT)", num: true, cell: r => r.netuid ? price(r.price) : "1"},
      {key: "value", label: "Value (SILT)", num: true, cell: r => r.value === null ? h("span.sub", "no price") : amount(r.value, {dp: 2})},
      {key: "act", label: "", cell: r => readOnly() ? null : r.netuid === 0 ? h("a.button.small", {href: "#stake"}, "Stake")
        : [h("a.button.small", {href: "#trade/" + r.netuid}, "Trade"), " ", r.free > 0n ? h("button.small", {type: "button", on: {click: () => { alphaAction = {kind: "stake", r}; drawLower(true); }}}, "Stake") : null,
           " ", r.staked > 0n ? h("button.small", {type: "button", on: {click: () => { alphaAction = {kind: "unstake", r}; drawLower(true); }}}, "Unstake") : null]},
    ]})), acct.free < 50_000_000n && !readOnly() ? h("p.banner.warn", {style: {marginTop: ".6rem"}}, "Keep a little SILT for fees: fees are paid in SILT only.") : null,
    h("p.small.sub", {style: {marginTop: ".5rem"}}, "Values use each pair’s last traded price. A subnet token that has never traded shows “no price” and adds nothing to the total."));
    // "#portfolio?stake=<netuid>:<hotkey>" (the Stake button on a subnet's validators) opens the stake form for that validator.
    const wanted = hashQuery().get("stake");
    if (wanted && !readOnly()) {
      const [nu, hk] = wanted.split(":"), netuid = Number(nu), m = ctx.marketOf(netuid);
      if (netuid && m) alphaAction = {kind: "stake", hotkey: hk, r: rows.find(x => x.netuid === netuid) ?? {netuid, m, unit: subnetName(m), free: 0n, staked: 0n, inOrders: 0n, value: null, price: m.last, stakes: []}};
      setHashQuery({stake: null});
    }
    drawLower(!!alphaAction);
  }

  function drawLower(force = false) {
    if (!acct) return;
    if (!force && alphaAction && lower.contains(document.activeElement)) return; // don't wipe a form being filled
    const orders = h("section.panel", h("div.row.between", h("h2", `Open orders (${acct.offers.length})`), h("a.inline.small", {href: "#trade/" + (acct.offers[0]?.netuid ?? "") + "/advanced"}, "Trade advanced →")),
      table({rows: acct.offers, empty: "No open orders.", columns: [
        {key: "pair", phone: "title", label: "Pair", cell: o => subnetName(ctx.marketOf(o.netuid) ?? {netuid: o.netuid})},
        {key: "side", label: "Side", cell: o => h("span", {class: o.side === "Buy" ? "bid" : "ask"}, o.side)},
        {key: "price", label: "Price", num: true, cell: o => price(o.price)},
        {key: "left", label: "Left", num: true, cell: o => orderLeft(ctx, o)},
        {key: "x", label: "", cell: o => readOnly() ? null : h("button.small", {type: "button", on: {click: () => sendTx(ctx, {pallet: "OrderBook", method: "cancel_offer", args: {offer_id: String(o.id)}}, {what: `Cancel ${o.side.toLowerCase()} order #${o.id}`})}}, "Cancel")},
      ]}));
    const s = acct.staking;
    const stakeCard = h("section.panel", h("h2", "Staking"), h("dl.quote",
      h("div", h("dt", "Staked"), h("dd", amount(s.bonded) + " SILT")),
      h("div", h("dt", "Nominating"), h("dd", s.nominations.length ? s.nominations.flatMap((x, i) => [i ? ", " : null, h("a.inline", {href: "#validator/" + x}, staking?.validators.find(v => v.stash === x)?.name || short(x))]) : "nobody")),
      h("div", h("dt", "Last daily reward"), h("dd", s.rewards?.length ? h("span.bid", "+" + amount(s.rewards[0].reward) + " SILT") : "—"))),
      readOnly() ? null : h("a.inline.small", {href: "#stake"}, "Manage staking →"));
    clear(lower, alphaAction ? alphaForm() : null, orders, stakeCard);
  }

  // Stake or unstake alpha with a subnet validator.
  function alphaForm() {
    const {kind, r} = alphaAction;
    const amountInput = h("input", {inputmode: "decimal", placeholder: "0", "aria-label": "Amount"});
    const stakes = r.stakes ?? [];
    // Staking alpha is not a send (the stake stays the account's and can be unstaked), so the field
    // checks the address and marks a known one, without the stop screen.
    const field = kind === "unstake" && stakes.length ? null
      : addressField({label: "Validator’s Silt address", stopScreen: false, value: alphaAction.hotkey ?? stakes[0]?.hotkey ?? "", mock: ctx.source.kind === "mock"});
    const hotkeyInput = field ? field.input
      : h("select", {"aria-label": "Validator’s Silt address"}, stakes.map(s => h("option", {value: s.hotkey}, short(s.hotkey) + " · " + amount(s.amount))));
    const max = kind === "stake" ? r.free : r.staked;
    return h("section.panel", {style: {gridColumn: "1 / -1"}}, h("div.row.between", h("h2", `${kind === "stake" ? "Stake" : "Unstake"} ${r.unit}`), h("button.small", {type: "button", on: {click: () => { alphaAction = null; drawLower(true); }}}, "Close")),
      h("div.row.wrap", {style: {marginTop: ".6rem"}},
        h("label.field.grow", h("span", "Amount (up to " + amount(max) + ")"), amountInput),
        h("label.field.grow", h("span", "Validator’s Silt address"), field ? field.el : hotkeyInput),
        h("button.primary", {type: "button", style: {alignSelf: "end"}, on: {click: async () => {
          const v = parseAmount(amountInput.value);
          if (!v || v > max) { amountInput.setCustomValidity("Enter up to " + formatAmount(max)); amountInput.reportValidity(); return; }
          const st = field?.value();
          if (field && !st.ok) { hotkeyInput.setCustomValidity(st.message ?? "Enter the validator’s Silt address."); hotkeyInput.reportValidity(); hotkeyInput.addEventListener("input", () => hotkeyInput.setCustomValidity(""), {once: true}); return; }
          const res = await sendTx(ctx, {pallet: "SubtensorModule", method: kind + "_alpha", args: {hotkey: field ? st.account : hotkeyInput.value, netuid: r.netuid, amount: String(v)}}, {what: `${kind === "stake" ? "Stake" : "Unstake"} ${amount(v)} ${r.unit}`});
          if (res.status === "in-block" || res.status === "final") { alphaAction = null; drawLower(true); }
        }}}, kind === "stake" ? "Stake" : "Unstake")),
      kind === "stake" && max === 0n ? h("p.banner.warn", {style: {marginTop: ".6rem"}}, `You hold no free ${r.unit} to stake. `, h("a.inline", {href: "#trade/" + r.netuid}, `Swap SILT for ${r.unit} first`), ".") : null,
      h("p.small.sub", {style: {marginTop: ".4rem"}}, "staked subnet tokens earns dividends from that subnet’s validator; free subnet tokens earns nothing. Unstaking is instant."));
  }

  // The account's history from the indexer: every transaction it signed, fills of its orders, rewards.
  async function loadHistory() {
    const a = who(); historyFor = a; historyRows = null; drawHistory();
    if (!a) return;
    const rows = await ctx.source.activity(a).catch(() => null);
    if (historyFor === a) { historyRows = rows; drawHistory(); }
  }
  function drawHistory() {
    if (!who()) { clear(history); history.hidden = true; return; }
    history.hidden = false;
    clear(history, h("div.row.between", h("h2", "History"), readOnly() ? null : h("a.inline.small", {href: "#activity"}, "All activity →")),
      historyRows === null ? h("p.empty", ctx.source.indexer ? "Loading history…" : "History appears when the indexer is running.")
        : h("div.scroll", table({id: "ph", rows: historyRows, empty: "No transactions yet.", columns: [
          {key: "kind", phone: "title", label: "What", cell: r => h("b", r.kind)},
          {key: "summary", label: "Details", cell: r => h("span", {style: {whiteSpace: "normal"}}, r.summary)},
          {key: "block", label: "Block", num: true, cell: r => r.block ? blockLink(r.block) : "—"},
          {key: "age", label: "Age", cell: r => when(r.time)},
          {key: "hash", label: "", cell: r => r.hash ? txLink(r.hash) : ""},
        ]})));
  }

  const onWallet = () => { if (!viewed) watch(); else draw(); };
  window.addEventListener("portal:wallet", onWallet);
  window.addEventListener("portal:markets", draw);
  watch();
  ctx.source.staking().then(s => { staking = s; drawLower(); }).catch(() => {});
  return () => { unsub?.(); window.removeEventListener("portal:wallet", onWallet); window.removeEventListener("portal:markets", draw); };
}
