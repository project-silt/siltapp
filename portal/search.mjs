// One search box for anything on the chain: a block number or hash, a transaction hash, an address,
// a subnet (SN12, a ticker or a name) or a validator's name. classify() is pure; resolve() asks the
// chain and the indexer when the input alone can't say (a 0x hash is a block or a transaction).
import {readAddress} from "./lib/address.mjs";

/** → {kind: "block" | "hash" | "account" | "bad-address" | "subnet" | "validator" | "none", value} */
export function classify(input, {markets = [], validators = []} = {}) {
  const q = String(input ?? "").trim().replace(/,/g, "");
  if (!q) return {kind: "none"};
  if (/^#?\d{1,10}$/.test(q)) return {kind: "block", value: Number(q.replace("#", ""))};
  if (/^0x[0-9a-fA-F]{64}$/.test(q)) return {kind: "hash", value: q.toLowerCase()};
  // Addresses: 5…, or a pasted silt_… that is converted (ADDRESS-RULE-DEC17.md). Other networks' formats get their own reason:
  // an EVM 0x… address or raw hex account (a 0x + 64 hex digits value above is a block or tx hash).
  if (/^0x[0-9a-fA-F]{40}$/.test(q) || /^[0-9a-fA-F]{64}$/.test(q)) return {kind: "bad-address", reason: readAddress(q).message};
  if (/^(silt_|tao_|bth[12]_)/i.test(q) || /^[1-9A-HJ-NP-Za-km-z]{46,50}$/.test(q)) {
    const r = readAddress(q);
    if (r.ok) return {kind: "account", value: r.account};
    if (/^(silt_|tao_|bth)/i.test(q) || q.startsWith("5") || r.code === "other") return {kind: "bad-address", reason: r.message};
  }
  const sn = q.match(/^(?:sn|subnet)\s*(\d{1,5})$/i);
  if (sn) return {kind: "subnet", value: Number(sn[1])};
  const lower = q.toLowerCase();
  const m = markets.find(x => x.ticker?.toLowerCase() === lower) ?? markets.find(x => x.name && x.name.toLowerCase().includes(lower));
  if (m) return {kind: "subnet", value: m.netuid};
  const v = validators.find(x => x.name && x.name.toLowerCase().includes(lower));
  if (v) return {kind: "validator", value: v.address};
  return {kind: "none"};
}

/** → {to: "#block/12"} (a page hash), {external: url} (the first Silt chain's explorer) or {to: null, reason}.
 *  With `ctx.v1Url` (the new portal, on a chain that continues the first one: `ctx.source.heightOffset` > 0) numbers are network heights:
 *  heights 0 to the offset and hashes this chain doesn't know belong to the first chain and go to its explorer, which reads them read-only
 *  from v1's own RPC and history index; this chain's genesis block is "genesis", never the height 400,000. */
export async function resolve(input, ctx) {
  const c = classify(input, {markets: ctx.markets, validators: ctx.validators ?? []});
  const off = ctx.v1Url ? ctx.source?.heightOffset ?? 0 : 0, v1 = ref => ctx.v1Url + "/" + ref;
  switch (c.kind) {
    case "block": return off > 0 && c.value <= off ? {to: null, external: v1(c.value)} : {to: "#block/" + c.value};
    case "account": return {to: "#account/" + c.value};
    case "bad-address": return {to: null, reason: c.reason};
    case "subnet": return {to: "#subnet/" + c.value};
    case "validator": return {to: "#validator/" + c.value};
    case "hash": {
      // A transaction (indexer) first, then a block with that hash.
      const tx = await ctx.source.tx?.(c.value).catch(() => null);
      if (tx) return {to: "#tx/" + c.value};
      const b = await ctx.source.block?.(c.value).catch(() => null);
      if (b) return {to: "#block/" + (off > 0 ? (b.height === 0 ? "genesis" : b.height + off) : b.height)};
      if (off > 0) return {to: null, external: v1(c.value)}; // not on this chain: a block of the first one, or nothing
      return {to: "#tx/" + c.value}; // the transaction page searches recent blocks and explains
    }
    default: { const q = String(input ?? "").trim(); return {to: null, reason: q ? `Nothing matches “${q.length > 40 ? q.slice(0, 40) + "…" : q}”. Try a block number, address, transaction, subnet or validator name.` : "Type a block number, address, transaction, subnet or validator name."}; }
  }
}
