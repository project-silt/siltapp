// Silt Wallet connection for the portal (task E2), per design/WALLET-DAPP-API.md (agreed with
// the wallet, v1). siltapp never builds or signs a transaction: it asks the wallet to submit a
// named call and follows the status. Only the connected addresses are stored, for a silent
// reconnect.

const KEY = "silt-wallet";
const STORE = "siltapp.portal.wallet";

export const ERRORS = {
  Rejected: "You declined in Silt Wallet.",
  Unauthorized: "siltapp isn't connected to Silt Wallet. Connect again.",
  WrongNetwork: "Silt Wallet is on a different network. Switch it in the wallet’s Network settings.",
  UnknownAccount: "That account isn’t shared with siltapp. Pick another or reconnect.",
  UnsupportedCall: "Silt Wallet doesn’t sign this kind of transaction from a website.",
  BadArgs: "The transaction details were invalid.",
  InsufficientFee: "Not enough SILT for the fee. Fees are paid in SILT only.",
  Locked: "Unlock Silt Wallet and try again.",
  ChainError: "The chain refused it",
  Dropped: "The network didn’t include it. Nothing was spent.",
  NotInstalled: "Silt Wallet isn’t installed in this browser.",
};

export function explain(error) {
  if (!error) return "";
  const base = ERRORS[error.code] ?? error.message ?? "Something went wrong.";
  if (error.code === "ChainError" && /SubnetRegistrationCooldown/.test(error.message ?? "")) return "Too soon: only one new subnet can be registered a day, network-wide. The Register page shows when the next one can be.";
  if (error.code === "ChainError" && error.message) return base + ": " + error.message + ".";
  if (error.code === "BadArgs" && error.message) return base + " (" + error.message + ")";
  return base;
}

/** Wait for the injected wallet (it injects at document_start, but may be late). */
export async function findWallet(win = globalThis, waitMs = 1000) {
  const started = Date.now();
  while (true) {
    const w = win.injectedWeb3?.[KEY];
    if (w) return w;
    if (Date.now() - started >= waitMs) return null;
    await new Promise(r => setTimeout(r, 100));
  }
}

export function createWallet({appName = "siltapp", genesis = () => null, win = globalThis, storage = globalThis.localStorage} = {}) {
  let state = {status: "idle", accounts: [], address: null, network: null, error: null};
  let injected = null, unsubs = [];
  const listeners = new Set();
  const set = patch => { state = {...state, ...patch}; for (const cb of listeners) cb(state); };
  const saved = () => { try { return JSON.parse(storage?.getItem(STORE) ?? "null"); } catch { return null; } };
  const save = v => { try { v ? storage?.setItem(STORE, JSON.stringify(v)) : storage?.removeItem(STORE); } catch { /* private mode */ } };

  function adopt(accounts) {
    const list = (accounts ?? []).filter(a => a && typeof a.address === "string");
    const keep = list.find(a => a.address === state.address) ?? list.find(a => a.address === saved()?.address) ?? list[0] ?? null;
    if (!list.length) { save(null); set({status: injected ? "idle" : state.status, accounts: [], address: null}); return; }
    save({address: keep.address});
    set({status: "connected", accounts: list, address: keep.address, error: null});
  }

  async function connect({silent = false} = {}) {
    set({status: "connecting", error: null});
    const ext = await findWallet(win, silent ? 400 : 1000);
    if (!ext) { set({status: silent ? "idle" : "missing", error: silent ? null : {code: "NotInstalled"}}); return state; }
    try {
      injected = await ext.enable(appName);
      for (const u of unsubs) u();
      unsubs = [injected.accounts.subscribe(adopt)];
      if (injected.silt?.subscribeNetwork) unsubs.push(injected.silt.subscribeNetwork(n => set({network: n})));
      // The network can also arrive later through subscribeNetwork, so a slow answer doesn't hold up connecting.
      const network = Promise.resolve(injected.silt?.network?.()).catch(() => null);
      network.then(n => { if (n) set({network: n}); });
      const accounts = await injected.accounts.get();
      await Promise.race([network, new Promise(r => setTimeout(r, 1500))]);
      adopt(accounts);
      if (!accounts.length) set({status: "idle", error: {code: "Unauthorized", message: "No accounts were shared."}});
    } catch (e) {
      injected = null;
      set({status: "idle", error: silent ? null : {code: e?.code ?? "Unauthorized", message: e?.message}});
    }
    return state;
  }

  return {
    get state() { return state; },
    onChange(cb) { listeners.add(cb); cb(state); return () => listeners.delete(cb); },
    connect,
    /** Reconnect without a prompt if this browser connected before. */
    async resume() { if (saved()?.address) return connect({silent: true}); return state; },
    /** No extension found: show the install path (without an error, since nothing was tried). */
    markMissing() { if (state.status !== "connected") set({status: "missing", error: null}); },
    disconnect() { for (const u of unsubs) u(); unsubs = []; injected = null; save(null); set({status: "idle", accounts: [], address: null, network: null, error: null}); },
    select(address) { if (state.accounts.some(a => a.address === address)) { save({address}); set({address}); } },
    /** True when the wallet's network matches the chain the page shows. */
    networkMatches() { const g = genesis(); return !g || !state.network || state.network.genesisHash?.toLowerCase() === g.toLowerCase(); },
    /**
     * Ask the wallet to submit `call`. Resolves with the last TxStatus; never throws.
     * onStatus sees every step: awaiting-approval → submitted → in-block → final, or
     * rejected / failed / dropped with `error`.
     */
    async submit(call, {memo, onStatus = () => {}} = {}) {
      const local = (code, message) => { const s = {id: "local", status: "failed", error: {code, message}}; onStatus(s); return s; };
      if (!injected || state.status !== "connected" || !state.address) return local("Unauthorized", "Connect Silt Wallet first.");
      if (!this.networkMatches()) return local("WrongNetwork");
      try {
        return await injected.silt.submit({address: state.address, genesisHash: genesis() ?? state.network?.genesisHash, call, memo}, onStatus);
      } catch (e) {
        return local(e?.code ?? "Dropped", e?.message);
      }
    },
  };
}
