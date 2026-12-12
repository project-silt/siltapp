// The subnet registration cost and how it falls (runtime: max(2 × last paid − last paid × elapsed ÷
// interval, 1 SILT)). It is recomputed from the chain's own figures as blocks pass, so "next drop"
// is exact rather than a guess.
import {h, clear, amount, blockDate} from "../ui.mjs";
import {networkCostAt, blocksToFloor, nextAllowedBlock} from "../data/chain-read.mjs";

const span = ms => { const m = Math.round(ms / 60000); return m < 1 ? "under a minute" : m < 90 ? m + " min" : m < 48 * 60 ? (m / 60).toFixed(1).replace(/\.0$/, "") + " h" : Math.round(m / 1440) + " days"; };

/** The cost schedule as numbers for a moment `block`: price now, fall per block and per hour, time to the floor. */
export function costFacts(sch, block) {
  const now = networkCostAt(sch, block), perBlock = sch.interval && sch.lastBlock && now > sch.floor ? sch.paid / BigInt(sch.interval) : 0n;
  const perHour = perBlock * BigInt(Math.round(3600e3 / sch.blockMs)), toFloor = blocksToFloor(sch, block);
  const allowedAt = sch.spacing ? nextAllowedBlock(sch) : 0, waitBlocks = Math.max(0, allowedAt - block);
  return {allowedAt, waitBlocks, waitMs: waitBlocks * sch.blockMs, now, perBlock, perHour, toFloorMs: toFloor * sch.blockMs, atFloor: now <= sch.floor, nextAfterRegistration: now * 2n};
}

/** A box that keeps itself current. `schedule` is registration().schedule. Returns {el, stop}. */
export function costBox(schedule, {compact = false} = {}) {
  const el = h("div.cost-box"); const started = Date.now();
  const draw = () => {
    if (!schedule) { clear(el, h("p.sub.small", "The registration schedule isn't available right now.")); return; }
    const block = schedule.block + Math.floor((Date.now() - started) / schedule.blockMs), f = costFacts(schedule, block), fall = f.atFloor ? null : amount(f.perHour, {dp: 3});
    clear(el, compact
      ? h("p.totals", h("b", "Registering a subnet: ", amount(f.now, {dp: 3}), " SILT"), f.atFloor ? " · at the " + amount(schedule.floor, {dp: 4}) + " SILT floor" : [" · falls to " + amount(schedule.floor, {dp: 4}) + " SILT over the next ", span(f.toFloorMs)],
          !schedule.spacing ? "" : f.waitBlocks ? " · next subnet can be registered in " + span(f.waitMs) : " · open for a new subnet now")
      : h("dl.quote",
          h("div", h("dt", "Burn now"), h("dd", h("b", amount(f.now, {dp: 4}) + " SILT"))),
          h("div", h("dt", "Next drop"), h("dd", f.atFloor ? "none: it's at the floor" : "falls every block: −" + amount(f.perBlock, {dp: 6}) + " SILT (about " + fall + " an hour)")),
          h("div", h("dt", "Reaches the " + amount(schedule.floor, {dp: 4}) + " SILT floor"), h("dd", f.atFloor ? "now" : ["in " + span(f.toFloorMs) + " · ", new Date(Date.now() + f.toFloorMs).toISOString().slice(0, 10)])),
          ...(!schedule.spacing ? [] : [h("div", h("dt", "Next subnet can be registered"), h("dd", f.waitBlocks ? [h("b", "block " + f.allowedAt.toLocaleString("en-US")), " · " + blockDate(f.allowedAt, {best: block}, schedule.blockMs) + ", in about " + span(f.waitMs)] : h("b", "now"))),
          h("div", h("dt", "Limit"), h("dd", "one new subnet a day for the whole network (" + schedule.spacing.toLocaleString("en-US") + " blocks)"))]),
          h("div", h("dt", "If someone registers now"), h("dd", "the next price is " + amount(f.nextAfterRegistration, {dp: 3}) + " SILT"))));
  };
  draw();
  const timer = setInterval(draw, 3000);
  return {el, stop: () => clearInterval(timer)};
}
