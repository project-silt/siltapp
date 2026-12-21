// Network charts (supply, total staked, staking return, transactions and active accounts per day) and
// a staking calculator. History comes from the indexer; "now" figures come straight from the chain.
import {h, clear, stat, amount, compact, tip, tabs} from "../ui.mjs";
import {explorerTabs} from "./explorer.mjs";

export const title = () => "Network";

const G = 1_000_000_000;
const day = d => new Date(d * 86_400_000).toISOString().slice(5, 10);
const svgEl = (tag, attrs = {}, ...kids) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };

/** A line or bar chart. points: [{x (label), y (number), tip (hover text)}]. Labels are HTML so they don't stretch. */
export function chart(points, {bars = false, fmt = v => compact(BigInt(Math.round(v * G)))} = {}) {
  if (points.length < 2) return h("p.empty", "Not enough history yet. The chart fills in as the indexer records the chain.");
  const W = 600, H = 180, ys = points.map(p => p.y), lo = bars ? 0 : Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const sx = i => points.length === 1 ? 0 : i / (points.length - 1) * W, sy = y => H - 8 - (y - lo) / span * (H - 16);
  const svg = svgEl("svg", {viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "netchart", role: "img"});
  if (bars) { const bw = W / points.length; points.forEach((p, i) => svg.append(svgEl("rect", {x: (i * bw + bw * 0.12).toFixed(1), y: sy(p.y).toFixed(1), width: (bw * 0.76).toFixed(1), height: (H - 8 - sy(p.y)).toFixed(1), class: "bar"}, svgEl("title", {}, p.tip)))); }
  else {
    const d = points.map((p, i) => (i ? "L" : "M") + sx(i).toFixed(1) + " " + sy(p.y).toFixed(1)).join(" ");
    svg.append(svgEl("path", {d: d + ` L${W} ${H} L0 ${H} Z`, class: "area"}), svgEl("path", {d, class: "line"}));
    const step = Math.max(1, Math.floor(points.length / 60));
    points.forEach((p, i) => { if (i % step === 0) svg.append(svgEl("rect", {x: Math.max(0, sx(i) - W / points.length * step / 2).toFixed(1), y: 0, width: (W / points.length * step).toFixed(1), height: H, fill: "transparent"}, svgEl("title", {}, p.tip))); });
  }
  return h("div.netchart-wrap", h("div.netchart-y", h("span", fmt(hi)), h("span", fmt(lo))), svg, h("div.netchart-x", h("span", points[0].x), h("span", points.at(-1).x)));
}

export async function render(ctx, view) {
  const info = h("div.stats", {style: {marginBottom: "1rem"}}), charts = h("div.grid.cols-2"), calc = h("section.panel", {style: {marginTop: "1rem"}});
  view.append(h("div.page-head", h("div", h("h1", "Network"), h("p.sub", "How Silt is growing: supply, staking, and how busy it is."))), explorerTabs(ctx, "network"), info, charts, calc);
  clear(charts, h("p.empty", "Loading…"));
  const [issuance, staking, series] = await Promise.all([ctx.source.totalIssuance?.().catch(() => null), ctx.source.staking?.().catch(() => null), ctx.source.networkSeries?.(90).catch(() => null)]);
  // Staking return: the fixed daily reward spread over everything staked, before validator commission.
  const perYear = staking ? Number(staking.rewardPerDay) * 365 : null, apr = staked => staked && perYear ? perYear / Number(staked) : null;
  const nowApr = staking ? apr(staking.totalStaked) : null;
  clear(info, stat("SILT issued", issuance === null || issuance === undefined ? "—" : amount(issuance, {dp: 0})),
    stat("Total staked", staking ? amount(staking.totalStaked, {dp: 0}) : "—", "", issuance && staking ? (Number(staking.totalStaked) / Number(issuance) * 100).toFixed(1) + "% of supply" : null),
    stat(tip("Staking return", "A year's rewards if the current daily reward stayed the same, divided by everything staked, before a validator's commission."), nowApr === null || nowApr > 10 ? "—" : (nowApr * 100).toFixed(2) + "%", "", nowApr > 10 ? "Not meaningful while little SILT is staked." : null),
    stat("Validators", staking ? String(staking.validators.filter(v => v.active).length) : "—"));
  const days = series?.days ?? [], snaps = series?.snapshots ?? [];
  const daily = new Map(); for (const s of snaps) daily.set(Math.floor(s.time / 86_400_000), s); // last sample of each day
  let perDay = [...daily.entries()].sort((a, b) => a[0] - b[0]);
  // Until a second day of samples exists, draw the hourly samples themselves.
  const hh = t => new Date(t).toISOString().slice(5, 16).replace("T", " ");
  if (perDay.length < 2 && snaps.length >= 2) perDay = snaps.map(s => [s.time, s, hh(s.time)]);
  const lab = (d, e) => e ?? day(d);
  const panel = (title, note, body) => h("section.panel", h("h2", title), h("p.small.sub", note), body);
  const dayLabel = ms => new Date(ms).toISOString().slice(5, 10);
  clear(charts,
    panel("Supply", "SILT issued, end of each day.", chart(perDay.map(([d, s, l]) => ({x: lab(d, l), y: Number(s.issuance) / G, tip: `${lab(d, l)}: ${amount(s.issuance, {dp: 0})} SILT`})))),
    panel("Total staked", "SILT staked with validators, end of each day.", chart(perDay.map(([d, s, l]) => ({x: lab(d, l), y: Number(s.staked) / G, tip: `${lab(d, l)}: ${amount(s.staked, {dp: 0})} SILT`})))),
    panel("Staking return", "Yearly return before commission. It falls as more SILT is staked.", chart(perDay.filter(([, s]) => s.staked > 0n).map(([d, s, l]) => ({x: lab(d, l), y: (apr(s.staked) ?? 0) * 100, tip: `${lab(d, l)}: ${((apr(s.staked) ?? 0) * 100).toFixed(2)}%`})), {fmt: v => v.toFixed(1) + "%"})),
    panel("Transactions a day", "Signed transactions in each UTC day (today is partial).", chart(days.map(d => ({x: day(d.day), y: d.txs, tip: `${day(d.day)}: ${d.txs.toLocaleString("en-US")} transactions`})), {bars: true, fmt: v => Math.round(v).toLocaleString("en-US")})),
    panel("Active accounts a day", "Different accounts that signed a transaction in each UTC day.", chart(days.map(d => ({x: day(d.day), y: d.active, tip: `${day(d.day)}: ${d.active.toLocaleString("en-US")} accounts`})), {bars: true, fmt: v => Math.round(v).toLocaleString("en-US")})));
  if (!series) charts.prepend(h("p.banner.warn", {style: {gridColumn: "1 / -1"}}, "History comes from the indexer, which isn't answering right now. The figures above are read from the chain."));

  // Staking calculator.
  const out = h("dl.quote"), amountIn = h("input", {type: "number", min: "0", step: "any", value: "1000", inputmode: "decimal", "aria-label": "SILT to stake"}),
    commIn = h("input", {type: "number", min: "0", max: "100", step: "any", value: "10", inputmode: "decimal", "aria-label": "Validator commission, percent"});
  let months = 12, compound = true;
  const draw = () => {
    const amt = Number(amountIn.value), comm = Math.min(100, Math.max(0, Number(commIn.value) || 0));
    if (!(amt > 0) || nowApr === null) { clear(out, h("p.sub", nowApr === null ? "The staking return isn't available right now." : "Enter an amount to stake.")); return; }
    const r = nowApr * (1 - comm / 100), t = months / 12, end = compound ? amt * Math.pow(1 + r / 365, 365 * t) : amt * (1 + r * t);
    const fmt = v => v > 1e12 ? "more than 1,000,000,000,000" : v.toLocaleString("en-US", {maximumFractionDigits: 2});
    clear(out, h("div", h("dt", "Your yearly return"), h("dd", h("b", (r * 100).toFixed(2) + "%"))),
      h("div", h("dt", "Earned a day, at first"), h("dd", fmt(amt * r / 365) + " SILT")),
      h("div", h("dt", `After ${months} month${months === 1 ? "" : "s"}`), h("dd", h("b", fmt(end) + " SILT"), end > 1e12 ? "" : " (+" + fmt(end - amt) + ")")));
  };
  const silly = nowApr !== null && nowApr > 10; // over 1,000% a year: very little is staked
  clear(calc, h("h2", "Staking calculator"), silly ? h("p.banner.warn", "Very little SILT is staked right now, so today’s return is huge. It falls quickly as more is staked, so don’t read these figures as a forecast.") : null, h("p.small.sub", "An estimate from today's return. It assumes your validator is active all the time and that the total staked and the daily reward stay as they are."),
    h("div.row.wrap", {style: {gap: "1rem", margin: ".8rem 0"}}, h("label.field", h("span", "SILT to stake"), amountIn), h("label.field", h("span", "Validator commission (%)"), commIn),
      h("div", h("span.small.sub", "For"), tabs([[1, "1 month"], [6, "6 months"], [12, "1 year"], [36, "3 years"]], months, v => { months = v; redrawTabs(); draw(); }, "Duration")),
      h("div", h("span.small.sub", "Rewards"), tabs([[true, "Restaked daily"], [false, "Paid out"]], compound, v => { compound = v; redrawTabs(); draw(); }, "Compounding"))), out);
  // The two tab strips hold their own selection; rebuild them in place when it changes.
  function redrawTabs() { const row = calc.querySelector(".row.wrap"); row.children[2].replaceWith(h("div", h("span.small.sub", "For"), tabs([[1, "1 month"], [6, "6 months"], [12, "1 year"], [36, "3 years"]], months, v => { months = v; redrawTabs(); draw(); }, "Duration")));
    row.children[3].replaceWith(h("div", h("span.small.sub", "Rewards"), tabs([[true, "Restaked daily"], [false, "Paid out"]], compound, v => { compound = v; redrawTabs(); draw(); }, "Compounding"))); }
  for (const el of [amountIn, commIn]) el.addEventListener("input", draw);
  draw();
}
