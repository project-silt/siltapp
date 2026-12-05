import {Reader} from "./vendor/wallet-network.mjs";

// SCALE DigestItem::PreRuntime("SILT", (unix_millis: u64, difficulty: u32)).
export function miningTimestamp(logs) {
  const entries = logs.filter(log => /^0x0653494c5430/i.test(log));
  if (entries.length !== 1) throw new Error("Mining block has no unique SILT time digest.");
  const reader = new Reader("0x" + entries[0].slice(14));
  const millis = Number(reader.u64());
  if (!Number.isSafeInteger(millis) || reader.u32() === 0) throw new Error("Invalid mining clock or difficulty.");
  reader.done();
  return millis;
}
