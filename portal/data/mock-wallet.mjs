// A stand-in for Silt Wallet on local hosts and the localnet demo, with the agreed v1 API
// (design/WALLET-DAPP-API.md). It applies calls to the mock chain, so the portal's whole flow
// (connect → approve → submitted → in block → final) can be rehearsed before the real wallet
// build. It is never offered on siltapp.io mainnet (see config.mjs).
import {MOCK_MAIN, MOCK_MAIN_SILT} from "./mock-accounts.mjs";

export const ALLOWED = new Map([
  ["OrderBook.place_offer", ["netuid", "side", "amount", "price", "stake_to", "from_hotkey", "on_limit"]],
  ["OrderBook.update_offer", ["offer_id", "new_amount", "new_price"]],
  ["OrderBook.cancel_offer", ["offer_id"]],
  ["Staking.bond", ["value", "payee"]],
  ["Staking.bond_extra", ["max_additional"]],
  ["Staking.nominate", ["targets"]],
  ["Staking.unbond", ["value"]],
  ["Staking.withdraw_unbonded", ["num_slashing_spans"]],
  ["Staking.chill", []],
  ["Staking.set_payee", ["payee"]],
  ["Staking.payout_stakers", ["validator_stash", "era"]],
  ["SubtensorModule.stake_alpha", ["hotkey", "netuid", "amount"]],
  ["SubtensorModule.unstake_alpha", ["hotkey", "netuid", "amount"]],
  ["SubtensorModule.register_network", ["hotkey"]],
  // Not yet in the real wallet's website allow-list (silt-wallet-v2 siltDapp.ts): the mock has it so the owner's identity form can be tried.
  ["SubtensorModule.set_subnet_identity", ["netuid", "subnet_name", "github_repo", "subnet_contact", "subnet_url", "discord", "description", "logo_url", "additional"]],
]);

export const MOCK_ACCOUNTS = [
  {address: MOCK_MAIN, name: "Main (mock)", kind: "v2", siltAddress: MOCK_MAIN_SILT},
  {address: "5Cq81aMockOldMinerAccountxxxxxxxxxxxxxxxxx7DkPe".slice(0, 48), name: "Old miner (mock)", kind: "legacy"},
];

/** Check a request the way the wallet does before any prompt. Returns an error or null. */
export function checkRequest(call) {
  const key = call?.pallet + "." + call?.method;
  if (!ALLOWED.has(key)) return {code: "UnsupportedCall", message: key + " can't be signed from a website"};
  for (const f of ALLOWED.get(key)) if (!(f in (call.args ?? {}))) return {code: "BadArgs", message: "missing " + f};
  const a = call.args;
  if (key === "OrderBook.place_offer") {
    if (!["Buy", "Sell"].includes(a.side)) return {code: "BadArgs", message: "side"};
    if (!["Rest", "Cancel"].includes(a.on_limit)) return {code: "BadArgs", message: "on_limit"};
    if (!/^\d+$/.test(a.amount)) return {code: "BadArgs", message: "amount must be a decimal string in grains"};
    if (!(a.price?.n > 0 && a.price?.d > 0 && a.price.n <= 0xffffffff && a.price.d <= 0xffffffff)) return {code: "BadArgs", message: "price"};
  }
  if (key === "Staking.nominate" && !(a.targets?.length >= 1 && a.targets.length <= 16)) return {code: "BadArgs", message: "targets: 1 to 16"};
  return null;
}

/** Plain-words description, as the wallet's own decoding would read. */
export function describe(call, source) {
  const a = call.args ?? {}, k = call.pallet + "." + call.method;
  const t = g => (Number(BigInt(g)) / 1e9).toLocaleString("en-US", {maximumFractionDigits: 9});
  const unit = n => "SN" + n + " subnet token";
  switch (k) {
    case "OrderBook.place_offer": {
      const p = (a.price.n / a.price.d).toPrecision(6);
      return a.side === "Buy"
        ? `${a.on_limit === "Cancel" ? "Buy now" : "Place buy order"}: spend up to ${t(a.amount)} SILT on ${unit(a.netuid)} at up to ${p} SILT each${a.on_limit === "Cancel" ? "; anything that can’t fill at that price stays on the book as an open order" : "; the rest waits on the book"}`
        : `${a.on_limit === "Cancel" ? "Sell now" : "Place sell order"}: sell ${t(a.amount)} ${unit(a.netuid)} at no less than ${p} SILT each${a.on_limit === "Cancel" ? "; anything that can’t fill at that price stays on the book as an open order" : "; the rest waits on the book"}`;
    }
    case "OrderBook.cancel_offer": return `Cancel order #${a.offer_id}; the escrow and 0.01 SILT deposit come back`;
    case "OrderBook.update_offer": return `Change order #${a.offer_id} to ${t(a.new_amount)} at ${(a.new_price.n / a.new_price.d).toPrecision(6)}`;
    case "Staking.bond": return `Stake ${t(a.value)} SILT`;
    case "Staking.bond_extra": return `Stake ${t(a.max_additional)} more SILT`;
    case "Staking.unbond": return `Unstake ${t(a.value)} SILT now. Unstaking mid-daily reward round forfeits this round’s reward on that SILT`;
    case "Staking.nominate": return `Stake behind ${a.targets.length} validator${a.targets.length > 1 ? "s" : ""}`;
    case "Staking.chill": return "Stop backing (your stake stays bonded)";
    case "Staking.set_payee": return "Send staking rewards to: " + (typeof a.payee === "string" ? a.payee : "another account");
    case "Staking.payout_stakers": return `Pay out daily reward round ${a.era} rewards for a validator and its people who stake`;
    case "SubtensorModule.stake_alpha": return `Stake ${t(a.amount)} ${unit(a.netuid)}`;
    case "SubtensorModule.unstake_alpha": return `Unstake ${t(a.amount)} ${unit(a.netuid)}`;
    case "SubtensorModule.set_subnet_identity": return `Set the name, description, links and logo of ${unit(a.netuid)}`;
    case "SubtensorModule.register_network": return "Register a new subnet. The current burn is taken from your SILT and is not refunded";
    default: return k;
  }
}

/** A minimal approval popup, clearly marked as a mock. Resolves true (approve) or false. */
function prompt(doc, origin, text, memo) {
  return new Promise(resolve => {
    const box = doc.createElement("div");
    box.className = "mock-wallet";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Mock Silt Wallet");
    const title = doc.createElement("p"); title.className = "mock-wallet-title"; title.textContent = "Mock Silt Wallet · local demo";
    const from = doc.createElement("p"); from.className = "mock-wallet-from"; from.textContent = "Request from " + origin;
    const body = doc.createElement("p"); body.className = "mock-wallet-body"; body.textContent = text;
    const note = doc.createElement("p"); note.className = "mock-wallet-memo"; note.textContent = memo ? "Page says: " + memo : "";
    const fee = doc.createElement("p"); fee.className = "mock-wallet-memo"; fee.textContent = "Fee up to 0.0031 SILT (mock)";
    const row = doc.createElement("div"); row.className = "mock-wallet-actions";
    const no = doc.createElement("button"); no.type = "button"; no.textContent = "Reject";
    const yes = doc.createElement("button"); yes.type = "button"; yes.textContent = "Approve"; yes.className = "primary";
    row.append(no, yes);
    box.append(title, from, body, note, fee, row);
    doc.body.append(box);
    yes.focus();
    const done = v => { box.remove(); resolve(v); };
    no.onclick = () => done(false); yes.onclick = () => done(true);
    box.onkeydown = e => { if (e.key === "Escape") done(false); };
  });
}

export function installMockWallet(win, source, {autoApprove = false, delays = {submit: 400, final: 4500}, accounts = MOCK_ACCOUNTS} = {}) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let authorized = false, seq = 1, promptQueue = Promise.resolve();
  const accountListeners = new Set();
  const network = {genesisHash: source.genesis, name: "Silt mock chain", endpoint: "mock://", specVersion: 500};
  const silt = {
    network: async () => network,
    subscribeNetwork: cb => { queueMicrotask(() => cb(network)); return () => {}; },
    submit(request, onStatus = () => {}) {
      const id = "mock-" + seq++;
      const emit = s => { const full = {id, ...s}; onStatus(full); return full; };
      const run = async () => {
        if (!authorized) return emit({status: "failed", error: {code: "Unauthorized", message: "Not connected"}});
        if (request.genesisHash && request.genesisHash !== network.genesisHash) return emit({status: "failed", error: {code: "WrongNetwork", message: "Different genesis"}});
        if (!accounts.some(a => a.address === request.address)) return emit({status: "failed", error: {code: "UnknownAccount", message: "Not shared"}});
        const bad = checkRequest(request.call);
        if (bad) return emit({status: "failed", error: bad});
        emit({status: "awaiting-approval"});
        // One prompt at a time per origin; later requests wait for the open prompt only.
        const ask = () => autoApprove || !win.document ? true : prompt(win.document, win.location?.origin ?? "this page", describe(request.call, source), request.memo);
        const turn = promptQueue.then(ask, ask);
        promptQueue = turn.catch(() => {});
        const ok = await turn;
        if (!ok) return emit({status: "rejected", error: {code: "Rejected", message: "Declined"}});
        await sleep(delays.submit);
        const txHash = "0x" + Array.from({length: 32}, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
        emit({status: "submitted", txHash});
        await sleep(Math.max(200, (source.blockMs ?? 3000) / 2));
        let result;
        try { result = source.execute(request.address, request.call, {hash: txHash}); }
        catch (e) {
          const code = e.chain === "InsufficientFee" ? "InsufficientFee" : e.chain === "UnsupportedCall" ? "UnsupportedCall" : e.chain === "BadArgs" ? "BadArgs" : "ChainError";
          return emit({status: "failed", txHash, blockNumber: source.head().best + 1, error: {code, message: e.message}});
        }
        emit({status: "in-block", txHash, blockNumber: result.block, blockHash: "0x" + "b1".repeat(32), fee: String(result.fee), events: result.events});
        await sleep(delays.final);
        return emit({status: "final", txHash, blockNumber: result.block, blockHash: "0x" + "b1".repeat(32), fee: String(result.fee), events: result.events});
      };
      return run();
    },
  };
  const injected = {
    accounts: {
      get: async () => authorized ? accounts.map(a => ({...a})) : [],
      subscribe: cb => { accountListeners.add(cb); queueMicrotask(() => cb(authorized ? accounts.map(a => ({...a})) : [])); return () => accountListeners.delete(cb); },
    },
    silt,
  };
  win.injectedWeb3 = win.injectedWeb3 ?? {};
  win.injectedWeb3["silt-wallet"] = {
    version: "1.0.0-mock",
    async enable() { authorized = true; for (const cb of accountListeners) cb(accounts.map(a => ({...a}))); return injected; },
  };
  return {revoke() { authorized = false; for (const cb of accountListeners) cb([]); }};
}
