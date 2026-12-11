// The subnet registration cost and how it falls (runtime: max(2 × last paid − last paid × elapsed ÷
// interval, 1 SILT)). It is recomputed from the chain's own figures as blocks pass, so "next drop"
// is exact rather than a guess.
import {h, clear, amount} from "../ui.mjs";
import {networkCostAt, blocksToFloor} from "../data/chain-read.mjs";

const span = ms => { const m = Math.round(ms / 60000); return m < 1 ? "under a minute" : m < 90 ? m + " min" : m < 48 * 60 ? (m / 60).toFixed(1).replace(/\.0$/, "") + " h" : Math.round(m / 1440) + " days"; };

/** The cost schedule as numbers for a moment `block`: price now, fall per block and per hour, time to the floor. */
export function costFacts(sch, block) {
  const now = networkCostAt(sch, block), perBlock = sch.interval && sch.lastBlock && now > sch.floor ? sch.paid / BigInt(sch.interval) : 0n;
  const perHour = perBlock * BigInt(Math.round(3600e3 / sch.blockMs)), toFloor = blocksToFloor(sch, block);
  return {now, perBlock, perHour, toFloorMs: toFloor * sch.blockMs, atFloor: now <= sch.floor, nextAfterRegistration: now * 2n};
}

/** A box that keeps itself current. `schedule` is registration().schedule. Returns {el, stop}. */
export function costBox(schedule, {compact = false} = {}) {
  const el = h("div.cost-box"); const started = Date.now();
  const draw = () => {
    if (!schedule) { clear(el, h("p.sub.small", "The registration schedule isn't available right now.")); return; }
    const block = schedule.block + Math.floor((Date.now() - started) / schedule.blockMs), f = costFacts(schedule, block), fall = f.atFloor ? null : amount(f.perHour, {dp: 3});
    clear(el, compact
      ? h("p.totals", h("b", "Registering a subnet: ", amount(f.now, {dp: 3}), " SILT"), f.atFloor ? " · at the 1 SILT floor" : [" · falls about ", fall, " SILT an hour, reaches the 1 SILT floor in ", span(f.toFloorMs)],
          " · each registration sets the next price at twice what was paid")
      : h("dl.quote",
          h("div", h("dt", "Burn now"), h("dd", h("b", amount(f.now, {dp: 4}) + " SILT"))),
          h("div", h("dt", "Next drop"), h("dd", f.atFloor ? "none: it's at the floor" : "every block: −" + amount(f.perBlock, {dp: 6}) + " SILT (about " + fall + " an hour)")),
          h("div", h("dt", "Reaches the 1 SILT floor"), h("dd", f.atFloor ? "now" : "in " + span(f.toFloorMs))),
          h("div", h("dt", "If someone registers now"), h("dd", "the next price is " + amount(f.nextAfterRegistration, {dp: 3}) + " SILT"))));
  };
  draw();
  const timer = setInterval(draw, 3000);
  return {el, stop: () => clearInterval(timer)};
}
