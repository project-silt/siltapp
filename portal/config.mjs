// Portal networks. The page never lets a URL choose the data source on a public host; on a
// local host (127.0.0.1 / localhost) `?node=ws://…` picks a dev node and `?data=mock` the mock.
// Fill endpoint and genesis in a release, as for chain/config.mjs.

export const NETWORKS = Object.freeze({
  mainnet: Object.freeze({
    label: "Silt v2",
    endpoint: null,          // wss://… siltapp's own RPC node (E10), set at launch
    genesis: null,           // the signed v2 genesis hash
    indexer: null,           // https://…/indexer (E9)
    eraMs: 24 * 3600e3,
  }),
  testnet: Object.freeze({
    label: "Silt testnet",
    endpoint: null,          // set when B4 (testnet) is live
    genesis: null,
    indexer: null,
    eraMs: 24 * 3600e3,
  }),
});

export const HOSTS = Object.freeze({
  "siltapp.io": "mainnet",
  "www.siltapp.io": "mainnet",
  "testnet.siltapp.io": "testnet",
});

const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/;

/**
 * What to show, from the page's location: {mode: "v2", network} | {mode: "mock"} |
 * {mode: "not-live", network}. Mock data and the mock wallet exist only on a local host
 * and on localnet.siltapp.io.
 */
export function pickNetwork(location) {
  const host = location.hostname, params = new URLSearchParams(location.search);
  const local = LOCAL.test(host);
  if (local) {
    const node = params.get("node");
    if (node && /^wss?:\/\/[\w.:[\]-]+(\/[\w./-]*)?$/.test(node)) {
      return {mode: "v2", local: true, network: {label: "Dev chain", endpoint: node, genesis: null, indexer: params.get("indexer"), eraMs: Number(params.get("era-ms")) || 3600e3}};
    }
    return {mode: "mock", local: true};
  }
  if (host === "localnet.siltapp.io") return {mode: "mock", local: false};
  const network = NETWORKS[HOSTS[host] ?? "mainnet"];
  return network.endpoint ? {mode: "v2", local: false, network} : {mode: "not-live", local: false, network};
}

/** The mock wallet is offered only where mock data is (it applies calls to the mock chain). */
export const mockWalletAllowed = pick => pick.mode === "mock";
