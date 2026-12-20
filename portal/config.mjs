// Portal networks. The page never lets a URL choose the data source on a public host; on a
// local host (127.0.0.1 / localhost) `?net=testnet` picks a configured network, `?node=ws://…` a dev
// node, and `?data=mock` the mock.
// Fill endpoint and genesis in a release, as for chain/config.mjs.

// Where "Install Silt Wallet" leads. The signed GitHub release until the Chrome Web Store listing
// is published; then the listing's URL here.
// Where "Install Silt Wallet" points. Switch WALLET_IN_STORE on only once Silt Wallet 4.0.3 is
// published on the Chrome Web Store (Lee's call): store 4.0.2 has no node address and can't connect.
// Where the mining-era (v1) explorer lives. Today it is the site root, one level above the portal;
// at launch siltapp.io opens the portal and the v1 explorer moves to /v1/, so the launch change is
// "../v1/#explorer" (this line only).
export const V1_EXPLORER_URL = "../v1/#explorer"; // launch layout: siltapp.io opens the portal and the first chain's explorer is under /v1/
// The testnet faucet page (testnet only: the pages show a link to it on the testnet and never on mainnet).
export const TESTNET_FAUCET_URL = "https://testnet.siltapp.io/faucet/"; // the same page as NETWORKS.testnet.faucet.page
// The footer links (null hides a link).
export const DOCS_URL = "https://siltnetwork.org/docs/";
export const RUN_A_NODE_URL = "https://siltnetwork.org/docs/launch.html"; // "Run a node": observer, RPC and chain-validator nodes
export const WALLET_IN_STORE = true; // on Dec 11: store listing verified at 4.0.3
export const WALLET_STORE_URL = "https://chromewebstore.google.com/detail/fcmfhgmiphdbhaokkjjegclchhpkonib";
export const WALLET_RELEASES_URL = "https://github.com/project-silt/wallet/releases";
export const WALLET_INSTALL_URL = WALLET_IN_STORE ? WALLET_STORE_URL : WALLET_RELEASES_URL;

export const NETWORKS = Object.freeze({
  mainnet: Object.freeze({
    label: "Silt",
    endpoint: "wss://rpc.siltnetwork.org",   // the v2 node, the same address siltcli and the docs use (the first chain's node moves to v1-rpc.siltnetwork.org)
    genesis: "0xfc468354dc4680cb4ecac348c5dadda3c8c133d4972b614541efe25a02127ff2",           // the signed v2 genesis hash: ops/set-mainnet-genesis.mjs writes it on launch day; until then the page shows "not live"
    indexer: "https://siltapp.io/market",   // the market indexer, next to the archive node and served on this origin at /market (Accounts, price history, candles, activity)
    eraMs: 24 * 3600e3,
  }),
  testnet: Object.freeze({
    label: "Silt testnet",
    badge: "Testnet",
    // B4 (W6), re-genesis Dec 11 (no auto-buy). Lee's DNS names, all on tn-rpc-1; the indexer is
    // served on the portal's own host (ops/PORTAL-TESTNET.md).
    endpoint: "wss://testnet-rpc.siltnetwork.org/",
    genesis: "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534",
    indexer: "https://testnet.siltapp.io/market",
    // Test SILT: claimed from the page through the portal's own host (same origin, like the
    // indexer); if that isn't routed, the page links to the faucet's own page instead.
    faucet: Object.freeze({claim: "https://testnet.siltapp.io/faucet/v1/claim", page: "https://testnet.siltapp.io/faucet/", amount: 10}), // only until the faucet's /status answers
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
 * (127.0.0.1, localhost); no public name gets them.
 */
/** A live network must pin its genesis hash (32 bytes, hex). Without it the page would accept any chain at that address. */
export const hasPinnedGenesis = net => typeof net?.genesis === "string" && /^0x[0-9a-f]{64}$/.test(net.genesis);

export function pickNetwork(location, networks = NETWORKS) {
  const host = location.hostname, params = new URLSearchParams(location.search);
  const local = LOCAL.test(host);
  if (local) {
    const named = networks[params.get("net")];
    if (named?.endpoint && Object.hasOwn(networks, params.get("net"))) return {mode: "v2", local: true, network: named};
    const node = params.get("node");
    if (node && /^wss?:\/\/[\w.:[\]-]+(\/[\w./-]*)?$/.test(node)) {
      return {mode: "v2", local: true, network: {label: "Dev chain", endpoint: node, genesis: null, indexer: params.get("indexer"), eraMs: Number(params.get("era-ms")) || 3600e3}};
    }
    return {mode: "mock", local: true};
  }
  const network = networks[HOSTS[host] ?? "mainnet"];
  // A public host never runs on an endpoint whose genesis isn't pinned: show "not live" instead.
  if (network.endpoint && !hasPinnedGenesis(network)) return {mode: "not-live", local: false, network, reason: "genesis-not-pinned"};
  return network.endpoint ? {mode: "v2", local: false, network} : {mode: "not-live", local: false, network};
}

/** The mock wallet is offered only where mock data is (it applies calls to the mock chain). */
export const mockWalletAllowed = pick => pick.mode === "mock";
