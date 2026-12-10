// Checks that portal/lib/calls.mjs encodes every wallet-API call to the same bytes as Silt
// Wallet's own encoder. Run from the wallet repo's rehearsal/ folder against a dev node, with
// that node's state_getMetadata result saved to a file (META=…). Dec 10, wallet 3da06b2: 14/14.
import { client } from "./devtx.ts"
import { readFileSync } from "node:fs"
const { readRegistry, encodeCall } = await import(process.env.SILTAPP + "/portal/lib/calls.mjs")
const reg = readRegistry(readFileSync(process.env.META!, "utf8"))
const rt: any = await client.runtime()
const A = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
const G = 1_000_000_000n
// [siltapp wallet-API args, the same call in the wallet's own composeCall form]
const cases: [string, string, any, any][] = [
  ["OrderBook", "place_offer", { netuid: 2, side: "Buy", amount: "3000000000", price: { n: 3, d: 100 }, stake_to: null, from_hotkey: null, on_limit: "Rest" },
    { netuid: 2, side: "Buy", amount: 3n * G, price: { n: 3, d: 100 }, stake_to: null, from_hotkey: null, on_limit: "Rest" }],
  ["OrderBook", "place_offer", { netuid: 2, side: "Sell", amount: "5000000000", price: { n: 1, d: 20 }, stake_to: A, from_hotkey: A, on_limit: "Cancel" },
    { netuid: 2, side: "Sell", amount: 5n * G, price: { n: 1, d: 20 }, stake_to: A, from_hotkey: A, on_limit: "Cancel" }],
  ["OrderBook", "cancel_offer", { offer_id: "8" }, { offer_id: 8n }],
  ["Staking", "bond", { value: "50000000000", payee: "Staked" }, { value: 50n * G, payee: "Staked" }],
  ["Staking", "bond", { value: "1", payee: { Account: A } }, { value: 1n, payee: { Account: A } }],
  ["Staking", "nominate", { targets: [A] }, { targets: [{ Id: A }] }],
  ["Staking", "unbond", { value: "10000000000" }, { value: 10n * G }],
  ["Staking", "withdraw_unbonded", { num_slashing_spans: 0 }, { num_slashing_spans: 0 }],
  ["Staking", "chill", {}, {}],
  ["AutoBuy", "set_plan", { plan: [[2, 10], [3, 25]] }, { plan: [[2, 10], [3, 25]] }],
  ["AutoBuy", "set_plan", { plan: [] }, { plan: [] }],
  ["SubtensorModule", "register_network", { hotkey: A }, { hotkey: A }],
  ["SubtensorModule", "stake_alpha", { hotkey: A, netuid: 2, amount: "1000000000" }, { hotkey: A, netuid: 2, amount: G }],
  ["SubtensorModule", "unstake_alpha", { hotkey: A, netuid: 2, amount: "1000000000" }, { hotkey: A, netuid: 2, amount: G }],
]
const hx = (b: Uint8Array) => Buffer.from(b).toString("hex")
let ok = 0
for (const [pallet, method, mine, theirs] of cases) {
  let a = "", b = ""
  try { a = hx(encodeCall(reg, { pallet, method, args: mine })) } catch (e) { a = "ERR " + (e as Error).message }
  try { b = hx(rt.composeCall(pallet, method, theirs)) } catch (e) { b = "ERR " + (e as Error).message }
  const same = a === b; if (same) ok++
  console.log(same ? "same" : "DIFF", pallet + "." + method, same ? "" : `\n  siltapp ${a}\n  wallet  ${b}`)
}
console.log(`${ok}/${cases.length}`); client.close()
