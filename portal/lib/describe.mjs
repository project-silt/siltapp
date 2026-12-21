// What a transaction did, in plain words, from its call and the events of its extrinsic. Shared by
// the indexer (Activity rows) and the portal's explorer pages.
import {formatAmount, formatPrice, shortAddress} from "./units.mjs";

const silt = g => formatAmount(BigInt(g)) + " SILT";
const alpha = (g, netuid) => formatAmount(BigInt(g)) + " SN" + netuid;
const sum = (xs, f) => xs.reduce((s, x) => s + BigInt(f(x)), 0n);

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
      // A swap fills up to its price guard. The pallet refunds the rest only at the crossing cap or as dust;
      // if the guard stopped it, the rest rests on the book as an open order.
      if (args.on_limit === "Cancel") return {kind: "Swap", summary: (got || "Nothing filled at your price") + (rests ? `; the rest is an open order at ${formatPrice(args.price)}` : got ? "" : "; refunded")};
      const at = formatPrice(args.price);
      const what = buy ? `Buy ${unit} at ${at} with ${silt(args.amount)}` : `Sell ${alpha(args.amount, args.netuid)} at ${at}`;
      return {kind: buy ? "Limit buy" : "Limit sell", summary: !trades.length ? `${what} · resting` : rests ? `${got}; the rest rests at ${at}` : got};
    }
    case "OrderBook.update_offer": {
      const amount = args.new_amount ?? args.amount, p = args.new_price ?? args.price;
      return {kind: "Edit order", summary: `Order #${args.offer_id ?? args.id} → ${amount !== undefined && amount !== null ? formatAmount(BigInt(amount)) : "same amount"} at ${p ? formatPrice(p) : "same price"}`};
    }
    case "Utility.batch": case "Utility.batch_all": case "Utility.force_batch": {
      // Several calls in one transaction: name what's inside ("Edit order ×4").
      const inner = (args.calls ?? []).map(c => { const [p] = Object.keys(c); const [m] = Object.keys(c[p]); return describe({pallet: p, method: m, args: c[p][m]}, []).kind; });
      const counts = new Map(); for (const k of inner) counts.set(k, (counts.get(k) ?? 0) + 1);
      return {kind: "Batch", summary: `${inner.length} call${inner.length === 1 ? "" : "s"}: ` + [...counts].map(([k, n]) => n > 1 ? `${k} ×${n}` : k).join(", ")};
    }
    case "Sudo.sudo": case "Sudo.sudo_unchecked_weight": {
      const c = args.call ?? {}; const [p] = Object.keys(c); const m = p ? Object.keys(c[p] ?? {})[0] : null;
      return {kind: "Root call", summary: p ? (p === "System" && m === "set_code" ? "Runtime upgrade" : describe({pallet: p, method: m, args: c[p][m] ?? {}}, events).summary) : "Root call"};
    }
    case "Timestamp.set": return {kind: "Block time", summary: new Date(Number(args.now)).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC")};
    case "OrderBook.cancel_offer": {
      const c = ev("OfferClosed")[0];
      const refund = c ? (c.data.side === "Buy" ? silt(c.data.refunded) : alpha(c.data.refunded, c.data.netuid)) : null;
      return {kind: "Cancel order", summary: `Order #${args.offer_id}${refund ? " · refunded " + refund : ""}`};
    }
    case "Staking.bond": return {kind: "Stake", summary: `Bonded ${silt(args.value)}`};
    case "Staking.bond_extra": return {kind: "Stake", summary: `Bonded ${silt(args.max_additional)} more`};
    case "Staking.unbond": return {kind: "Unstake", summary: `Unstaked ${silt(args.value)}`};
    case "Staking.withdraw_unbonded": { const w = ev("Withdrawn")[0]; return {kind: "Unstake", summary: w ? `Withdrew ${silt(w.data.amount)}` : "Withdrew unbonded SILT"}; }
    case "Staking.nominate": return {kind: "Stake behind", summary: `Nominated ${args.targets.map(t => shortAddress(typeof t === "string" ? t : t.Id ?? Object.values(t)[0])).join(", ")}`};
    case "Staking.chill": return {kind: "Stop backing", summary: "Stopped backing; SILT stays staked"};
    case "Staking.set_payee": return {kind: "Reward destination", summary: typeof args.payee === "string" ? `Rewards: ${args.payee === "Staked" ? "added to stake" : args.payee.toLowerCase()}` : "Rewards: to another account"};
    case "Staking.payout_stakers": case "Staking.payout_stakers_by_page":
      return {kind: "Claim reward", summary: `Round ${args.era} for ${shortAddress(args.validator_stash)}`};
    case "SubtensorModule.register_network": {
      const a = ev("NetworkAdded")[0], n = a ? (Array.isArray(a.data) ? a.data[0] : a.data.netuid ?? Object.values(a.data)[0]) : null;
      return {kind: "Register subnet", summary: n !== null ? `Registered SN${n}` : "Registered a subnet"};
    }
    case "SubtensorModule.stake_alpha": return {kind: "Stake subnet token", summary: `${alpha(args.amount, args.netuid)} to ${shortAddress(args.hotkey)}`};
    case "SubtensorModule.unstake_alpha": return {kind: "Unstake subnet token", summary: `${alpha(args.amount, args.netuid)} from ${shortAddress(args.hotkey)}`};
    case "Balances.transfer_keep_alive": case "Balances.transfer_allow_death": case "Balances.transfer_all": {
      const t = ev("Transfer")[0];
      const to = t?.data.to ?? (typeof args.dest === "string" ? args.dest : args.dest?.Id ?? null);
      return {kind: "Transfer", summary: `Sent ${t ? silt(t.data.amount) : args.value !== undefined ? silt(args.value) : "SILT"}${to ? " to " + shortAddress(to) : ""}`};
    }
    default: return {kind: key, summary: pallet + " · " + method.replaceAll("_", " ")};
  }
}
