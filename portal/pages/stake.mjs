// E6 · Stake: validators, nominate, your stake, rewards per era, instant unstake, auto-buy.
import {h, clear, tabs, stat, table, amount, compact, short, duration, sendTx, subnetName} from "../ui.mjs";
import {parseAmount, formatAmount, GRAIN, yearlyRate, formatRate} from "../lib/units.mjs";

export const title = () => "Stake";
const FEE_HINT = 3_100_000n;
const RATE_NOTE = "High at launch because Silt pays a fixed ~7,200 SILT a day to stakers while supply is still small — the same way early Bitcoin paid 50 BTC a block. It falls as more SILT is staked.";

export async function render(ctx, view) {
  let info = null, list = "active", selected = new Set(), mode = "stake", text = "", plan = null, planDirty = false;
  const stats = h("div.stats"), validatorsPanel = h("section.panel"), rewardsPanel = h("section.panel"), stakePanel = h("section.panel"), autobuyPanel = h("section.panel");
  view.append(
    h("div.page-head", h("div", h("h1", "Stake"), h("p.sub", "Nominate validators with SILT. All new SILT, 0.25 a block (about 7,200 a day), goes to stakers. Nominators are never slashed and can unstake at once."))),
    stats, h("div.stake-layout", h("div.grid", validatorsPanel, rewardsPanel), h("div.grid", stakePanel, autobuyPanel)));

  const amountInput = h("input", {inputmode: "decimal", autocomplete: "off", placeholder: "0", "aria-label": "Amount of SILT", on: {input: e => { text = e.target.value; drawStakeAction(); }}});
  const stakeTop = h("div"), stakeField = h("label.field"), stakeBottom = h("div");
  stakeField.append(h("span.stake-label"), h("div.amount-box", amountInput, h("button.link", {type: "button", on: {click: () => {
    const a = ctx.account, s = me(); if (!a || !s) return;
    text = formatAmount(mode === "stake" ? (a.free > FEE_HINT * 4n ? a.free - FEE_HINT * 4n : 0n) : s.bonded, {dp: 9, group: false}); amountInput.value = text; drawStakeAction(); }}}, "Max")));
  const nameOf = stash => info?.validators.find(v => v.stash === stash)?.name || short(stash);
  const connected = () => ctx.wallet.state.status === "connected";
  const me = () => ctx.account?.staking;

  function drawStats() {
    if (!info) return;
    const left = info.era.startMs ? info.era.startMs + info.era.lengthMs - Date.now() : null;
    clear(stats, stat("Era", info.era.index + (left !== null ? " · " + duration(left) + " left" : "")), stat("Total staked", compact(info.totalStaked) + " SILT"),
      stat("Paid to stakers", "≈ " + amount(info.rewardPerDay, {dp: 0}) + " SILT a day"),
      stat("Yearly return, network (simple rate)", "≈ " + formatRate(networkRate()), "bid"),
      h("p.small.sub.rate-note", RATE_NOTE));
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
      h("div.scroll", {style: {marginTop: ".6rem"}}, table({rows, empty: list === "active" ? "No active validators." : "No waiting validators.", columns: [
        {key: "pick", label: h("span.sr-only", "Select"), cell: v => h("input", {type: "checkbox", checked: selected.has(v.stash), disabled: v.blocked || (!selected.has(v.stash) && selected.size >= (info.maxNominations ?? 16)), "aria-label": "Select " + (v.name || v.stash),
          on: {change: e => { e.target.checked ? selected.add(v.stash) : selected.delete(v.stash); drawValidators(); drawStake(); }}})},
        {key: "name", label: "Validator", cell: v => [h("b", v.name || "Unnamed"), mine.has(v.stash) ? h("span.chip.ok", {style: {marginLeft: ".4rem"}}, "you nominate") : null, h("div.mono.small.sub", short(v.stash))]},
        {key: "commission", label: "Commission", num: true, cell: v => (v.commission * 100).toFixed(v.commission * 100 % 1 ? 1 : 0) + "%"},
        {key: "self", label: "Self-stake", num: true, cell: v => compact(v.selfStake)},
        {key: "backing", label: "Total backing", num: true, cell: v => compact(v.backing)},
        {key: "rate", label: "Yearly return", num: true, sort: v => yearlyRate(info.rewardPerDay, info.totalStaked, v.commission), cell: v => h("span.bid", {title: RATE_NOTE}, formatRate(yearlyRate(info.rewardPerDay, info.totalStaked, v.commission)))},
        {key: "points", label: "Era points", num: true, cell: v => v.points ? v.points.toLocaleString("en-US") : "—"},
        {key: "status", label: "Status", cell: v => h("span.chip", {class: v.blocked ? "warn" : v.active ? "ok" : ""}, v.blocked ? "not taking nominations" : v.active ? "active" : "waiting")},
      ]})),
      h("div.row.between.wrap", {style: {marginTop: ".7rem"}},
        h("p.small.sub", `Selected ${selected.size} of up to ${info.maxNominations ?? 16}. ` + (info.validatorCount <= 1 ? "Silt v2 starts with one validator; waiting validators can be nominated now and become active when the count is raised." : "")),
        h("button.primary", {type: "button", disabled: !selected.size || !connected() || !(me()?.bonded > 0n), on: {click: nominate},
          title: !(me()?.bonded > 0n) ? "Stake some SILT first" : ""}, "Nominate selected")));
  }

  function drawRewards() {
    const s = me();
    const per100 = info && info.totalStaked > 0n ? info.rewardPerEra * 100n * GRAIN / info.totalStaked : null;
    clear(rewardsPanel, h("div.row.between.wrap", h("h2", "Your rewards per era"),
        per100 !== null ? h("span.small.sub", `Now ≈ ${amount(per100, {dp: 2})} SILT per 100 SILT staked, per era (24 h)`) : null),
      !connected() ? h("p.empty", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to see your stake and rewards.")
      : s?.rewards === null || s?.rewards === undefined ? h("p.empty", "Reward history appears when the indexer is running.")
      : table({rows: s.rewards, empty: "No rewards yet: rewards are paid per era (24 hours) from the era’s snapshot.", columns: [
        {key: "era", label: "Era", cell: r => String(r.era)},
        {key: "stake", label: "Your stake", num: true, cell: r => r.stake == null ? "—" : amount(r.stake, {dp: 2})},
        {key: "reward", label: "Reward", num: true, cell: r => h("span.bid", "+" + amount(r.reward) + " SILT")},
        {key: "st", label: "Status", cell: r => r.claimed ? h("span.chip.ok", "paid") : [h("span.chip.warn", "unclaimed"), " ", h("button.small", {type: "button", on: {click: () => claim(r)}}, "Claim")]},
      ]}),
      h("p.small.sub", {style: {marginTop: ".5rem"}}, "Anyone can trigger a payout, so rewards are usually paid without you doing anything. Unclaimed rewards stay claimable for 84 eras."));
  }

  function drawStake() {
    const s = me(), a = ctx.account;
    if (!connected()) { clear(stakePanel, h("h2", "Your stake"), h("p.empty", h("button.link", {type: "button", on: {click: ctx.openConnect}}, "Connect Silt Wallet"), " to stake.")); return; }
    if (!s || !a) { clear(stakePanel, h("h2", "Your stake"), h("p.empty", "Loading…")); return; }
    const first = s.bonded === 0n;
    if (!stakePanel.contains(stakeField)) clear(stakePanel, h("h2", "Your stake"), stakeTop, stakeField, stakeBottom);
    clear(stakeTop,
      h("dl.quote",
        h("div", h("dt", "Staked"), h("dd", amount(s.bonded) + " SILT")),
        h("div", h("dt", "Nominating"), h("dd", s.nominations.length ? s.nominations.map(nameOf).join(", ") : "nobody yet")),
        h("div", h("dt", "Rewards go to"), h("dd", h("select", {"aria-label": "Reward destination", disabled: first, on: {change: e => setPayee(e.target.value)}},
          [["Staked", "Added to your stake"], ["Stash", "Your free balance"]].map(([val, txt]) => h("option", {value: val, selected: s.payee === val}, txt))))),
        h("div", h("dt", "Free SILT"), h("dd", amount(a.free)))),
      s.unlocking?.length ? h("p.small", "Unlocking (validator delay): " + s.unlocking.map(u => amount(u.value) + " SILT at era " + u.era).join(", "), " ", h("button.small", {type: "button", on: {click: withdraw}}, "Withdraw unlocked")) : null,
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
      else if (first && !selected.size && !info?.validators.some(x => x.active)) label = "Pick a validator";
      else { label = first ? `Stake ${amount(v)} SILT and nominate` : `Stake ${amount(v)} SILT more`; disabled = false; action = () => stake(v, first); }
    } else {
      if (!v) label = "Enter an amount";
      else if (v > s.bonded) label = "More than you have staked";
      else { label = `Unstake ${amount(v)} SILT`; disabled = false; action = () => unstake(v); }
    }
    clear(stakeBottom,
      mode === "unstake" ? h("p.small", {class: isValidator ? "error" : "sub", style: {marginTop: ".5rem"}}, isValidator
        ? "You are a validator: your own stake unlocks after 28 eras and stays slashable until then."
        : "Unstaked SILT is free in the same block. Unstaking during an era forfeits this era’s reward on the part you unstake.") : null,
      mode === "stake" && first ? h("p.small.sub", {style: {marginTop: ".5rem"}}, "First stake takes two wallet approvals: stake, then nominate " + (selected.size ? `the ${selected.size} validator${selected.size > 1 ? "s" : ""} you selected.` : "the active validator (or select others on the left).")) : null,
      h("button.wide.primary", {type: "button", disabled, style: {marginTop: ".7rem"}, on: {click: () => action?.()}}, label),
      s.nominations.length ? h("p.small", {style: {marginTop: ".5rem"}}, h("button.link", {type: "button", on: {click: chill}}, "Stop nominating"), h("span.sub", " (your SILT stays staked and earns nothing until you nominate again)")) : null);
  }

  function drawAutobuy() {
    if (!connected() || !ctx.account) { clear(autobuyPanel, h("h2", "Auto-buy alpha"), h("p.small.sub", "Spend part of each staking reward on subnet alpha. Connect Silt Wallet to set it up.")); return; }
    if (!planDirty) plan = (ctx.account.autobuy ?? []).map(([n, p]) => ({netuid: n, pct: String(p)}));
    const total = plan.reduce((s, r) => s + (Number(r.pct) || 0), 0);
    const valid = plan.every(r => r.netuid && Number.isInteger(Number(r.pct)) && Number(r.pct) > 0 && Number(r.pct) <= 100) && total <= 100 && new Set(plan.map(r => r.netuid)).size === plan.length;
    const options = ctx.markets.map(m => [m.netuid, subnetName(m) + (m.ticker ? " · SN" + m.netuid : "")]);
    clear(autobuyPanel,
      h("div.row.between", h("h2", "Auto-buy alpha"), h("span.chip", {class: ctx.account.autobuy?.length ? "ok" : ""}, ctx.account.autobuy?.length ? "on" : "off")),
      h("p.small.sub", {style: {margin: ".4rem 0"}}, "Spend part of each staking reward on subnet alpha, bought slowly over 6 hours and never above 5% over the 24-hour average price. Bought alpha is staked to your auto-stake validator, otherwise kept free."),
      plan.map((r, i) => h("div.plan-row",
        h("select", {"aria-label": "Subnet", on: {change: e => { r.netuid = Number(e.target.value); planDirty = true; drawAutobuy(); }}}, options.map(([n, t]) => h("option", {value: String(n), selected: n === r.netuid}, t))),
        h("input", {value: r.pct, inputmode: "numeric", "aria-label": "Percent of reward", on: {input: e => { r.pct = e.target.value; planDirty = true; }, change: () => drawAutobuy()}}),
        h("button.small", {type: "button", "aria-label": "Remove", on: {click: () => { plan.splice(i, 1); planDirty = true; drawAutobuy(); }}}, "×"))),
      h("div.row.between", {style: {marginTop: ".5rem"}},
        h("button.small", {type: "button", disabled: plan.length >= 8 || !options.length, on: {click: () => { plan.push({netuid: options.find(([n]) => !plan.some(r => r.netuid === n))?.[0] ?? options[0][0], pct: "10"}); planDirty = true; drawAutobuy(); }}}, "+ Add subnet"),
        h("span.small", {class: total > 100 ? "ask" : "sub"}, `Total ${total}% of each reward (max 100%, 8 subnets)`)),
      h("div.row", {style: {marginTop: ".7rem"}},
        h("button.primary.grow", {type: "button", disabled: !valid || !planDirty, on: {click: savePlan}}, "Save plan"),
        ctx.account.autobuy?.length ? h("button", {type: "button", on: {click: () => { plan = []; savePlan(); }}}, "Turn off") : null));
  }

  // ---- Actions ----------------------------------------------------------------------------
  async function stake(v, first) {
    if (!first) { await sendTx(ctx, {pallet: "Staking", method: "bond_extra", args: {max_additional: String(v)}}, {what: `Stake ${amount(v)} more SILT`, onInBlock: () => { text = ""; }}); return; }
    const r = await sendTx(ctx, {pallet: "Staking", method: "bond", args: {value: String(v), payee: "Staked"}}, {what: `Step 1 of 2 · stake ${amount(v)} SILT`});
    if (r.status !== "final" && r.status !== "in-block") return;
    text = "";
    const targets = selected.size ? [...selected] : [info.validators.find(x => x.active).stash];
    await sendTx(ctx, {pallet: "Staking", method: "nominate", args: {targets}}, {what: `Step 2 of 2 · nominate ${targets.map(nameOf).join(", ")}`});
  }
  const nominate = () => sendTx(ctx, {pallet: "Staking", method: "nominate", args: {targets: [...selected]}}, {what: `Nominate ${[...selected].map(nameOf).join(", ")}`, onInBlock: () => { selected.clear(); }});
  const unstake = v => sendTx(ctx, {pallet: "Staking", method: "unbond", args: {value: String(v)}}, {what: `Unstake ${amount(v)} SILT`, onInBlock: () => { text = ""; }});
  const chill = () => sendTx(ctx, {pallet: "Staking", method: "chill", args: {}}, {what: "Stop nominating"});
  const setPayee = payee => sendTx(ctx, {pallet: "Staking", method: "set_payee", args: {payee}}, {what: payee === "Staked" ? "Add rewards to my stake" : "Pay rewards to my free balance"});
  const withdraw = () => sendTx(ctx, {pallet: "Staking", method: "withdraw_unbonded", args: {num_slashing_spans: 0}}, {what: "Withdraw unlocked SILT"});
  const claim = r => sendTx(ctx, {pallet: "Staking", method: "payout_stakers", args: {validator_stash: r.validator, era: r.era}}, {what: `Claim era ${r.era} rewards`});
  async function savePlan() {
    const p = plan.map(r => [r.netuid, Number(r.pct)]);
    const res = await sendTx(ctx, {pallet: "AutoBuy", method: "set_plan", args: {plan: p}}, {what: p.length ? "Auto-buy: " + p.map(([n, x]) => `${subnetName(ctx.marketOf(n) ?? {netuid: n})} ${x}%`).join(", ") : "Turn auto-buy off",
      onInBlock: () => { planDirty = false; drawAutobuy(); }});
    return res;
  }

  // ---- Wiring -----------------------------------------------------------------------------
  const refresh = async () => { info = await ctx.source.staking(); drawStats(); drawValidators(); drawRewards(); drawStake(); };
  const onAccount = () => { drawValidators(); drawRewards(); drawStake(); if (!autobuyPanel.contains(document.activeElement)) drawAutobuy(); };
  drawValidators(); drawRewards(); drawStake(); drawAutobuy();
  await refresh();
  const timer = setInterval(refresh, 30000);
  const clock = setInterval(drawStats, 30000);
  for (const e of ["portal:account", "portal:wallet"]) window.addEventListener(e, onAccount);
  return () => { clearInterval(timer); clearInterval(clock); for (const e of ["portal:account", "portal:wallet"]) window.removeEventListener(e, onAccount); };
}

