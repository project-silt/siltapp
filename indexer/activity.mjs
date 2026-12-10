// Turns one finalized block (decoded extrinsics and events) into rows for the store: trades,
// per-account activity in plain words, and staking rewards. Kinds match the portal's filters
// (Activity: trades = swap/buy/sell, orders = order, staking = stake/nominat/reward/auto-buy,
// subnets = subnet).
import {formatAmount, formatPrice, shortAddress} from "../portal/lib/units.mjs";

const silt = g => formatAmount(BigInt(g)) + " SILT";
const alpha = (g, netuid) => formatAmount(BigInt(g)) + " SN" + netuid;
const sum = (xs, f) => xs.reduce((s, x) => s + BigInt(f(x)), 0n);
const MAKER_SEQ = 1, REWARD_SEQ = 2;

// What the signer did, from the call and the events of its extrinsic.
export function describe(call, events) {
  const {pallet, method, args} = call, key = pallet + "." + method;
  const ev = name => events.filter(e => e.name === name);
  switch (key) {
    case "OrderBook.place_offer": {
      const trades = ev("Trade"), placed = ev("OfferPlaced")[0];
      const unit = "SN" + args.netuid, buy = args.side === "Buy";
      const got = trades.length ? `${buy ? "Bought" : "Sold"} ${alpha(sum(trades, t => t.data.alpha), args.netuid)} for ${silt(sum(trades, t => t.data.silt))}` : "";
      // The order rests if it was placed and not closed in the same transaction.
      const rests = placed && !ev("OfferClosed").some(c => String(c.data.offer_id) === String(placed.data.offer_id));
      // A swap is a fill-or-cancel order; anything else is a limit order.
      if (args.on_limit === "Cancel") return {kind: "Swap", summary: got || "Nothing filled at your price; refunded"};
      const at = formatPrice(args.price);
      const what = buy ? `Buy ${unit} at ${at} with ${silt(args.amount)}` : `Sell ${alpha(args.amount, args.netuid)} at ${at}`;
      return {kind: buy ? "Limit buy" : "Limit sell", summary: !trades.length ? `${what} · resting` : rests ? `${got}; the rest rests at ${at}` : got};
    }
    case "OrderBook.update_offer": return {kind: "Edit order", summary: `Order #${args.offer_id ?? args.id} → ${formatAmount(BigInt(args.amount ?? 0))} at ${args.price ? formatPrice(args.price) : "same price"}`};
    case "OrderBook.cancel_offer": {
      const c = ev("OfferClosed")[0];
      const refund = c ? (c.data.side === "Buy" ? silt(c.data.refunded) : alpha(c.data.refunded, c.data.netuid)) : null;
      return {kind: "Cancel order", summary: `Order #${args.offer_id}${refund ? " · refunded " + refund : ""}`};
    }
    case "Staking.bond": return {kind: "Stake", summary: `Bonded ${silt(args.value)}`};
    case "Staking.bond_extra": return {kind: "Stake", summary: `Bonded ${silt(args.max_additional)} more`};
    case "Staking.unbond": return {kind: "Unstake", summary: `Unstaked ${silt(args.value)}`};
    case "Staking.withdraw_unbonded": { const w = ev("Withdrawn")[0]; return {kind: "Unstake", summary: w ? `Withdrew ${silt(w.data.amount)}` : "Withdrew unbonded SILT"}; }
    case "Staking.nominate": return {kind: "Nominate", summary: `Nominated ${args.targets.map(t => shortAddress(typeof t === "string" ? t : t.Id ?? Object.values(t)[0])).join(", ")}`};
    case "Staking.chill": return {kind: "Stop nominating", summary: "Stopped nominating; SILT stays staked"};
    case "Staking.set_payee": return {kind: "Reward destination", summary: typeof args.payee === "string" ? `Rewards: ${args.payee === "Staked" ? "added to stake" : args.payee.toLowerCase()}` : "Rewards: to another account"};
    case "Staking.payout_stakers": case "Staking.payout_stakers_by_page":
      return {kind: "Claim reward", summary: `Era ${args.era} for ${shortAddress(args.validator_stash)}`};
    case "AutoBuy.set_plan": return {kind: "Auto-buy", summary: args.plan.length ? "Auto-buy: " + args.plan.map(([n, p]) => `SN${n} ${p}%`).join(", ") : "Auto-buy off"};
    case "SubtensorModule.register_network": {
      const a = ev("NetworkAdded")[0], n = a ? (Array.isArray(a.data) ? a.data[0] : a.data.netuid ?? Object.values(a.data)[0]) : null;
      return {kind: "Register subnet", summary: n !== null ? `Registered SN${n}` : "Registered a subnet"};
    }
    case "SubtensorModule.stake_alpha": return {kind: "Stake alpha", summary: `${alpha(args.amount, args.netuid)} to ${shortAddress(args.hotkey)}`};
    case "SubtensorModule.unstake_alpha": return {kind: "Unstake alpha", summary: `${alpha(args.amount, args.netuid)} from ${shortAddress(args.hotkey)}`};
    default: return {kind: key, summary: pallet + " · " + method.replaceAll("_", " ")};
  }
}

// block: {height, hash, time, extrinsics: [{hash, signer, call}], events: decodeEvents output}
// errorName(dispatchError) → "Pallet.Error"
export function rowsForBlock(block, errorName = () => "failed") {
  const trades = [], activity = [], rewards = [];
  const byExtrinsic = new Map();
  block.events.forEach((e, i) => { e.i = i; if (e.extrinsic !== null) { if (!byExtrinsic.has(e.extrinsic)) byExtrinsic.set(e.extrinsic, []); byExtrinsic.get(e.extrinsic).push(e); } });

  for (const e of block.events) if (e.pallet === "OrderBook" && e.name === "Trade") {
    const d = e.data;
    trades.push({idx: e.i, netuid: d.netuid, price: d.price, alpha: d.alpha, silt: d.silt, side: d.taker_side, maker: d.maker, taker: d.taker, makerOffer: d.maker_offer_id, takerOffer: d.taker_offer_id});
  }

  block.extrinsics.forEach((x, i) => {
    const evs = byExtrinsic.get(i) ?? [];
    const failed = evs.find(e => e.pallet === "System" && e.name === "ExtrinsicFailed");
    const fee = evs.find(e => e.pallet === "TransactionPayment" && e.name === "TransactionFeePaid");
    if (x.signer) {
      const d = describe(x.call, evs);
      activity.push({account: x.signer, idx: i, seq: 0, hash: x.hash, kind: d.kind,
        summary: failed ? `${d.kind} failed: ${errorName(failed.data.dispatch_error)}` : d.summary, fee: fee?.data.actual_fee ?? null, failed: !!failed});
    }
    // Resting orders filled by someone else's transaction.
    evs.filter(e => e.pallet === "OrderBook" && e.name === "Trade" && e.data.maker !== x.signer).forEach((e, k) => {
      const d = e.data, sold = d.taker_side === "Buy";
      activity.push({account: d.maker, idx: i, seq: MAKER_SEQ * 1000 + k, hash: x.hash, kind: sold ? "Sell order filled" : "Buy order filled",
        summary: `${sold ? "Sold" : "Bought"} ${alpha(d.alpha, d.netuid)} for ${silt(d.silt)} at ${formatPrice(d.price)} · order #${d.maker_offer_id}`, fee: null, failed: false});
    });
    // Payouts: one Rewarded event per stash paid; the era comes from PayoutStarted.
    let era = null, validator = null;
    evs.forEach((e, k) => {
      if (e.pallet === "Staking" && e.name === "PayoutStarted") { era = e.data.era_index; validator = e.data.validator_stash; }
      if (e.pallet === "Staking" && e.name === "Rewarded" && era !== null) {
        rewards.push({account: e.data.stash, idx: e.i, era, validator, amount: e.data.amount});
        activity.push({account: e.data.stash, idx: i, seq: REWARD_SEQ * 1000 + k, hash: x.hash, kind: "Staking reward", summary: `Era ${era}: +${silt(e.data.amount)}`, fee: null, failed: false});
      }
    });
  });

  // Auto-buy runs in block initialization: credited alpha goes to each planner.
  block.events.filter(e => e.extrinsic === null && e.pallet === "AutoBuy" && e.name === "Credited").forEach((e, k) => {
    activity.push({account: e.data.who, idx: 1_000_000 + e.i, seq: k, hash: null, kind: "Auto-buy", summary: `Bought ${alpha(e.data.alpha, e.data.netuid)}${e.data.staked_to ? " · staked" : ""}`, fee: null, failed: false});
  });
  return {trades, activity, rewards};
}
