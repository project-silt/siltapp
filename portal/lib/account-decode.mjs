// How the chain stores an account's balances and its staking ledger. Shared by the portal and the indexer (the indexer image ships lib/ only).
import {Scale} from "./scale.mjs";

export function decodeAccountInfo(wire) {
  if (!wire) return {nonce: 0, free: 0n, reserved: 0n, frozen: 0n};
  const s = new Scale(wire);
  const nonce = s.u32(); s.u32(); s.u32(); s.u32();
  return {nonce, free: s.u64(), reserved: s.u64(), frozen: s.u64()};
}
export function decodeLedger(wire) {
  if (!wire) return null;
  const s = new Scale(wire);
  const stash = s.account(), total = s.compact(), active = s.compact();
  const unlocking = s.vec(x => ({value: x.compact(), era: Number(x.compact())}), 64);
  return {stash, total, active, unlocking};
}
