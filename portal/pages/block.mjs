// One block: its place in the chain, then its transactions in plain words and its events.
import {h, clear, table, amount, ago, utc, blockLink, txLink, accountLink, copyButton, tabs, valueText} from "../ui.mjs";

export const title = ([id] = []) => "Block " + (/^\d+$/.test(id ?? "") ? "#" + Number(id).toLocaleString("en-US") : "");

export async function render(ctx, view, [id]) {
  const ref = /^\d+$/.test(id ?? "") ? Number(id) : /^0x[0-9a-f]{64}$/i.test(id ?? "") ? id.toLowerCase() : null;
  if (ref === null) { view.append(h("section.panel", h("h1", "Block"), h("p", "That isn’t a block number or block hash."))); return; }
  let b, head = ctx.source.head(), tab = "tx";
  const top = h("div"), body = h("section.panel");
  view.append(top, body);
  clear(top, h("p.empty", "Loading block…"));
  try { b = await ctx.source.block(ref); } catch (e) { clear(top, h("section.panel.error", "Couldn’t read this block: " + e.message)); return; }
  if (!b) {
    clear(top, h("section.panel", h("h1", "Block " + (typeof ref === "number" ? "#" + ref.toLocaleString("en-US") : "")),
      h("p", typeof ref === "number" && ref > head.best ? `Not made yet: the chain is at block ${head.best.toLocaleString("en-US")}. Blocks come every ~3 s.` : "No block with that number or hash on this chain.")));
    return;
  }
  const field = (k, v) => h("div.kv", h("dt", k), h("dd", v));
  function draw() {
    const final = b.height <= head.finalized;
    clear(top,
      h("div.page-head", h("div", h("h1", "Block #" + b.height.toLocaleString("en-US")), h("p.sub", utc(b.time) + " · " + ago(b.time))),
        h("div.row", b.height > 0 ? h("a.button", {href: "#block/" + (b.height - 1)}, "← Previous") : null, b.height < head.best ? h("a.button", {href: "#block/" + (b.height + 1)}, "Next →") : null)),
      h("section.panel", h("dl.kvs",
        field("Status", h("span.chip", {class: final ? "ok" : ""}, final ? "Confirmed: can’t be undone" : `Not yet confirmed · about ${Math.max(1, b.height - head.finalized)} blocks to go`)),
        field("Hash", h("span", h("span.mono.small.break", b.hash), " ", copyButton(b.hash))),
        field("Parent", b.height > 0 ? h("span", blockLink(b.height - 1), " ", h("span.mono.small.sub", b.parentHash.slice(0, 10) + "…")) : "—"),
        field("Transactions", `${b.signed} signed · ${b.extrinsics.length - b.signed} by the chain itself`),
        field("Events", String(b.events.length)))));
    const tabBox = tabs([["tx", `Transactions (${b.extrinsics.length})`], ["ev", `Events (${b.events.length})`]], tab, v => { tab = v; draw(); }, "Show");
    clear(body, h("div.panel-head", tabBox), h("div.scroll", tab === "tx"
      ? table({id: "bx", rows: b.extrinsics, columns: [
        {key: "id", label: "ID", cell: x => h("span.mono.small", x.id)},
        {key: "hash", label: "Hash", cell: x => txLink(x.hash)},
        {key: "what", label: "What", cell: x => h("span", {style: {whiteSpace: "normal"}}, h("b", x.kind), " ", h("span.sub", x.summary))},
        {key: "from", label: "From", cell: x => x.signer ? accountLink(x.signer) : h("span.sub.small", "the chain")},
        {key: "fee", label: "Fee (SILT)", num: true, cell: x => x.fee === null ? "—" : amount(x.fee)},
        {key: "ok", label: "Result", cell: x => h("span.chip", {class: !x.ok ? "bad" : x.partial ? "warn" : "ok", title: x.partial ? x.partial.failed + " of " + x.partial.total + " steps failed" : x.error ?? ""}, !x.ok ? "failed: " + x.error : x.partial ? "partly failed" : "ok")},
      ]})
      : table({id: "be", rows: b.events, columns: [
        {key: "i", label: "#", cell: e => String(e.i)},
        {key: "x", label: "Transaction", cell: e => e.extrinsic === null ? h("span.sub.small", "block") : h("a.inline.mono.small", {href: "#tx/" + b.extrinsics[e.extrinsic]?.hash}, `${b.height}-${e.extrinsic}`)},
        {key: "name", label: "Event", cell: e => h("b", e.pallet + "." + e.name)},
        {key: "data", label: "Details", cell: e => h("span.mono.small.sub.break", valueText(e.data))},
      ]})));
  }
  draw();
  const unsub = ctx.source.onHead(x => { const was = head.finalized; head = x; if ((was < b.height) !== (x.finalized < b.height) || b.height === head.best - 1) draw(); });
  return unsub;
}
