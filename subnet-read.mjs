// Read the public runtime's subnet, epoch and delegation records at immutable block hashes.
import { accountId, blake2b128 } from "./vendor/address.mjs";
import { Reader, fromHex, query, subnetBurn, tickerBytes, toHex } from "./vendor/wallet-network.mjs";

const MAX_ROSTER = 512;
const MAX_GRADE_ROWS = 128;
const HASH = /^0x[0-9a-f]{64}$/;
// twox128("SiltDelegation") ++ twox128("Pools"), verified by the native custody decoder.
const POOLS = "0x103ee8456b2bd0d2bfa2115482b2ddc44c72016d74b63ae83d79b02efdb5528e";
const account = (r) => toHex(r.take(32));
const u16 = (r) => Number(r.int(2));
const u64 = (r) => String(r.u64());
const signed = (r, bytes) => BigInt.asIntN(bytes * 8, r.int(bytes));
const vec = (r, limit, read) => Array.from({ length: r.count(limit) }, () => read(r));
const digest = (r) => toHex(r.take(r.count(48)));
const text = (r) => new TextDecoder("utf-8", { fatal: true }).decode(r.take(r.count(8192)));
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};
function variant(choices, r) {
  const choice = choices[r.byte()];
  check(choice !== undefined, "Unrecognized subnet record. Refresh with a compatible explorer.");
  return choice;
}
function uint64(n) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}
function config(r) {
  const mode = variant(["Yuma", "Null", "Yuma liquid"], r);
  if (mode === "Yuma liquid") {
    r.take(6);
    variant(["Auto", "Current", "Previous"], r);
  }
  const tempo = r.u32();
  r.take(2 + 4 + 4 + 2 + 2);
  return { mode, tempo };
}
function policy(r) {
  const kind = variant(["Dot product", "Program", "Review panel", "Epoch"], r);
  if (kind === "Epoch") return config(r);
  if (kind === "Program") {
    r.byte();
    vec(r, 127, () => {
      const instruction = r.byte();
      check(instruction <= 8, "Unknown program instruction.");
      if (instruction === 0) r.byte();
      if (instruction === 1) r.take(8);
    });
  }
  if (kind === "Review panel") {
    text(r);
    vec(r, 31, account);
    r.byte();
  }
  return { mode: kind };
}
function assignment(r) {
  switch (variant(["dot", "program", "review"], r)) {
    case "dot": {
      const left = vec(r, 64, () => signed(r, 4));
      const right = vec(r, 64, () => signed(r, 4));
      return "Dot product of [" + left.join(", ") + "] and [" + right.join(", ") + "]";
    }
    case "program":
      return "Program inputs [" + vec(r, 32, () => signed(r, 8)).join(", ") + "]";
    case "review":
      return "Brief " + digest(r);
  }
}
function output(r) {
  return variant(["integer", "artifact"], r) === "integer" ? String(signed(r, 16)) : digest(r);
}
const verdict = (r) => variant(["accepted", "rejected", "expired"], r);
function admission(r) {
  const kind = variant(["open", "fee", "work"], r);
  if (kind === "fee") {
    variant(["SILT", "alpha"], r);
    r.u64();
  }
  if (kind === "work") r.byte();
  if (kind !== "open") r.opt(() => r.u32());
}
function addReward(rows, role, recipient, amount, basis, through) {
  if (amount !== "0") rows.push({ role, account: recipient, amountGrains: amount, basis, through });
}
function readSubnetBody(r) {
  const owner = account(r),
    born = r.u32(),
    registrationBurnGrains = u64(r);
  r.u64(); // lot size, also checked by the market reader
  const fixed = r.flag(),
    version = r.u32(),
    rule = policy(r);
  const splitBps = { miner: u16(r), validator: u16(r), owner: u16(r) };
  check(Object.values(splitBps).reduce((a, b) => a + b, 0) === 10000, "Invalid subnet reward split.");
  admission(r);
  r.u32();
  const issuedGrains = u64(r);
  r.u64();
  const work = [],
    grades = [],
    rewards = [];
  r.opt(() => {
    const id = u64(r);
    r.u32();
    const worker = account(r);
    r.u32();
    const label = "Task " + id + " · " + assignment(r);
    r.take(3 * 8);
    work.push({ label, worker, submission: r.opt(() => output(r)), block: null });
    for (const [validator, accepted] of vec(r, 31, () => [account(r), r.flag()])) {
      grades.push({
        validator,
        miner: worker,
        weight: accepted ? 1 : 0,
        label: accepted ? "Accepted" : "Rejected",
        block: null,
        mechanism: null,
      });
    }
  });
  r.opt(() => {
    const id = u64(r);
    r.u32();
    const worker = account(r),
      submission = r.opt(() => output(r)),
      decision = verdict(r),
      h = r.u32();
    r.u64();
    r.u64(); // minted, bounty (denominated in SILT)
    work.push({ label: "Settled task " + id + " · " + decision, worker, submission, block: h });
    addReward(rewards, "miner", worker, u64(r), "Task miner allocation", h);
    addReward(rewards, "reviewers", null, u64(r), "Total reviewer allocation", h);
    addReward(rewards, "owner", null, u64(r), "Task owner allocation", h);
    r.u64();
  });
  r.opt(() => {
    const id = u64(r);
    r.u32();
    digest(r);
    r.u32();
    r.u32();
    const jobs = vec(r, 32, () => ({ worker: account(r), assignment: assignment(r) }));
    const outputs = vec(r, 32, () => r.opt(() => output(r)));
    const weights = vec(r, 32, u64);
    check(jobs.length === outputs.length && jobs.length === weights.length, "Invalid round roster.");
    for (const [i, job] of jobs.entries())
      work.push({
        label: "Round " + id + " · " + job.assignment,
        worker: job.worker,
        submission: outputs[i],
        block: null,
      });
    for (const [validator, positive] of vec(r, 31, () => [account(r), r.flag()])) {
      grades.push({
        validator,
        miner: null,
        weight: positive ? 1 : 0,
        label: positive ? "Positive round ballot" : "Zero round ballot",
        block: null,
        mechanism: null,
      });
    }
  });
  r.opt(() => {
    const id = u64(r);
    r.u32();
    digest(r);
    const h = r.u32();
    const decision = verdict(r);
    const basis = "Round " + id + " · " + decision;
    for (const [addr, amt] of vec(r, 32, () => [account(r), u64(r)])) addReward(rewards, "miner", addr, amt, basis, h);
    for (const [addr, amt] of vec(r, 31, () => [account(r), u64(r)]))
      addReward(rewards, "reviewers", addr, amt, basis, h);
    addReward(rewards, "owner", null, u64(r), basis, h);
    r.u64();
  });
  r.u64();
  r.u64();
  r.done();
  return {
    owner,
    born,
    registrationBurnGrains,
    fixed,
    version,
    ...rule,
    splitBps,
    issuedGrains,
    work,
    grades,
    rewards,
  };
}

function readEpoch(r, mechanism) {
  const epoch = r.opt(() => {
    r.opt(() => {
      r.u32();
      config(r);
      r.u32();
    });
    const rules = config(r);
    const through = r.u32();
    r.take(r.count(MAX_ROSTER) * 2);
    // Dense weight matrices grow quadratically with UIDs. Store only the rows that
    // fit on the page while still consuming and checking the complete SCALE value.
    let gradeCount = 0;
    const grades = [];
    const members = vec(r, MAX_ROSTER, () =>
      r.opt(() => {
        const validator = account(r);
        r.u32();
        const updated = r.u32();
        r.flag();
        const count = r.count(MAX_ROSTER + 1);
        gradeCount += count;
        const visible = Math.min(count, MAX_GRADE_ROWS - grades.length);
        for (let i = 0; i < visible; i++)
          grades.push({ validator, targetUid: u16(r), weight: u16(r), block: updated, mechanism });
        r.take((count - visible) * 4);
        r.take(r.count(MAX_ROSTER) * 2);
        return validator;
      })
    );
    for (const grade of grades) {
      grade.miner = members[grade.targetUid] ?? null;
      grade.label =
        grade.targetUid === 65535
          ? "Burn target"
          : grade.miner
          ? "Published weight"
          : "Unoccupied UID " + grade.targetUid;
    }
    const last = r.opt(() => {
      const cutoff = r.u32(),
        scheduledGrains = u64(r),
        issuedGrains = u64(r),
        ownerGrains = u64(r);
      const payouts = vec(r, MAX_ROSTER, () => ({ operator: account(r), mined: u64(r), dividend: u64(r) }));
      return { through: cutoff, scheduledGrains, issuedGrains, ownerGrains, payouts };
    });
    return { ...rules, through, grades, gradeCount, last };
  });
  r.done();
  return epoch;
}

export async function resolveSubnet(s, ref, byTicker = false) {
  const val = String(ref);
  if (!byTicker && /^(?:SN)?(0|[1-9][0-9]{0,19})$/i.test(val)) {
    const n = BigInt(val.replace(/^SN/i, ""));
    if (!n || n > 0xffffffffffffffffn) return null;
    const r = await query(s, 23, uint64(n), 24);
    const symbol = r.opt(() => r.ticker());
    r.done();
    return symbol ? { symbol, netuid: String(n) } : null;
  }
  const symbol = val.toUpperCase(),
    asset = tickerBytes(symbol);
  const r = await query(s, 22, asset, 23);
  const netuid = r.opt(() => u64(r));
  r.done();
  return netuid === null ? null : { symbol, netuid };
}

export async function subnetDetail(s, identity) {
  const { symbol } = identity,
    asset = tickerBytes(symbol);
  const [body, burn] = await Promise.all([query(s, 3, asset).then(readSubnetBody), subnetBurn(s, asset)]);
  check(body.issuedGrains === String(burn.issued), "Subnet supply records disagree at this block.");
  const data = {
    ...identity,
    genesis: s.genesis,
    hash: s.at,
    height: s.height,
    ...body,
    burnedGrains: String(burn.burned),
    circulatingGrains: String(burn.circulating),
    epochThrough: null,
    coverage: [],
  };
  if (body.tempo !== undefined) {
    const split = await query(s, 90, asset);
    const shares = vec(split, 8, u16);
    split.opt(() => {
      vec(split, 8, u16);
      split.u32();
    });
    split.done();
    check(shares.length > 0 && shares.reduce((a, b) => a + b, 0) === 65535, "Invalid mechanism split.");
    let totalGrades = 0;
    for (let id = 0; id < shares.length; id++) {
      const state = readEpoch(await query(s, 91, [...asset, id]), id);
      check(state, "Missing active scoring mechanism.");
      totalGrades += state.gradeCount;
      data.grades.push(...state.grades.slice(0, MAX_GRADE_ROWS - data.grades.length));
      if (id === 0 && state.last) {
        const offset = data.rewards.length;
        const receipt = state.last;
        check(receipt.through <= s.height, "Epoch receipt exceeds selected block height.");
        data.epochThrough = receipt.through;
        for (const p of receipt.payouts) {
          addReward(
            data.rewards,
            "miner",
            p.operator,
            p.mined,
            "Miner income credited for this operator",
            receipt.through
          );
          addReward(
            data.rewards,
            "validator",
            p.operator,
            p.dividend,
            "Gross dividend before commission and backing shares",
            receipt.through
          );
        }
        addReward(data.rewards, "owner", null, receipt.ownerGrains, "Epoch owner allocation", receipt.through);
        for (const row of data.rewards.slice(offset)) row.source = "epoch";
      }
    }
    data.coverage.push(
      "Epoch weights are the latest published rows at the displayed block. An individual job or private grade may be held by the subnet operator. Rewards cover the entire settled epoch."
    );
    if (totalGrades > data.grades.length)
      data.coverage.push("Showing " + data.grades.length + " of " + totalGrades + " published weights.");
  }
  if (data.epochThrough !== null) {
    try {
      data.settlement = await settlementBlock(s, asset, data.epochThrough);
      const credit = data.settlement;
      for (const row of data.rewards) {
        if (row.source === "epoch") {
          row.settlementHeight = credit.height;
          row.settlementHash = credit.hash;
        }
      }
      const post = { ...s, at: credit.hash };
      const [parentOwner, paidOwner, block] = await Promise.all([
        query({ ...s, at: credit.parentHash }, 3, asset).then(account),
        query(post, 3, asset).then(account),
        s.call("chain_getBlock", credit.hash),
      ]);
      // A stage-only block cannot contain a signed custody change. Other blocks
      // still show the exact owner allocation without inferring a beneficiary.
      if (parentOwner === paidOwner && block?.block?.extrinsics?.length === 1) {
        for (const row of data.rewards) if (row.source === "epoch" && row.role === "owner") row.account = paidOwner;
      }
    } catch {
      data.coverage.push(
        "The archive could not verify every historical settlement detail. The latest receipt is shown at the selected block."
      );
    }
  }
  if (data.rewards.some((x) => x.role === "owner" && !x.account))
    data.coverage.push("The receipt records an owner allocation. Its beneficiary address is unverified.");
  return data;
}

async function receiptThrough(s, asset) {
  // MinerEpochIncome exposes the receipt boundary in a small, fixed-width reply.
  // Any account yields the same boundary, even when its own miner income is zero.
  const r = await query(s, 29, [...asset, ...new Uint8Array(32)], 30);
  const result = r.opt(() => {
    const t = r.u32();
    r.take(6 * 8);
    return t;
  });
  r.done();
  return result;
}

async function settlementBlock(s, asset, through) {
  if (through === null) return null;
  let lo = through,
    hi = s.height;
  check(Number.isSafeInteger(lo) && lo > 0 && lo <= hi, "Invalid receipt boundary.");
  const at = async (h) => {
    const id = h === s.height ? s.at : await s.call("chain_getBlockHash", h);
    check(HASH.test(id), "Settlement block is unavailable in this archive.");
    return id;
  };
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    const value = await receiptThrough({ ...s, at: await at(mid) }, asset);
    check(value === null || value <= through, "Settlement archive changed. Refresh the subnet.");
    if (value === through) hi = mid;
    else lo = mid + 1;
  }
  const hash = await at(lo),
    header = await s.call("chain_getHeader", hash);
  check(Number(header?.number) === lo && HASH.test(header.parentHash), "Missing settlement ancestry.");
  const [actual, previous, canonicalTip] = await Promise.all([
    receiptThrough({ ...s, at: hash }, asset),
    receiptThrough({ ...s, at: header.parentHash }, asset),
    s.call("chain_getBlockHash", s.height),
  ]);
  check(
    canonicalTip === s.at && actual === through && (previous === null || previous < through),
    "Cannot verify the receipt at two adjacent blocks."
  );
  return { through, height: lo, hash, parentHash: header.parentHash };
}
function poolStorageKey(asset, validator) {
  const mapKey = (bytes) => toHex(blake2b128(bytes)).slice(2) + toHex(bytes).slice(2);
  return POOLS + mapKey(Uint8Array.from(asset)) + mapKey(fromHex(validator));
}

async function poolCommission(s, key) {
  const raw = await s.call("state_getStorage", key, s.at);
  if (raw === null) return null; // This operator has no historical commission ledger at this hash.
  const r = new Reader(raw);
  r.take(2 + 4 + 8 + 16);
  const n = r.u64();
  r.done();
  return n;
}
async function memberPosition(s, asset, holder, validator) {
  const r = await query(s, 14, [...asset, ...fromHex(holder), ...fromHex(validator)], 15);
  const stakeGrains = u64(r);
  const shares = String(r.int(16));
  const depositedGrains = String(r.int(16)),
    withdrawnGrains = String(r.int(16)),
    earnedGrains = String(r.int(16));
  r.u64();
  r.done();
  return { stakeGrains, shares, depositedGrains, withdrawnGrains, earnedGrains };
}

export async function subnetPosition(s, symbol, who, op) {
  const holder = "0x" + accountId(who),
    validator = "0x" + accountId(op),
    asset = tickerBytes(symbol);
  const id = await resolveSubnet(s, symbol, true);
  check(id, "Subnet is not registered at this block.");
  const poolKey = poolStorageKey(asset, validator);
  const [current, commission, through] = await Promise.all([
    memberPosition(s, asset, holder, validator),
    poolCommission(s, poolKey),
    receiptThrough(s, asset),
  ]);
  const data = {
    ...current,
    holder,
    validator,
    symbol,
    hash: s.at,
    height: s.height,
    commissionEarnedGrains: commission === null ? null : String(commission),
    window: null,
    windowUnavailable: false,
  };
  if (through === null) return data;
  try {
    const window = await settlementBlock(s, asset, through);
    const previous = { ...s, at: window.parentHash },
      settled = { ...s, at: window.hash };
    const [before, after, commissionBefore, commissionAfter] = await Promise.all([
      memberPosition(previous, asset, holder, validator),
      memberPosition(settled, asset, holder, validator),
      poolCommission(previous, poolKey),
      poolCommission(settled, poolKey),
    ]);
    data.window = {
      ...window,
      stakeBeforeGrains: before.stakeGrains,
      stakeAfterGrains: after.stakeGrains,
      claimChangeGrains: String(BigInt(after.stakeGrains) - BigInt(before.stakeGrains)),
      unchangedSharesAndPrincipal:
        before.shares === after.shares &&
        before.depositedGrains === after.depositedGrains &&
        before.withdrawnGrains === after.withdrawnGrains,
      stakeEarnedChangeGrains: String(BigInt(after.earnedGrains) - BigInt(before.earnedGrains)),
      commissionChangeGrains: commissionAfter === null ? null : String(commissionAfter - (commissionBefore ?? 0n)),
    };
  } catch {
    // Current state is still verifiable on a pruned observer.
    data.windowUnavailable = true;
  }
  return data;
}
