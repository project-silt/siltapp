// SILT rich list: the biggest balances, read from the chain's own account records.
import {h, clear, table, stat, amount, compact, accountLink, tip} from "../ui.mjs";
import {explorerTabs} from "./explorer.mjs";

export const title = () => "Rich list";

export async function render(ctx, view) {
  const body = h("div.scroll"), stats = h("div.stats", {style: {marginBottom: "1rem"}});
  view.append(h("div.page-head", h("div", h("h1", "SILT rich list"), h("p.sub", "The accounts holding the most SILT, with each one's share of everything issued."))),
    explorerTabs(ctx, "holders"), stats, h("section.panel", body));
  clear(body, h("p.empty", "Reading every account from the chain…"));
  let data;
  try { data = await ctx.source.richList(); } catch { data = null; }
  if (!data) { clear(body, h("p.empty", "The rich list couldn't be read right now.")); return; }
  const issued = Number(data.issuance ?? 0n), top = n => data.rows.slice(0, n).reduce((a, r) => a + Number(r.total), 0);
  clear(stats, stat("SILT issued", amount(data.issuance, {dp: 0}) + " SILT"), stat("Accounts", data.accounts.toLocaleString("en-US")),
    stat(tip("Top 10 hold", "The share of all issued SILT held by the ten biggest accounts."), issued ? (top(10) / issued * 100).toFixed(1) + "%" : "—"),
    stat("Top 100 hold", issued ? (top(100) / issued * 100).toFixed(1) + "%" : "—"));
  const rows = data.rows.map((r, i) => ({...r, rank: i + 1}));
  clear(body, table({id: "rl", rows, empty: "No accounts.", columns: [
    {key: "rank", label: "#", num: true, sort: r => r.rank, cell: r => r.rank},
    {key: "address", phone: "title", label: "Account", cell: r => accountLink(r.address)},
    {key: "free", label: tip("Free (SILT)", "Spendable now."), num: true, narrow: true, sort: r => Number(r.free), cell: r => amount(r.free, {dp: 2})},
    {key: "locked", label: tip("Locked (SILT)", "Reserved or staked: counted in the total but not spendable."), num: true, narrow: true, sort: r => Number(r.reserved), cell: r => amount(r.reserved, {dp: 2})},
    {key: "total", label: "Total (SILT)", num: true, sort: r => Number(r.total), cell: r => amount(r.total, {dp: 2})},
    {key: "share", label: "Share", num: true, sort: r => Number(r.total), cell: r => issued ? (Number(r.total) / issued * 100).toFixed(2) + "%" : "—"}]}));
}
