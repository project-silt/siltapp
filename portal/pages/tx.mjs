// One transaction: who sent it, what it did in plain words, its fee and result, the call and events.
import {h, clear, table, amount, ago, utc, blockLink, accountLink, copyButton, valueText} from "../ui.mjs";

export const title = () => "Transaction";

export async function render(ctx, view, [hash]) {
  hash = (hash ?? "").toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(hash)) { view.append(h("section.panel", h("h1", "Transaction"), h("p", "A transaction hash is 0x followed by 64 hex digits."))); return; }
  const box = h("div"); view.append(box);
  clear(box, h("p.empty", "Looking for the transaction…"));
  // Where it is: the indexer knows every signed transaction; recent blocks are checked too, so a
  // transaction from the last few seconds shows before the indexer has it.
  let where = await ctx.source.tx?.(hash).catch(() => null), b = null, x = null;
  if (where) { b = await ctx.source.block(where.block); x = b?.extrinsics.find(e => e.hash === hash) ?? null; }
  if (!x) for (const rb of await ctx.source.blocks(30).catch(() => [])) { const f = rb.extrinsics.find(e => e.hash === hash); if (f) { b = rb; x = f; break; } }
  if (!x) {
    clear(box, h("section.panel", h("h1", "Transaction"), h("p.mono.small.break", hash),
      h("p", ctx.source.indexer ? "Not found. A transaction shows here once it’s in a block; if it was just sent, wait a few seconds and reload. Transactions the chain makes itself (like the block time) are found from their block." : "Not in the latest blocks. Older transactions need the indexer, which isn’t running for this network.")));
    return;
  }
  let head = ctx.source.head();
  const field = (k, v) => h("div.kv", h("dt", k), h("dd", v));
  const evs = b.events.filter(e => e.extrinsic === x.idx);
  function draw() {
    const final = b.height <= head.finalized;
    clear(box,
      h("div.page-head", h("div", h("h1", x.kind), h("p.sub", x.summary))),
      h("section.panel", h("dl.kvs",
        field("Result", h("span.chip", {class: x.ok ? "ok" : "bad"}, x.ok ? "succeeded" : "failed: " + x.error)),
        field("Status", h("span.chip", {class: final ? "ok" : ""}, final ? "Confirmed: can’t be undone" : "In a block, not yet confirmed")),
        field("Hash", h("span", h("span.mono.small.break", x.hash), " ", copyButton(x.hash))),
        field("Block", h("span", blockLink(b.height), h("span.sub", ` · transaction ${x.id} · ${utc(b.time)} (${ago(b.time)})`))),
        field("From", x.signer ? h("span", accountLink(x.signer, x.signer), " ", copyButton(x.signer)) : "the chain itself"),
        field("Fee", x.fee === null ? "—" : amount(x.fee) + " SILT"),
        field("Call", h("span.mono.small", `${x.pallet}.${x.method}`)))),
      h("section.panel", {style: {marginTop: "1rem"}}, h("h2", "Arguments"), h("pre.args", valueText(x.args, 6000, true))),
      h("section.panel", {style: {marginTop: "1rem"}}, h("h2", `Events (${evs.length})`), h("div.scroll", table({id: "te", rows: evs, columns: [
        {key: "name", label: "Event", cell: e => h("b", e.pallet + "." + e.name)},
        {key: "data", label: "Details", cell: e => h("span.mono.small.sub.break", valueText(e.data, 400))},
      ]}))));
  }
  draw();
  return ctx.source.onHead(nh => { const flip = (head.finalized < b.height) !== (nh.finalized < b.height); head = nh; if (flip) draw(); });
}
