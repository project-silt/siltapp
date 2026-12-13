// One validator: standing, identity, nominators, era points over recent eras and rewards paid.
// Nominate from here (it goes to Stake with this validator selected).
import {h, clear, table, stat, amount, compact, short, copyButton, accountLink, blockLink} from "../ui.mjs";
import {yearlyRate, formatRate, rateTooHigh, RATE_TOO_HIGH} from "../lib/units.mjs";
import {validatorName} from "./validators.mjs";

export const title = () => "Validator";

export async function render(ctx, view, [stash]) {
  const box = h("div"); view.append(box);
  clear(box, h("p.empty", "Loading validator…"));
  let v;
  try { v = await ctx.source.validator?.(stash); } catch (e) { clear(box, h("section.panel.error", "Couldn’t read this validator: " + e.message)); return; }
  if (!v) {
    clear(box, h("section.panel", h("h1", "Validator"), h("p.mono.small.break", stash ?? ""),
      h("p", "This address isn’t a validator on this chain. "), h("p", h("a.inline", {href: "#account/" + stash}, "Open it as an account"), " · ", h("a.inline", {href: "#validators"}, "All validators"))));
    return;
  }
  const rate = yearlyRate(v.rewardPerDay, v.totalStaked, v.commission);
  const nominated = v.nominatorStakes.reduce((s, x) => s + x.bonded, 0n);
  const id = v.identity;
  clear(box,
    h("div.page-head", h("div", h("h1", validatorName(v)), h("p.sub.mono.small", v.stash, " ", copyButton(v.stash), " ",
        h("span.chip", {class: v.blocked ? "bad" : v.active ? "ok" : ""}, v.blocked ? "closed to nominations" : v.active ? "active" : "waiting"))),
      h("div.row", h("a.button", {href: "#account/" + v.stash}, "Account"), v.blocked ? null : h("a.button.primary", {href: "#stake/" + v.stash}, "Stake behind"))),
    id && (id.description || id.url) ? h("p.sub", {style: {margin: "-.4rem 0 1rem"}}, id.description || "", id.url && /^https:\/\//.test(id.url) ? [" ", h("a.inline", {href: id.url, rel: "noopener nofollow", target: "_blank"}, id.url.replace(/^https:\/\//, "") + " ↗")] : null) : null,
    h("div.stats",
      stat("Total backing", compact(v.backing) + " SILT"), stat("Self-stake", compact(v.selfStake) + " SILT"),
      stat("Commission", (v.commission * 100).toFixed(v.commission * 100 % 1 ? 1 : 0) + "%"), stat("Network avg. return", formatRate(rate), "bid", rateTooHigh(rate) ? RATE_TOO_HIGH : null)),
    h("div.grid.cols-2", {style: {marginTop: "1rem"}},
      h("section.panel", h("div.panel-head", h("h2", `Stakers (${v.nominatorStakes.length})`), h("span.small.sub", compact(nominated) + " SILT")),
        h("p.small.sub", "Accounts backing this validator now. Stake counts from the next round’s snapshot."),
        h("div.scroll", table({id: "nm", rows: v.nominatorStakes, empty: "No people who stake yet.", columns: [
          {key: "who", label: "Account", cell: x => accountLink(x.who)},
          {key: "bonded", label: "Staked (SILT)", num: true, cell: x => amount(x.bonded, {dp: 2})},
        ]}))),
      h("section.panel", h("h2", "Reward points"), h("p.small.sub", "Points decide each validator’s part of an round’s rewards: mostly one point set per block it makes."),
        h("div.scroll", table({id: "eh", rows: v.history, empty: "No daily reward rounds yet.", columns: [
          {key: "era", label: "Round", cell: x => String(x.era) + (x.era === v.era.index ? " (now)" : "")},
          {key: "points", label: "Points", num: true, cell: x => x.points ? x.points.toLocaleString("en-US") : "—"},
          {key: "share", label: "Share of round", num: true, cell: x => x.total ? (x.points / x.total * 100).toFixed(1) + "%" : "—"},
        ]})))),
    h("section.panel", {style: {marginTop: "1rem"}}, h("h2", "Rewards paid to the validator"),
      v.rewards === null ? h("p.empty", "Reward history appears when the indexer is running.")
        : h("div.scroll", table({id: "vr", rows: v.rewards, empty: "No rewards paid yet: rewards are paid per daily reward round (24 h), after the daily reward round ends.", columns: [
          {key: "era", label: "Round", cell: r => String(r.era)},
          {key: "reward", label: "Reward (SILT)", num: true, cell: r => h("span.bid", "+" + amount(r.reward))},
          {key: "block", label: "Paid in", num: true, cell: r => r.block ? blockLink(r.block) : "—"},
        ]}))));
}
