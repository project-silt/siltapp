// The taostats-style tabs on a subnet's page: Miners and validators, Emission, Settings, Holders.
// Each draws into its own box from what the source returns (data/chain-read.mjs), and says so
// plainly when the runtime doesn't hold a value.
import {h, clear, table, stat, amount, compact, accountLink, when, tip, tabs, utc, blockDate} from "../ui.mjs";

const frac = x => x ? (x * 100).toFixed(2) + "%" : h("span.sub", "0");
const shortDur = ms => { const m = Math.round(ms / 60000); return m < 1 ? "under a minute" : m < 120 ? m + " min" : (m / 60).toFixed(1).replace(/\.0$/, "") + " h"; };
const blocksToText = (n, blockMs) => { const ms = n * blockMs, m = Math.round(ms / 60000); return Number(n).toLocaleString("en-US") + " blocks" + (m >= 1 ? " (about " + (m < 120 ? m + " min" : (m / 60).toFixed(1).replace(/\.0$/, "") + " h") + ")" : ""); };

// ---- Miners and validators ---------------------------------------------------------------------
export function drawNeurons(ctx, s, d, box, state) {
  const unit = s.ticker ?? "α", blockMs = ctx.source.blockMs ?? 3000, now = Date.now();
  const vcount = d.neurons.filter(n => n.validator).length;
  const rows = d.neurons.filter(n => state.filter === "all" || (state.filter === "validators") === n.validator);
  const asVal = state.filter !== "miners";
  const trustTip = "Validators: V-trust, how closely other validators' weights agree with theirs. Miners: consensus, the stake-weighted share of validators that back them. (Silt's runtime reports these two rather than one 'trust' figure.)";
  const cols = [
    {key: "uid", label: "UID", num: true, sort: n => n.uid, cell: n => n.uid},
    {key: "hotkey", phone: "title", label: "Hotkey", sort: n => n.hotkey, cell: n => [accountLink(n.hotkey), n.validator ? h("span.chip", {style: {marginLeft: ".4rem"}}, "validator") : null,
      !n.active ? h("span.chip", {style: {marginLeft: ".4rem"}, title: "Hasn't set weights or earned emission within the activity cutoff."}, "inactive") : null]},
    {key: "stake", label: `Stake (${unit})`, num: true, sort: n => Number(n.stake), cell: n => n.stake ? amount(n.stake, {dp: 2}) : h("span.sub", "0")},
    ...(asVal ? [
      {key: "delegated", label: tip(`Delegated (${unit})`, "Subnet tokens other accounts have staked to this validator: its total stake less its owner's own."), num: true, narrow: true, sort: n => n.delegated === null ? null : Number(n.delegated), cell: n => n.delegated === null ? "—" : amount(n.delegated, {dp: 2})},
      {key: "take", label: tip("Take", "The share of the dividends this validator keeps before paying its stakers."), num: true, narrow: true, sort: n => n.take, cell: n => n.take === null ? "—" : n.take.toFixed(2) + "%"},
      {key: "children", label: tip("Child keys", "Hotkeys this validator hands part of its stake weight to, with the share each gets."), narrow: true, phone: "hide", cell: n => n.children.length ? n.children.map((c, i) => h("span", [i ? ", " : "", c.proportion.toFixed(0) + "% → ", accountLink(c.hotkey)])) : n.parents.length ? h("span.sub", {title: n.parents.map(p => p.proportion.toFixed(0) + "% from " + p.hotkey).join("\n")}, "child of " + n.parents.length) : "—"},
    ] : []),
    {key: "trust", label: tip("Trust", trustTip), num: true, narrow: true, sort: n => n.validator ? n.vtrust : n.consensus, cell: n => frac(n.validator ? n.vtrust : n.consensus)},
    {key: "incentive", label: "Incentive", num: true, sort: n => n.incentive, cell: n => frac(n.incentive)},
    {key: "dividends", label: "Dividends", num: true, sort: n => n.dividends, cell: n => frac(n.dividends)},
    {key: "emission", label: tip(`Emission (${unit})`, "What this neuron earned in the subnet's last tempo."), num: true, sort: n => Number(n.emission), cell: n => n.emission ? amount(n.emission, {dp: 2}) : h("span.sub", "0")},
    {key: "last", label: tip("Last active", "When it last set weights."), num: true, narrow: true, phone: "hide", sort: n => -n.lastUpdate, cell: n => n.lastUpdate ? when(now - (d.block - n.lastUpdate) * blockMs) : "—"},
    ...(asVal ? [{key: "act", label: h("span.sr-only", "Actions"), phone: "hide", cell: n => n.validator ? h("a.button.small", {href: `#portfolio?stake=${s.netuid}:${n.hotkey}`, title: `Stake ${unit} with this validator`}, "Stake") : null}] : []),
  ];
  // Child keys are switched off on Silt: show the column only if some validator here actually has links (testnet may).
  if (!d.neurons.some(n => n.children?.length || n.parents?.length)) cols.splice(0, cols.length, ...cols.filter(c => c.key !== "children"));
  clear(box,
    h("div.row.wrap", {style: {margin: "0 0 .6rem", gap: ".8rem"}},
      tabs([["all", `All ${d.neurons.length}`], ["validators", `Validators ${vcount}`], ["miners", `Miners ${d.neurons.length - vcount}`]], state.filter, v => { state.filter = v; state.redraw(); }, "Show"),
      h("span.sub.small", `${d.settings.uids} of ${d.settings.maxUids} slots in use · figures are for the last tempo`)),
    rows.length || state.filter === "all" ? table({id: "nu", rows, sortKey: "stake", sortDir: -1, empty: "Nobody is registered on this subnet yet.", columns: cols}) : h("p.empty", state.filter === "validators" ? "No validators yet." : "No miners yet."));
}

// ---- Emission --------------------------------------------------------------------------------
const SPLIT = [["owner", "Owner", "var(--gold)"], ["validators", "Validators", "var(--bid)"], ["miners", "Miners", "var(--accent)"], ["burn", "Burned", "var(--ask)"], ["recycle", "Recycled", "var(--sub)"]];
const changeText = (prev, c) => {
  if (c.kind === "enabled") return c.enabled ? "Emission switched on" : "Emission switched off";
  const parts = SPLIT.filter(([k]) => (c.split?.[k] ?? 0) !== (prev?.[k] ?? 0)).map(([k, label]) => `${label.toLowerCase()} ${prev ? (prev[k] ?? 0).toFixed(1) + "% → " : ""}${(c.split?.[k] ?? 0).toFixed(1)}%`);
  return "Split changed: " + (parts.join(", ") || "same shares");
};
export function drawEmission(ctx, s, d, box, history) {
  const e = d.emission, blockMs = ctx.source.blockMs ?? 3000;
  const left = e.lastEpochBlock !== null && e.tempo ? Math.max(0, e.tempo - (d.block - e.lastEpochBlock)) : null;
  const bar = e.split ? h("div", h("div.split-bar", {role: "img", "aria-label": SPLIT.filter(([k]) => e.split[k]).map(([k, l]) => `${l} ${e.split[k]}%`).join(", ")},
      SPLIT.filter(([k]) => e.split[k] > 0).map(([k, l, c]) => h("span", {style: {width: e.split[k] + "%", background: c}, title: `${l} ${e.split[k].toFixed(2)}%`}))),
    h("ul.split-key", SPLIT.filter(([k]) => e.split[k] > 0).map(([k, l, c]) => h("li", h("i", {style: {background: c}}), `${l} ${e.split[k].toFixed(2)}%`)))) : h("p.sub", "The owner hasn't set a split, so the runtime default applies.");
  const hist = (history ?? []).slice().sort((a, b) => b.block - a.block);
  clear(box,
    h("div.stats", {style: {marginBottom: "1rem"}},
      stat("Emission", e.enabled ? h("span.chip.ok", "On") : h("span.chip", "Off"), "", e.enabled ? "The subnet mints subnet tokens every block." : "No new subnet tokens are minted for this subnet."),
      stat(tip("Owner cut", "The share of the subnet's emission the owner receives. It is part of the split below."), e.split ? e.split.owner.toFixed(2) + "%" : e.ownerCut === null ? "—" : e.ownerCut.toFixed(2) + "%", "", e.ownerCutEnabled === false ? "Owner cut is switched off." : null),
      stat("Subnet tokens a day", s.emissionPerDay === null || s.emissionPerDay === undefined ? "—" : compact(s.emissionPerDay)),
      stat("Next payout", left === null ? "—" : shortDur(left * blockMs), "", left === null ? null : `${left.toLocaleString("en-US")} blocks · every ${shortDur((e.tempo ?? 0) * blockMs)}`)),
    h("div.grid.cols-2",
      h("section.panel", h("h2", "Split"), bar,
        h("p.small.sub", {style: {marginTop: ".8rem"}}, "Waiting to be paid at the next payout: ", amount(e.pendingValidator, {dp: 2}), " to validators and their stakers, ", amount(e.pendingOwner, {dp: 2}), " to the owner.")),
      h("section.panel", h("h2", "History of changes"),
        history === undefined ? h("p.empty", "Loading…") : history === null ? h("p.empty", "The change history appears when the indexer is running.") :
        !hist.length ? h("p.empty", "The split and emission switch haven't changed since the indexer began.") :
        table({id: "eh2", rows: hist, pageSize: 10, columns: [
          {key: "time", label: "When", sort: c => c.time, cell: c => h("span", {title: utc(c.time)}, when(c.time))},
          {key: "block", label: "Block", num: true, cell: c => h("a.inline", {href: "#block/" + c.block}, "#" + c.block.toLocaleString("en-US"))},
          {key: "what", label: "Change", cell: c => h("span", {style: {whiteSpace: "normal"}}, changeText(hist[hist.indexOf(c) + 1]?.split ?? null, c))}]}))));
}

// ---- Settings --------------------------------------------------------------------------------
export function drawSettings(ctx, s, d, box) {
  const x = d.settings, blockMs = ctx.source.blockMs ?? 3000, dash = v => v === null || v === undefined ? "—" : v;
  const row = (label, help, value) => h("div", h("dt", tip(label, help)), h("dd", value));
  clear(box, h("div.grid.cols-2",
    h("section.panel", h("h2", "Network"), h("dl.quote",
      row("Tempo", "How often the subnet pays out and re-scores its neurons.", x.tempo ? blocksToText(x.tempo, blockMs) : "—"),
      row("Max UIDs", "The most neurons (miners and validators) this subnet can hold.", dash(x.maxUids)),
      row("UIDs in use", "Neurons registered now.", dash(x.uids)),
      row("Immunity period", "How long a new neuron is protected from being replaced.", x.immunity ? blocksToText(x.immunity, blockMs) : "—"),
      row("Immune slots kept", "The fewest slots that can be non-immune, so newcomers can always be replaced.", dash(x.minNonImmune)))),
    h("section.panel", h("h2", "Weights"), h("dl.quote",
      row("Commit-reveal", "Validators commit hidden weights first and reveal them later, so they can't copy each other.", x.commitReveal === null || x.commitReveal === undefined ? "—" : h("span", {class: "chip" + (x.commitReveal ? " ok" : "")}, x.commitReveal ? "Enabled" : "Disabled")),
      row("Weights rate limit", "The fewest blocks between a neuron's weight updates.", x.weightsRateLimit === null ? "—" : blocksToText(x.weightsRateLimit, blockMs)),
      row("Activity cutoff", "A neuron that hasn't set weights within this many blocks counts as inactive.", x.activityCutoff ? blocksToText(x.activityCutoff, blockMs) : "—"),
      row("Kappa", "The consensus threshold: the share of stake that must back a miner for full credit.", x.kappa === null ? "—" : x.kappa.toFixed(3)),
      row("Min / max weights", "The fewest weights a validator must set, and the largest share one weight can take.", x.minWeights === null ? "—" : `${x.minWeights} / ${x.maxWeights === null ? "—" : (x.maxWeights * 100).toFixed(0) + "%"}`))),
    h("section.panel", h("h2", "Registration"), h("dl.quote",
      row("Burn now", "What it costs to register a miner or validator here.", x.burn === null ? "—" : amount(x.burn, {dp: 4}) + " SILT"),
      row("Burn range", "The cost never goes below the minimum or above the maximum.", x.minBurn === null ? "—" : `${amount(x.minBurn, {dp: 4})} – ${amount(x.maxBurn, {dp: 2})} SILT`),
      row("Burn half-life", "The cost halves this often when nobody registers.", x.burnHalfLife === null ? "—" : blocksToText(x.burnHalfLife, blockMs)))),
    h("section.panel", h("h2", "Owner"), h("dl.quote",
      row("Owner", "Registered the subnet and receives the owner cut.", s.owner ? accountLink(s.owner) : "—"),
      row("Registered", "The block at which the subnet was registered.", s.registeredAt ? [h("a.inline", {href: "#block/" + s.registeredAt}, "block " + s.registeredAt.toLocaleString("en-US")), " · " + blockDate(s.registeredAt, ctx.source.head?.(), ctx.source.blockMs)] : "with the chain")))));
}

// ---- Holders ---------------------------------------------------------------------------------
export function drawHolders(ctx, s, holders, box) {
  const unit = s.ticker ?? "α", rows = holders?.get(s.netuid) ?? [], supply = s.supply ? Number(s.supply) : 0;
  clear(box, holders === null ? h("p.empty", "Holders couldn't be read right now.") : !holders ? h("p.empty", "Loading holders…") : !rows.length ? h("p.empty", `Nobody holds ${unit} yet.`) :
    table({id: "ho", rows: rows.slice(0, 200).map((r, i) => ({...r, rank: i + 1})), empty: "No holders.", columns: [
      {key: "rank", label: "#", num: true, sort: r => r.rank, cell: r => r.rank},
      {key: "address", phone: "title", label: "Holder", cell: r => accountLink(r.address)},
      {key: "staked", label: tip(`Staked (${unit})`, "Subnet tokens staked to validators: it earns dividends."), num: true, sort: r => Number(r.staked), cell: r => r.staked ? amount(r.staked, {dp: 2}) : h("span.sub", "0")},
      {key: "free", label: tip(`Free (${unit})`, "Subnet tokens held but not staked: it earns nothing."), num: true, sort: r => Number(r.free), cell: r => r.free ? amount(r.free, {dp: 2}) : h("span.sub", "0")},
      {key: "total", label: `Total (${unit})`, num: true, sort: r => Number(r.total), cell: r => amount(r.total, {dp: 2})},
      {key: "share", label: tip("Share", "Of all subnet tokens in circulation on this subnet."), num: true, sort: r => Number(r.total), cell: r => supply ? (Number(r.total) / supply * 100).toFixed(2) + "%" : "—"}]}));
}
