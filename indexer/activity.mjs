// Turns one finalized block (decoded extrinsics and events) into rows for the store: trades,
// per-account activity in plain words, and staking rewards. Kinds match the portal's filters
// (Activity: trades = swap/buy/sell, orders = order, staking = stake/nominat/reward,
// subnets = subnet).
import {formatAmount, formatPrice, shortAddress} from "../portal/lib/units.mjs";
import {describe} from "../portal/lib/describe.mjs";
export {describe};

const silt = g => formatAmount(BigInt(g)) + " SILT";
const alpha = (g, netuid) => formatAmount(BigInt(g)) + " SN" + netuid;
const sum = (xs, f) => xs.reduce((s, x) => s + BigInt(f(x)), 0n);
// A signed change to what an account holds, from the events: [{asset: "SILT" | "SN<netuid>", amount: "<signed grains>"}].
// Fees are not in it (they have their own field). Sums per asset; zero sums are dropped.
const changeOf = list => {
  const m = new Map();
  for (const [asset, amt] of list) m.set(asset, (m.get(asset) ?? 0n) + BigInt(amt));
  const out = [...m].filter(([, v]) => v !== 0n).map(([asset, v]) => ({asset, amount: String(v)}));
  return out.length ? out : null;
};
const MAKER_SEQ = 1, REWARD_SEQ = 2, RECEIVED_SEQ = 3;

// block: {height, hash, time, extrinsics: [{hash, signer, call}], events: decodeEvents output}
// errorName(dispatchError) → "Pallet.Error"
export function rowsForBlock(block, errorName = () => "failed") {
  const trades = [], activity = [], rewards = [], changes = [];
  const byExtrinsic = new Map();
  block.events.forEach((e, i) => { e.i = i; if (e.extrinsic !== null) { if (!byExtrinsic.has(e.extrinsic)) byExtrinsic.set(e.extrinsic, []); byExtrinsic.get(e.extrinsic).push(e); } });

  for (const e of block.events) if (e.pallet === "OrderBook" && e.name === "Trade") {
    const d = e.data;
    trades.push({idx: e.i, netuid: d.netuid, price: d.price, alpha: d.alpha, silt: d.silt, side: d.taker_side, maker: d.maker, taker: d.taker, makerOffer: d.maker_offer_id, takerOffer: d.taker_offer_id});
  }

  // Changes to a subnet's emission split and on/off switch (shown on the subnet's Emission tab).
  for (const e of block.events) {
    if (e.pallet === "SubtensorModule" && e.name === "SubnetEmissionWeightsSet" && e.data?.weights) {
      const w = [...e.data.weights].map(BigInt), sum = w.reduce((a, b) => a + b, 0n);
      if (sum > 0n && w.length === 5) { const pct = i => Number(w[i] * 100000n / sum) / 1000; changes.push({netuid: Number(e.data.netuid), idx: e.i, kind: "split", data: {burn: pct(0), recycle: pct(1), owner: pct(2), validators: pct(3), miners: pct(4)}}); }
    }
    if (e.pallet === "AdminUtils" && e.name === "SubnetEmissionEnabledSet") changes.push({netuid: Number(e.data.netuid), idx: e.i, kind: "enabled", data: {enabled: !!e.data.enabled}});
  }
  block.extrinsics.forEach((x, i) => {
    const evs = byExtrinsic.get(i) ?? [];
    const failed = evs.find(e => e.pallet === "System" && e.name === "ExtrinsicFailed");
    const fee = evs.find(e => e.pallet === "TransactionPayment" && e.name === "TransactionFeePaid");
    // A batch that ran but had a step fail still reports ExtrinsicSuccess: record how many steps failed.
    const itemFailed = evs.filter(e => e.pallet === "Utility" && e.name === "ItemFailed").length;
    const interrupted = evs.find(e => e.pallet === "Utility" && e.name === "BatchInterrupted");
    const partial = failed ? null : itemFailed ? {failed: itemFailed, total: itemFailed + evs.filter(e => e.pallet === "Utility" && e.name === "ItemCompleted").length}
      : interrupted ? {failed: 1, total: Number(interrupted.data.index) + 1} : null;
    if (x.signer) {
      const d = describe(x.call, evs);
      const mine = [], sentTo = new Set();
      for (const e of evs) {
        const v = e.data;
        if (e.pallet === "Balances" && e.name === "Transfer" && v.from === x.signer && v.to !== x.signer) { mine.push(["SILT", -BigInt(v.amount)]); sentTo.add(v.to); }
        else if (e.pallet === "Staking" && e.name === "Bonded" && v.stash === x.signer) mine.push(["SILT", -BigInt(v.amount)]);
        else if (e.pallet === "Staking" && e.name === "Withdrawn" && v.stash === x.signer) mine.push(["SILT", BigInt(v.amount)]);
        else if (e.pallet === "OrderBook" && e.name === "Trade" && v.taker === x.signer) {
          const buy = v.taker_side === "Buy";
          mine.push(["SILT", buy ? -BigInt(v.silt) : BigInt(v.silt)], ["SN" + v.netuid, buy ? BigInt(v.alpha) : -BigInt(v.alpha)]);
        }
      }
      activity.push({account: x.signer, idx: i, seq: 0, hash: x.hash, kind: d.kind,
        summary: failed ? `${d.kind} failed: ${errorName(failed.data.dispatch_error)}` : d.summary, fee: fee?.data.actual_fee ?? null, failed: !!failed, partial, change: failed ? null : changeOf(mine),
        // The other side of a plain transfer, in full: set only when the transaction paid exactly one account.
        from: !failed && sentTo.size === 1 ? x.signer : null, to: !failed && sentTo.size === 1 ? [...sentTo][0] : null});
    }
    // Resting orders filled by someone else's transaction.
    evs.filter(e => e.pallet === "OrderBook" && e.name === "Trade" && e.data.maker !== x.signer).forEach((e, k) => {
      const d = e.data, sold = d.taker_side === "Buy";
      activity.push({account: d.maker, idx: i, seq: MAKER_SEQ * 1000 + k, hash: x.hash, kind: sold ? "Sell order filled" : "Buy order filled",
        summary: `${sold ? "Sold" : "Bought"} ${alpha(d.alpha, d.netuid)} for ${silt(d.silt)} at ${formatPrice(d.price)} · order #${d.maker_offer_id}`, fee: null, failed: false,
        change: changeOf([["SILT", sold ? BigInt(d.silt) : -BigInt(d.silt)], ["SN" + d.netuid, sold ? -BigInt(d.alpha) : BigInt(d.alpha)]])});
    });
    // Money received. Read from the events, not the call, so a transfer inside a batch, proxy or multisig counts too.
    // A transaction that traded on the order book is skipped: the other side already gets a "filled" row, and
    // the order book's own payouts are not gifts.
    if (!evs.some(e => e.pallet === "OrderBook" && e.name === "Trade")) {
      const got = [];
      for (const e of evs) {
        const d = e.data;
        if (e.pallet === "Balances" && e.name === "Transfer") got.push([d.to, d.from, `${silt(d.amount)}`, ["SILT", d.amount]]);
        else if (e.pallet === "SubtensorModule" && e.name === "AlphaTransferred") got.push([d.to, d.from, alpha(d.amount, d.netuid), ["SN" + d.netuid, d.amount]]);
        else if (e.pallet === "SubtensorModule" && e.name === "StakeTransferred" && Array.isArray(d)) got.push([d[1], d[0], `${silt(d[5])} of stake (SN${d[3]}${d[3] === d[4] ? "" : " → SN" + d[4]})`]);
        else if (e.pallet === "SubtensorModule" && e.name === "StakeAndHotkeyTransferred") got.push([d.destination_coldkey, d.origin_coldkey, `${silt(d.amount)} of stake (SN${d.origin_netuid})`]);
        else if (e.pallet === "SubtensorModule" && e.name === "AllBalanceUnstakedAndTransferredToNewColdkey") got.push([d.new_coldkey, d.current_coldkey, silt(d.total_balance)]);
      }
      got.forEach(([to, from, what, chg], k) => { if (to && from && to !== from) activity.push({account: to, idx: i, seq: RECEIVED_SEQ * 1000 + k, hash: x.hash, kind: "Received", summary: `Received ${what} from ${shortAddress(from)}`, fee: null, failed: false, from, to, change: chg ? changeOf([chg]) : null}); });
    }
    // Payouts: one Rewarded event per stash paid; the era comes from PayoutStarted.
    let era = null, validator = null;
    evs.forEach((e, k) => {
      if (e.pallet === "Staking" && e.name === "PayoutStarted") { era = e.data.era_index; validator = e.data.validator_stash; }
      if (e.pallet === "Staking" && e.name === "Rewarded" && era !== null) {
        rewards.push({account: e.data.stash, idx: e.i, era, validator, amount: e.data.amount});
        activity.push({account: e.data.stash, idx: i, seq: REWARD_SEQ * 1000 + k, hash: x.hash, kind: "Staking reward", summary: `Round ${era}: +${silt(e.data.amount)}`, fee: null, failed: false, change: changeOf([["SILT", e.data.amount]])});
      }
    });
  });
  return {trades, activity, rewards, changes};
}
