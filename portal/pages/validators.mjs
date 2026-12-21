// Validators: every validator with its standing, like taostats' list. Rows open the validator's
// page; nominating happens on Stake (or from the validator's page).
import {tip, eraStat, h, clear, table, tabs, stat, amount, compact, short, duration} from "../ui.mjs";
import {yearlyRate, formatRate, rateTooHigh, RATE_TOO_HIGH} from "../lib/units.mjs";

export const title = () => "Validators";
export const validatorName = v => v?.name || short(v?.stash ?? "");

export async function render(ctx, view) {
  let info = null, list = "all", sortKey = "rank", sortDir = 1;
  const stats = h("div.stats"), body = h("div.scroll"), tabBox = h("span");
  view.append(
    h("div.page-head", h("div", h("h1", "Validators"), h("p.sub", "The validators that make Silt’s blocks. Stake SILT behind them to share the rewards; people who stake are never slashed.")), tabBox),
    stats, h("section.panel", body),
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Share = this validator’s backing as a part of all active backing. Reward points: blocks made and other work this daily reward round, which decide each validator’s part of the round’s rewards. Network avg. return is the network’s average yearly return after this validator’s commission, not what this validator pays: rewards follow the blocks a validator makes, so a validator with more backing pays less per staked SILT."));

  function draw() {
    if (!info) { clear(body, h("p.empty", "Loading validators…")); return; }
    const active = info.validators.filter(v => v.active);
    const left = info.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null;
    clear(stats, stat("Active validators", `${active.length} of ${info.validatorCount}`), stat("Waiting", String(info.validators.length - active.length)),
      stat("Total staked", compact(info.totalStaked) + " SILT"), eraStat(info.era.index, left, duration));
    clear(tabBox, tabs([["all", `All (${info.validators.length})`], ["active", `Active (${active.length})`], ["waiting", `Waiting (${info.validators.length - active.length})`]], list, v => { list = v; draw(); }, "Show"));
    const rows = info.validators.filter(v => list === "all" || (list === "active") === v.active).map((v, i) => ({...v, rank: i + 1}));
    const rate = v => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission);
    clear(body, table({id: "va", rows, sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); }, empty: "No validators here.",
      rowAttrs: v => ({class: "clickable", on: {click: e => { if (!e.target.closest("a,button")) ctx.go("#validator/" + v.stash); }}}),
      columns: [
        {key: "rank", phone: "hide", label: "#", sort: v => v.rank, cell: v => h("span.sub", String(v.rank))},
        {key: "name", phone: "title", label: "Validator", sort: v => validatorName(v).toLowerCase(), cell: v => [h("a.inline", {href: "#validator/" + v.stash}, h("b", {class: v.name ? "" : "mono"}, validatorName(v))), v.name ? h("div.mono.small.sub", short(v.stash)) : null]},
        {key: "status", label: "Status", cell: v => h("span.chip", {class: v.blocked ? "bad" : v.active ? "ok" : ""}, v.blocked ? "closed to nominations" : v.active ? "active" : "waiting")},
        {key: "share", label: "Share", num: true, sort: v => v.active && info.totalStaked > 0n ? Number(v.backing * 10000n / info.totalStaked) : -1, cell: v => v.active && info.totalStaked > 0n ? (Number(v.backing * 10000n / info.totalStaked) / 100).toFixed(2) + "%" : "—"},
        {key: "backing", label: "Total backing (SILT)", num: true, sort: v => Number(v.backing), cell: v => compact(v.backing)},
        {key: "noms", label: "Stakers", num: true, sort: v => v.active ? v.nominators ?? 0 : null, cell: v => v.active ? (v.nominators ?? 0).toLocaleString("en-US") : h("span.sub", {title: "Counted once the validator is active (from the round’s exposure). Its page lists everyone backing it now."}, "—")},
        {key: "self", label: "Self-stake", num: true, sort: v => Number(v.selfStake), cell: v => compact(v.selfStake)},
        {key: "commission", label: "Commission", num: true, sort: v => v.commission, cell: v => (v.commission * 100).toFixed(v.commission * 100 % 1 ? 1 : 0) + "%"},
        {key: "points", phone: "hide", label: "Reward points", num: true, sort: v => v.points, cell: v => v.points ? v.points.toLocaleString("en-US") : "—"},
        {key: "rate", label: "Network avg. return", num: true, sort: v => rate(v), cell: v => rateTooHigh(rate(v)) ? tip("—", RATE_TOO_HIGH) : h("span.bid", formatRate(rate(v)))},
      ]}));
  }
  draw();
  const load = () => ctx.source.staking().then(x => { info = x; draw(); }).catch(() => {});
  load();
  const timer = setInterval(load, 30_000);
  return () => clearInterval(timer);
}
