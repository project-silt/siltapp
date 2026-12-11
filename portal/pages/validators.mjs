// Validators: every validator with its standing, like taostats' list. Rows open the validator's
// page; nominating happens on Stake (or from the validator's page).
import {h, clear, table, tabs, stat, amount, compact, short, duration} from "../ui.mjs";
import {yearlyRate, formatRate} from "../lib/units.mjs";

export const title = () => "Validators";
export const validatorName = v => v?.name || short(v?.stash ?? "");

export async function render(ctx, view) {
  let info = null, list = "all", sortKey = "rank", sortDir = 1;
  const stats = h("div.stats"), body = h("div.scroll"), tabBox = h("span");
  view.append(
    h("div.page-head", h("div", h("h1", "Validators"), h("p.sub", "The validators that make Silt’s blocks. Nominate them with SILT to share the rewards; nominators are never slashed.")), tabBox),
    stats, h("section.panel", body),
    h("p.small.sub", {style: {marginTop: ".6rem"}}, "Share = this validator’s backing as a part of all active backing. Era points: blocks made and other work this era, which decide each validator’s part of the era’s rewards. Yearly return is a simple rate at today’s numbers, after commission."));

  function draw() {
    if (!info) { clear(body, h("p.empty", "Loading validators…")); return; }
    const active = info.validators.filter(v => v.active);
    const left = info.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null;
    clear(stats, stat("Active validators", `${active.length} of ${info.validatorCount}`), stat("Waiting", String(info.validators.length - active.length)),
      stat("Total staked", compact(info.totalStaked) + " SILT"), stat("Era", info.era.index + (left !== null ? " · " + duration(left) + " left" : "")));
    clear(tabBox, tabs([["all", `All (${info.validators.length})`], ["active", `Active (${active.length})`], ["waiting", `Waiting (${info.validators.length - active.length})`]], list, v => { list = v; draw(); }, "Show"));
    const rows = info.validators.filter(v => list === "all" || (list === "active") === v.active).map((v, i) => ({...v, rank: i + 1}));
    const rate = v => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission);
    clear(body, table({rows, sortKey, sortDir, onSort: (k, d) => { sortKey = k; sortDir = d; draw(); }, empty: "No validators here.",
      rowAttrs: v => ({class: "clickable", on: {click: e => { if (!e.target.closest("a,button")) ctx.go("#validator/" + v.stash); }}}),
      columns: [
        {key: "rank", label: "#", sort: v => v.rank, cell: v => h("span.sub", String(v.rank))},
        {key: "name", label: "Validator", sort: v => validatorName(v).toLowerCase(), cell: v => [h("a.inline", {href: "#validator/" + v.stash}, h("b", {class: v.name ? "" : "mono"}, validatorName(v))), v.name ? h("div.mono.small.sub", short(v.stash)) : null]},
        {key: "status", label: "Status", cell: v => h("span.chip", {class: v.blocked ? "bad" : v.active ? "ok" : ""}, v.blocked ? "closed to nominations" : v.active ? "active" : "waiting")},
        {key: "share", label: "Share", num: true, sort: v => v.active && info.totalStaked > 0n ? Number(v.backing * 10000n / info.totalStaked) : -1, cell: v => v.active && info.totalStaked > 0n ? (Number(v.backing * 10000n / info.totalStaked) / 100).toFixed(2) + "%" : "—"},
        {key: "backing", label: "Total backing (SILT)", num: true, sort: v => Number(v.backing), cell: v => compact(v.backing)},
        {key: "self", label: "Self-stake", num: true, sort: v => Number(v.selfStake), cell: v => compact(v.selfStake)},
        {key: "commission", label: "Commission", num: true, sort: v => v.commission, cell: v => (v.commission * 100).toFixed(v.commission * 100 % 1 ? 1 : 0) + "%"},
        {key: "points", label: "Era points", num: true, sort: v => v.points, cell: v => v.points ? v.points.toLocaleString("en-US") : "—"},
        {key: "rate", label: "Yearly return", num: true, sort: v => rate(v), cell: v => h("span.bid", formatRate(rate(v)))},
        {key: "go", label: "", cell: v => h("a.button.small", {href: "#validator/" + v.stash}, "View")},
      ]}));
  }
  draw();
  const load = () => ctx.source.staking().then(x => { info = x; draw(); }).catch(() => {});
  load();
  const timer = setInterval(load, 30_000);
  return () => clearInterval(timer);
}
