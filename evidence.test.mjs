import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";

const source = new URL("./evidence/stocktensor.json", import.meta.url);
const readRecord = async () => JSON.parse(await readFile(source, "utf8"));
const blockHash = /^0x[0-9a-f]{64}$/;

test("signed forecasts refer to the enrolled miner and the graded epoch", async () => {
  const r = await readRecord();
  const work = r.upstream;
  const grade = r.receipts.grade;
  assert.ok(work.bundle.tasks.length > 0);
  for (const task of work.bundle.tasks) {
    const answer = task.responses.find(x => x.miner === work.miner_hotkey);
    assert.ok(answer?.signature && answer.forecast);
    assert.ok(task.scores[work.miner_hotkey] && task.realised.answer);
  }
  assert.equal(r.gradeBinding.statement.genesis, r.genesis);
  assert.equal(r.gradeBinding.statement.block, grade.block);
  assert.equal(r.gradeBinding.statement.transaction, grade.tx_id);
  assert.equal(r.gradeBinding.statement.upstreamCommitment, work.commitment);
  assert.deepEqual(r.gradeRow, [[r.roles.miner.uid,65535]]);
  assert.equal(r.preGrade.gradedRows, 0);
  assert.ok(r.preGrade.height < grade.height && grade.height <= r.payout.height);
  for (const h of [r.genesis,grade.block,grade.extrinsic_hash,r.payout.hash,r.payout.parent]) assert.match(h,blockHash);
});

test("position changes, commission and liquid alpha reconcile at the measured blocks", async () => {
  const r = await readRecord();
  const p = r.payout;
  assert.equal(p.issued,p.ownerAward + p.minerAward + p.grossValidatorDividend);
  assert.equal(p.ownerBalance.after-p.ownerBalance.before,p.ownerAward);
  for (const role of ["miner","validator","staker"]) {
    assert.equal(p.positions[role].after-p.positions[role].before,p.positionDeltas[role]);
    assert.ok(p.positionDeltas[role] > 0);
  }
  assert.equal(p.positionDeltas.miner,p.minerAward);
  assert.ok(Math.abs(p.positionDeltas.staker+p.positionDeltas.validator-p.grossValidatorDividend)<=2);
  const c=p.validatorCommission;
  const takeQ32=(BigInt(c.take)<<32n)/BigInt(c.denominator);
  assert.equal(BigInt(c.amountGrains),BigInt(p.grossValidatorDividend)*takeQ32>>32n);
  assert.equal(c.afterGrains-c.beforeGrains,c.amountGrains);
  assert.equal(p.redemption.liquidAfter-p.redemption.liquidBefore,p.redemption.priorStake);
  assert.equal(p.redemption.priorStake,p.backerWithdrawal);
  assert.equal(p.redemption.remaining,0);
  assert.deepEqual(p.redemption.book,{before:{bids:0,asks:0},after:{bids:0,asks:0}});
  assert.equal(p.redemption.nextBlock.liquid,p.redemption.liquidAfter);
});

test("the second netuid stays registered with zero participants, weights or orders", async () => {
  const {netuid,quietSubnet:q}=await readRecord();
  assert.notEqual(q.netuid,netuid);
  assert.equal(q.policy.mode,"Null");
  assert.equal(q.ticker,"QUIET");
  assert.ok(q.height>=q.registration.height+q.policy.tempo);
  assert.deepEqual([q.memberCount,q.gradedRows,q.asks,q.bids],[0,0,0,0]);
  assert.match(q.hash,blockHash);
});
