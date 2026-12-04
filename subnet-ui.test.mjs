import test from "node:test";
import assert from "node:assert/strict";
import {recordedRewards} from "./subnet-ui.mjs";

function snapshot(rounding=0) {
  return {payout:{
    ownerAward:"18",minerAward:"41",grossValidatorDividend:"41",issued:"100",
    ownerBalance:{before:"9007199254740993",after:"9007199254741011"},
    positions:{miner:{before:"7",after:"48"},validator:{before:"9",after:"45"},staker:{before:"2",after:String(7-rounding)}},
    positionDeltas:{miner:"41",validator:"36",staker:String(5-rounding)}
  }};
}
test("epoch roles are exact grains; gross validator dividends include backing and commission",()=>{
  const r=recordedRewards(snapshot());
  assert.deepEqual(r.map(x=>[x.role,x.change]),[["miner",41n],["validator",36n],["staker",5n],["owner",18n]]);
  assert.equal(recordedRewards(snapshot(1))[2].change,4n);
});
test("unreconciled or imprecise position snapshots fail closed",()=>{
  const v=snapshot();v.payout.ownerBalance.after="90";
  assert.throws(()=>recordedRewards(v),/Owner balance/);
  assert.throws(()=>recordedRewards(snapshot(4)),/dividend/);
  const bad=snapshot();bad.payout.issued=Number.MAX_SAFE_INTEGER+1;
  assert.throws(()=>recordedRewards(bad),/grain amount/);
});
