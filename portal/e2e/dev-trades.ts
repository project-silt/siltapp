// W4: makes real trades on a dev chain for the siltapp indexer. //Alice owns a subnet and sells the
// alpha staked on her hotkey; //Bob buys. Throwaway dev keys only.
import { alice, client, devSend, Keypair, CryptoType } from "./devtx.ts"
const bob = Keypair.fromUri("//Bob", CryptoType.Sr25519)
const G = 1_000_000_000n
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ROUNDS = Number(process.env.ROUNDS ?? 30)
let netuid = Number(process.env.NETUID ?? 0)
if (!netuid) {
  const reg = await devSend(alice, { pallet: "SubtensorModule", name: "register_network", params: { hotkey: alice.ss58Address } })
  const added = reg.events.find((e: any) => e.name === "NetworkAdded")?.fields as any
  netuid = Number(Array.isArray(added) ? added[0] : Object.values(added ?? {})[0])
  await devSend(alice, { pallet: "SubtensorModule", name: "start_call", params: { netuid } })
  console.log("registered SN" + netuid + "; waiting for alpha")
  await sleep(20_000)
}
const offer = (side: "Buy" | "Sell", amount: bigint, n: number, d: number, onLimit = "Rest") => ({
  pallet: "OrderBook", name: "place_offer",
  params: { netuid, side, amount, price: { n, d }, stake_to: null, from_hotkey: side === "Sell" ? alice.ss58Address : null, on_limit: onLimit },
})
let mid = 0.05, ok = 0, fail = 0
for (let i = 0; i < ROUNDS; i++) {
  mid *= 1 + (Math.random() - 0.48) * 0.04
  const ask = Math.round(mid * 1.01 * 1e6), bid = Math.round(mid * 0.99 * 1e6)
  const s = await devSend(alice, offer("Sell", G / 20n + BigInt(Math.floor(Math.random() * 1e8)), ask, 1e6))
  const b = await devSend(bob, offer("Buy", G / 50n + BigInt(Math.floor(Math.random() * 3e7)), ask, 1e6, "Cancel"))
  const r = await devSend(bob, offer("Buy", G / 100n, bid, 1e6))
  for (const x of [s, b, r]) x.ok ? ok++ : (fail++, console.log("failed:", x.error))
  if (fail > 40) break
}
console.log(`SN${netuid}: ${ok} ok, ${fail} failed`)
client.close()
