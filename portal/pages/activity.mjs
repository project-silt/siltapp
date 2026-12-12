// E8 · Activity: the connected account's transactions with block and finality status.
// Rows come from the indexer; transactions sent from this page appear at once from the wallet's
// status and are replaced by the indexer's row when it has them.
import {h, clear, tabs, table, amount} from "../ui.mjs";
import {explain} from "../wallet.mjs";

export const title = () => "Activity";

const KINDS = {all: () => true, trades: k => /swap|buy|sell/i.test(k), orders: k => /order/i.test(k), received: k => /received/i.test(k), staking: k => /stake|nominat|reward|unstake/i.test(k), subnets: k => /subnet/i.test(k)};
const LABEL = {"awaiting-approval": "waiting for approval", submitted: "submitted", "in-block": "in a block · confirming", final: "confirmed", failed: "failed", rejected: "not sent", dropped: "dropped"};

export async function render(ctx, view) {
  let filter = "all", rows = null, head = ctx.source.head();
  const tabBox = h("span"), body = h("div.scroll");
  view.append(h("div.page-head", h("div", h("h1", "Activity"), h("p.sub", "Transactions signed by this account, newest first.")), tabBox), h("section.panel", body));

  async function load() {
    const a = ctx.wallet.state.address;
    rows = a ? await ctx.source.activity(a) : null;
    draw();
  }
  function draw() {
    clear(tabBox, tabs([["all", "All"], ["trades", "Trades"], ["orders", "Orders"], ["received", "Received"], ["staking", "Staking"], ["subnets", "Subnets"]], filter, v => { filter = v; draw(); }, "Filter activity"));
    if (ctx.wallet.state.status !== "connected") { clear(body, h("p.empty", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to see your activity.")); return; }
    const known = new Set((rows ?? []).map(r => r.hash));
    const local = ctx.pending.filter(p => !p.txHash || !known.has(p.txHash)).map(p => ({kind: "Sent from this page", summary: p.what + (p.error ? " · " + explain(p.error) : ""), fee: p.fee ?? null, block: p.block, status: p.status, hash: p.txHash, local: true}));
    const all = [...local, ...(rows ?? [])].map(r => ({...r, status: r.status === "in-block" && r.block && r.block <= head.finalized ? "final" : r.status}));
    clear(body, rows === null && !local.length ? h("p.empty", ctx.source.indexer ? "Loading…" : "Account history appears when the indexer is running. Transactions you send from this page show here right away.") :
      table({id: "ac", rows: all.filter(r => r.local || KINDS[filter](r.kind)), empty: "Nothing here yet.", columns: [
        {key: "kind", phone: "title", label: "What", cell: r => h("b", r.kind)},
        {key: "summary", label: "Details", cell: r => h("span", {style: {whiteSpace: "normal"}}, r.summary)},
        {key: "fee", label: "Fee (SILT)", num: true, cell: r => r.fee === null || r.fee === undefined ? "—" : amount(r.fee)},
        {key: "block", label: "Block", num: true, cell: r => r.block ? r.block.toLocaleString("en-US") : "—"},
        {key: "status", label: "Status", cell: r => h("span.chip", {class: r.status === "final" ? "ok" : /failed|dropped|rejected/.test(r.status) ? "warn" : ""}, LABEL[r.status] ?? r.status)},
        {key: "hash", label: "", cell: r => r.hash ? h("a.inline.small.mono", {href: "#tx/" + r.hash, title: r.hash}, r.hash.slice(0, 6) + "…" + r.hash.slice(-4)) : ""},
      ]}));
  }
  let lastLoad = 0;
  // A transaction sent from this page that is final but not yet in the indexer's rows: ask again on
  // each new block until it is. (Not only when finality moves: finality moves in jumps, and the
  // indexer reads a newly final block a moment after the page hears of it.)
  const waiting = () => { const known = new Set((rows ?? []).map(r => r.hash)); return ctx.pending.some(p => p.txHash && p.block && p.block <= head.finalized && !known.has(p.txHash)); };
  const onHead = h2 => {
    const was = head.finalized; head = h2;
    if (h2.finalized !== was) draw();
    if (ctx.source.indexer && rows && waiting() && Date.now() - lastLoad > 3000) { lastLoad = Date.now(); load(); }
  };
  const unsubHead = ctx.source.onHead(onHead);
  const onAccount = () => { if (Date.now() - lastLoad > 3000) { lastLoad = Date.now(); load(); } };
  for (const e of ["portal:account", "portal:wallet"]) window.addEventListener(e, onAccount);
  window.addEventListener("portal:pending", draw);
  draw(); load();
  return () => { unsubHead(); for (const e of ["portal:account", "portal:wallet"]) window.removeEventListener(e, onAccount); window.removeEventListener("portal:pending", draw); };
}
