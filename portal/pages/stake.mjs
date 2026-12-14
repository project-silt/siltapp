// E6 · Stake: validators, nominate, your stake, rewards per era, instant unstake.
import {eraStat, h, clear, tip, tabs, stat, table, amount, compact, short, duration, sendTx, subnetName} from "../ui.mjs";
import {parseAmount, formatAmount, GRAIN, yearlyRate, formatRate, rateTooHigh, RATE_TOO_HIGH} from "../lib/units.mjs";
import {validatorName} from "./validators.mjs";

export const title = () => "Stake";
const FEE_HINT = 3_100_000n;
const RATE_NOTE = "High at launch because Silt pays a fixed ~7,200 SILT a day to stakers while supply is still small — the same way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked.";

// Where rewards go when it is not the stake or the free balance (the chain allows other accounts).
const otherPayee = p => p === "Controller" ? "your controller account" : p === "None" ? "nowhere: rewards are not paid out" : p && p.Account ? "another account (" + p.Account.slice(0, 8) + "…" + p.Account.slice(-6) + ")" : "somewhere other than your stake or free balance";

export async function render(ctx, view, [preselect]) {
  let info = null, list = "active", selected = new Set(preselect ? [preselect] : []), mode = "stake", text = "";
  const stats = h("div.stake-top"), validatorsPanel = h("section.panel"), rewardsPanel = h("section.panel"), stakePanel = h("section.panel");
  view.append(
    h("div.page-head", h("div", h("h1", "Stake"), h("p.sub", "Stake your SILT behind validators and earn rewards. All new SILT, 0.25 a block (about 7,200 a day), goes to people who stake. Your stake is never cut, and you can unstake at once."))),
    stats, h("div.stake-layout", h("div.grid", validatorsPanel, rewardsPanel), h("div.grid", stakePanel)));

  const amountInput = h("input", {inputmode: "decimal", autocomplete: "off", placeholder: "0", "aria-label": "Amount of SILT", on: {input: e => { text = e.target.value; drawStakeAction(); }}});
  const stakeTop = h("div"), stakeField = h("label.field"), stakeBottom = h("div"), stakeResult = h("div", {"aria-live": "polite"});
  stakeField.append(h("span.stake-label"), h("div.amount-box", amountInput, h("button.link", {type: "button", on: {click: () => {
    const a = ctx.account, s = me(); if (!a || !s) return;
    text = formatAmount(mode === "stake" ? (a.free > FEE_HINT * 4n ? a.free - FEE_HINT * 4n : 0n) : s.bonded, {dp: 9, group: false}); amountInput.value = text; drawStakeAction(); }}}, "Max")));
  const nameOf = stash => validatorName(info?.validators.find(v => v.stash === stash) ?? {stash});
  const connected = () => ctx.wallet.state.status === "connected";
  const me = () => ctx.account?.staking;

  function drawStats() {
    if (!info) return;
    const left = info.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null;
    // One line, as on taostats: era and countdown, total staked, paid a day, return now.
    clear(stats, h("p.totals", tip("Daily reward round", "Rewards are worked out and paid once per period of 24 hours. The chain calls it a daily reward round."), " ", h("b.mono", String(info.era.index)), left !== null ? " · next payout in " + duration(left) : "",
        " · ", h("span.mono", compact(info.totalStaked)), " SILT staked · ≈ ", h("span.mono", amount(info.rewardPerDay, {dp: 0})), " SILT a day to stakers · ",
        tip("return now", "A simple yearly rate from today’s numbers: SILT paid to stakers per day × 365 ÷ SILT staked, after average commission. It changes as stake changes; it isn’t a promise."), " ≈ ", h("b.mono.bid", formatRate(networkRate()))),
      h("p.small.sub.rate-note", rateTooHigh(networkRate()) ? RATE_TOO_HIGH + " " + RATE_NOTE : RATE_NOTE));
  }
  // Network-wide: commission weighted by each active validator's backing.
  function networkRate() {
    const act = info.validators.filter(v => v.active && v.backing > 0n);
    const total = act.reduce((s, v) => s + v.backing, 0n);
    const commission = total > 0n ? act.reduce((s, v) => s + v.commission * Number(v.backing), 0) / Number(total) : 0;
    return yearlyRate(info.rewardPerDay, info.totalStaked, commission);
  }

  function drawValidators() {
    if (!info) { clear(validatorsPanel, h("p.empty", "Loading validators…")); return; }
    const rows = info.validators.filter(v => list === "active" ? v.active : !v.active);
    const mine = new Set(me()?.nominations ?? []);
    clear(validatorsPanel,
      h("div.row.between.wrap", h("h2", "Validators"), tabs([["active", `Active (${info.validators.filter(v => v.active).length})`], ["waiting", `Waiting (${info.validators.filter(v => !v.active).length})`]], list, v => { list = v; drawValidators(); }, "Validator list")),
      h("div.scroll", {style: {marginTop: ".6rem"}}, table({id: "sv", rows, empty: list === "active" ? "No active validators." : "No waiting validators.", columns: [
        {key: "pick", label: h("span.sr-only", "Select"), cell: v => h("input", {type: "checkbox", checked: selected.has(v.stash), disabled: v.blocked || (!selected.has(v.stash) && selected.size >= (info.maxNominations ?? 16)), "aria-label": "Select " + (v.name || v.stash),
          on: {change: e => { e.target.checked ? selected.add(v.stash) : selected.delete(v.stash); drawValidators(); drawStake(); }}})},
        {key: "name", phone: "title", label: "Validator", sort: v => validatorName(v).toLowerCase(), cell: v => [h("a.inline", {href: "#validator/" + v.stash}, h("b", {class: v.name ? "" : "mono"}, validatorName(v))), mine.has(v.stash) ? h("span.chip.ok", {style: {marginLeft: ".4rem"}}, "you stake behind") : null, v.name ? h("div.mono.small.sub", short(v.stash)) : null]},
        {key: "commission", label: "Commission", num: true, sort: v => v.commission, cell: v => (v.commission * 100).toFixed(v.commission * 100 % 1 ? 1 : 0) + "%"},
        {key: "noms", label: "Stakers", num: true, sort: v => v.active ? v.nominators ?? 0 : null, cell: v => v.active ? (v.nominators ?? 0).toLocaleString("en-US") : h("span.sub", {title: "Counted once the validator is active (from the round’s exposure)."}, "—")},
        {key: "self", label: "Self-stake", num: true, sort: v => Number(v.selfStake), cell: v => compact(v.selfStake)},
        {key: "backing", label: "Total backing", num: true, sort: v => Number(v.backing), cell: v => compact(v.backing)},
        {key: "rate", label: "Network avg. return", num: true, sort: v => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission), cell: v => { const x = yearlyRate(info.rewardPerDay, info.totalStaked, v.commission); return rateTooHigh(x) ? tip("—", RATE_TOO_HIGH) : h("span.bid", {title: RATE_NOTE}, formatRate(x)); }},
        {key: "points", phone: "hide", label: tip("Reward points", "Earned mostly by making blocks. They decide each validator’s part of this round’s rewards."), num: true, sort: v => v.points ?? 0, cell: v => v.points ? v.points.toLocaleString("en-US") : "—"},
        {key: "status", label: "Status", cell: v => h("span.chip", {class: v.blocked ? "warn" : v.active ? "ok" : ""}, v.blocked ? "not taking nominations" : v.active ? "active" : "waiting")},
      ]})),
      h("p.small.sub", {style: {marginTop: ".6rem"}}, `Pick up to ${info.maxNominations ?? 16}. ` + (info.validatorCount <= 1 ? "Silt starts with one validator; waiting validators can be staked behind now and become active when the count is raised." : "")),
      // A choice that arrived in the link, not from the person: say so, with the name, address and commission, until they change it.
      (v => v ? h("p.small", {style: {marginTop: ".6rem", color: "var(--warn, #b45309)"}}, h("b", "This validator came from a link, not from you: "), `${nameOf(v.stash)}, address ${v.stash}, commission ${(v.commission * 100).toFixed((v.commission * 100) % 1 ? 1 : 0)}%. Check it is the one you want before you approve.` + (me()?.nominations?.length ? ` Backing it replaces the validators your stake is behind now (${me().nominations.map(nameOf).join(", ")}).` : "")) : null)(preselect && selected.size === 1 && selected.has(preselect) ? info.validators.find(x => x.stash === preselect) : null),
      // Sticks to the bottom of the screen while validators are selected.
      h("div.row.select-bar", {class: selected.size ? "on" : ""},
        h("b", selected.size ? `${selected.size} selected` : "None selected"),
        selected.size ? h("button.link", {type: "button", on: {click: () => { selected.clear(); drawValidators(); drawStake(); }}}, "Clear") : null,
        h("span.grow"),
        !connected() ? h("span.small.sub", "Connect Silt Wallet to stake behind") : !(me()?.bonded > 0n) ? h("span.small.sub", "Stake some SILT first") : null,
        h("button.primary", {type: "button", disabled: !selected.size || !connected() || !(me()?.bonded > 0n), on: {click: nominate}}, "Stake behind")));
  }

  function drawRewards() {
    const s = me();
    const per100 = info && info.totalStaked > 0n ? info.rewardPerEra * 100n * GRAIN / info.totalStaked : null;
    // Silt’s payout service pays rewards every day. If one is ever late, anyone can trigger it. Only a payout still waiting after more than 2 days gets a button (anyone may trigger it: payout_stakers).
    const overdue = (s?.rewards ?? []).filter(r => !r.claimed && (info?.era.index ?? r.era) - r.era > 2).sort((x, y) => x.era - y.era);
    clear(rewardsPanel, h("div.row.between.wrap", h("h2", "Your rewards per daily reward round"),
        per100 !== null ? h("span.small.sub", `Now ≈ ${amount(per100, {dp: 2})} SILT per 100 SILT staked`) : null),
      h("p", "Silt’s payout service pays rewards every day. If one is ever late, anyone can trigger it."),
      overdue.length ? h("p", `${(tot => tot > 0n ? amount(tot, {dp: 4}) + " SILT of your" : "Some of your")(overdue.reduce((t, r) => t + BigInt(r.reward ?? 0), 0n))} rewards haven’t been paid for more than 2 days. `, h("button.small", {type: "button", on: {click: () => claim(overdue[0])}}, "Pay out now")) : null,
      !connected() ? h("p.empty", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to see your stake and rewards.")
      : s?.rewards === null || s?.rewards === undefined ? h("p.empty", "Reward history appears when the indexer is running.")
      : table({id: "sr", rows: s.rewards, empty: "No rewards yet: rewards are paid per daily reward round (24 hours) from the round’s snapshot.", columns: [
        {key: "era", label: "Round", cell: r => String(r.era)},
        {key: "stake", label: "Your stake", num: true, cell: r => r.stake == null ? "—" : amount(r.stake, {dp: 2})},
        {key: "reward", label: "Reward", num: true, cell: r => r.reward == null ? h("span.sub", "not paid yet") : h("span.bid", "+" + amount(r.reward) + " SILT")},
        {key: "st", label: "Status", cell: r => r.claimed ? h("span.chip.ok", "paid") : h("span.chip", "waiting for payout")},
      ]}),
      );
  }

  function drawStake() {
    const s = me(), a = ctx.account;
    if (!connected()) { clear(stakePanel, h("h2", "Your stake"), h("p.empty", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to stake.")); return; }
    if (!s || !a) { clear(stakePanel, h("h2", "Your stake"), h("p.empty", "Loading…")); return; }
    const first = s.bonded === 0n;
    if (!stakePanel.contains(stakeField)) clear(stakePanel, h("h2", "Your stake"), stakeTop, stakeField, stakeBottom, stakeResult);
    clear(stakeTop,
      h("dl.quote",
        h("div", h("dt", "Staked"), h("dd", amount(s.bonded) + " SILT")),
        h("div", h("dt", "Nominating"), h("dd", s.nominations.length ? s.nominations.map(nameOf).join(", ") : "nobody yet")),
        h("div", h("dt", "Rewards go to"), h("dd", h("select", {"aria-label": "Reward destination", disabled: first, on: {change: e => setPayee(e.target.value)}},
          [...(s.payee === "Staked" || s.payee === "Stash" ? [] : [["", `Now: ${otherPayee(s.payee)}`]]), ["Staked", "Added to your stake"], ["Stash", "Your free balance"]].map(([val, txt]) => h("option", {value: val, disabled: val === "", selected: s.payee === val || (val === "" && s.payee !== "Staked" && s.payee !== "Stash")}, txt))),
          s.payee === "Staked" || s.payee === "Stash" ? null : h("span.small.warn", {style: {display: "block"}}, `Your rewards currently go to ${otherPayee(s.payee)}. Choose one to change it.`))),
        h("div", h("dt", "Free SILT"), h("dd", amount(a.free)))),
      s.unlocking?.length ? h("p.small", "Unlocking (validator delay): " + s.unlocking.map(u => amount(u.value) + " SILT at daily reward round " + u.era).join(", "), " ", h("button.small", {type: "button", on: {click: withdraw}}, "Withdraw unlocked")) : null,
      h("div.tabs", {style: {display: "flex", marginTop: ".4rem"}}, [["stake", "Stake"], ["unstake", "Unstake"]].map(([k, t]) =>
        h("button", {type: "button", class: mode === k ? "on" : "", style: {flex: "1"}, "aria-pressed": String(mode === k), on: {click: () => { mode = k; drawStake(); }}}, t))));
    stakeField.querySelector(".stake-label").textContent = mode === "stake" ? "SILT to stake" : "SILT to unstake";
    if (document.activeElement !== amountInput) amountInput.value = text;
    drawStakeAction();
  }

  function drawStakeAction() {
    const s = me(), a = ctx.account;
    if (!s || !a || !connected()) return;
    const isValidator = info?.validators.some(v => v.stash === ctx.wallet.state.address);
    const v = parseAmount(text);
    const first = s.bonded === 0n;
    let label, disabled = true, action = null;
    if (mode === "stake") {
      if (!v) label = "Enter an amount";
      else if (v + FEE_HINT * 2n > a.free) label = "Not enough free SILT";
      else if (first && info?.minNominatorBond && v < info.minNominatorBond) label = `First stake: at least ${amount(info.minNominatorBond)} SILT`;
      else if (first && !selected.size && !info?.validators.some(x => x.active)) label = "Pick a validator";
      else { label = first ? `Stake ${amount(v)} SILT and stake behind` : `Stake ${amount(v)} SILT more`; disabled = false; action = () => stake(v, first); }
    } else {
      if (!v) label = "Enter an amount";
      else if (v > s.bonded) label = "More than you have staked";
      else { label = `Unstake ${amount(v)} SILT`; disabled = false; action = () => unstake(v); }
    }
    clear(stakeBottom,
      mode === "unstake" ? h("p.small", {class: isValidator ? "error" : "sub", style: {marginTop: ".5rem"}}, isValidator
        ? "You are a validator: your own stake unlocks after 28 daily reward rounds and stays slashable until then."
        : "Unstaked SILT is free in the same block. Unstaking during a daily reward round forfeits this round’s reward on the part you unstake.") : null,
      mode === "stake" && first ? h("p.small.sub", {style: {marginTop: ".5rem"}}, "First stake takes two wallet approvals: stake, then stake behind " + (selected.size ? `the ${selected.size} validator${selected.size > 1 ? "s" : ""} you selected.` : "the active validator (or select others on the left).")) : null,
      h("button.wide.primary", {type: "button", disabled, style: {marginTop: ".7rem"}, on: {click: () => action?.()}}, label),
      s.nominations.length ? h("p.small", {style: {marginTop: ".5rem"}}, h("button.link", {type: "button", on: {click: chill}}, "Stop backing"), h("span.sub", " (your SILT stays staked and earns nothing until you stake behind again)")) : null);
  }

  // ---- Actions ----------------------------------------------------------------------------
  async function stake(v, first) {
    if (!first) { await sendTx(ctx, {pallet: "Staking", method: "bond_extra", args: {max_additional: String(v)}}, {into: stakeResult, what: `Stake ${amount(v)} more SILT`, onInBlock: () => { text = ""; }}); return; }
    const r = await sendTx(ctx, {pallet: "Staking", method: "bond", args: {value: String(v), payee: "Staked"}}, {into: stakeResult, what: `Step 1 of 2 · stake ${amount(v)} SILT`, until: "in-block"});
    if (r.status !== "final" && r.status !== "in-block") return;
    text = "";
    const targets = selected.size ? [...selected] : [info.validators.find(x => x.active).stash];
    await sendTx(ctx, {pallet: "Staking", method: "nominate", args: {targets}}, {into: stakeResult, what: `Step 2 of 2 · stake behind ${targets.map(nameOf).join(", ")}`});
  }
  const nominate = () => sendTx(ctx, {pallet: "Staking", method: "nominate", args: {targets: [...selected]}}, {into: stakeResult, what: `Stake behind ${[...selected].map(nameOf).join(", ")}`, onInBlock: () => { selected.clear(); }});
  const unstake = v => sendTx(ctx, {pallet: "Staking", method: "unbond", args: {value: String(v)}}, {into: stakeResult, what: `Unstake ${amount(v)} SILT`, onInBlock: () => { text = ""; }});
  const chill = () => sendTx(ctx, {pallet: "Staking", method: "chill", args: {}}, {into: stakeResult, what: "Stop backing"});
  const setPayee = payee => sendTx(ctx, {pallet: "Staking", method: "set_payee", args: {payee}}, {into: stakeResult, what: payee === "Staked" ? "Add rewards to my stake" : "Pay rewards to my free balance"});
  const withdraw = () => sendTx(ctx, {pallet: "Staking", method: "withdraw_unbonded", args: {num_slashing_spans: 0}}, {into: stakeResult, what: "Withdraw unlocked SILT"});
  const claim = r => sendTx(ctx, {pallet: "Staking", method: "payout_stakers", args: {validator_stash: r.validator, era: r.era}}, {into: stakeResult, what: `Pay out daily reward round ${r.era} rewards`});

  // ---- Wiring -----------------------------------------------------------------------------
  const refresh = async () => {
    const first = !info; info = await ctx.source.staking();
    // Arriving from a waiting validator's "Stake behind": show the list it's in.
    if (first && preselect && info.validators.some(v => v.stash === preselect && !v.active)) list = "waiting";
    drawStats(); drawValidators(); drawRewards(); drawStake(); };
  const onAccount = () => { drawValidators(); drawRewards(); drawStake(); };
  drawValidators(); drawRewards(); drawStake();
  await refresh();
  const timer = setInterval(refresh, 30000);
  const clock = setInterval(drawStats, 30000);
  for (const e of ["portal:account", "portal:wallet"]) window.addEventListener(e, onAccount);
  return () => { clearInterval(timer); clearInterval(clock); for (const e of ["portal:account", "portal:wallet"]) window.removeEventListener(e, onAccount); };
}

