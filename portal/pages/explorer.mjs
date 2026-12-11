// Explorer overview: the chain live. Newest blocks and newest transactions, a few network figures,
// and the search box. Every number, hash and address links to its own page.
import {tabs, when, h, clear, table, stat, amount, ago, blockLink, txLink, accountLink} from "../ui.mjs";
import {resolve} from "../search.mjs";

export const title = () => "Explorer";

// The Explorer's own sections: the live chain, who holds SILT, and network-wide charts and the staking calculator.
export const explorerTabs = (ctx, current) => h("div", {style: {margin: "0 0 1rem"}},
  tabs([["explorer", "Overview"], ["holders", "Rich list"], ["network", "Network"]], current, v => ctx.go("#" + v), "Explorer sections"));

export function searchForm(ctx, {big = false} = {}) {
  const msg = h("p.small.sub.search-msg", {role: "status"});
  const input = h("input", {type: "search", name: "q", placeholder: big ? "Block number, transaction or block hash, address, subnet or validator" : "Search block, tx, address, subnet…", "aria-label": "Search the chain", spellcheck: "false", autocomplete: "off"});
  return h("form.search" + (big ? ".big" : ""), {role: "search", on: {submit: async e => {
    e.preventDefault(); msg.textContent = "Looking…";
    const r = await resolve(input.value, ctx);
    if (r.to) { msg.textContent = ""; input.value = ""; ctx.go(r.to); } else msg.textContent = r.reason;
  }}}, input, h("button.primary", {type: "submit"}, "Search"), msg);
}

export async function render(ctx, view) {
  let blocks = null, head = ctx.source.head(), issuance = null, staking = null;
  const stats = h("div.stats"), blocksBox = h("div.scroll"), txBox = h("div.scroll");
  view.append(
    h("div.page-head", h("div", h("h1", "Explorer"), h("p.sub", "Blocks, transactions and accounts on " + (ctx.source.label ?? "Silt v2") + ", live."))),
    explorerTabs(ctx, "explorer"),
    searchForm(ctx, {big: true}),
    stats,
    h("div.grid.cols-2", {style: {marginTop: "1rem"}},
      h("section.panel", h("div.panel-head", h("h2", "Latest blocks"), h("span.small.sub", "new block every ~" + Math.round((ctx.source.blockMs ?? 3000) / 1000) + " s")), blocksBox),
      h("section.panel", h("div.panel-head", h("h2", "Latest transactions"), h("span.small.sub", "signed by accounts")), txBox)),
    ...(ctx.pick.network?.label === "Silt v2" ? [h("p.small.sub", {style: {marginTop: ".8rem"}}, "Mining-era history (before block 400,001): ", h("a.inline", {href: "../#explorer"}, "Silt v1 explorer"))] : []));

  function draw() {
    clear(stats,
      stat("Latest block", head.best ? h("span", blockLink(head.best)) : "—"),
      stat("Finalized", head.finalized ? h("span", blockLink(head.finalized)) : "—"),
      stat("SILT issued", issuance === null ? "—" : amount(issuance, {dp: 0}) + " SILT"),
      stat("Staked", staking ? amount(staking.totalStaked, {dp: 0}) + " SILT" : "—"));
    if (!blocks) { clear(blocksBox, h("p.empty", "Loading blocks…")); clear(txBox, h("p.empty", "Loading transactions…")); return; }
    clear(blocksBox, table({rows: blocks, empty: "No blocks yet.", columns: [
      {key: "height", phone: "title", label: "Block", cell: b => blockLink(b.height)},
      {key: "age", label: "Age", cell: b => when(b.time)},
      {key: "tx", label: "Transactions", num: true, cell: b => String(b.signed)},
      {key: "ev", label: "Events", num: true, cell: b => String(b.events.length)},
      {key: "status", label: "", cell: b => h("span.chip", {class: b.height <= head.finalized ? "ok" : ""}, b.height <= head.finalized ? "final" : "new")},
    ]}));
    const txs = blocks.flatMap(b => b.extrinsics.filter(x => x.signer).map(x => ({...x, block: b.height, time: b.time}))).slice(0, 20);
    clear(txBox, table({rows: txs, empty: "No signed transactions in the latest blocks.", columns: [
      {key: "hash", phone: "title", label: "Transaction", cell: x => txLink(x.hash)},
      {key: "what", label: "What", cell: x => h("span", {style: {whiteSpace: "normal"}}, h("b", x.kind), " ", h("span.sub", x.summary))},
      {key: "from", label: "From", cell: x => accountLink(x.signer)},
      {key: "ok", label: "", cell: x => h("span.chip", {class: x.ok ? "ok" : "bad", title: x.error ?? ""}, x.ok ? "ok" : "failed")},
    ]}));
  }
  draw();
  ctx.source.totalIssuance?.().then(v => { issuance = v; draw(); }).catch(() => {});
  ctx.source.staking?.().then(v => { staking = v; draw(); }).catch(() => {});
  const unsubHead = ctx.source.onHead(x => { head = x; });
  const unsubBlocks = ctx.source.onBlocks((bs) => { blocks = bs; draw(); }, 15);
  return () => { unsubHead(); unsubBlocks(); };
}
