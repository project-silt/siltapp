import assert from "node:assert/strict";
import test from "node:test";
import {createWallet, explain, findWallet} from "./wallet.mjs";
import {installMockWallet, checkRequest, MOCK_ACCOUNTS} from "./data/mock-wallet.mjs";
import {createMock} from "./data/mock.mjs";
import {pickNetwork, NETWORKS} from "./config.mjs";

const memory = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}; };
const setup = () => {
  const source = createMock({autoTick: false, now: 1_800_000_000_000});
  source.blockMs = 10;
  const win = {};
  const control = installMockWallet(win, source, {autoApprove: true, delays: {submit: 1, final: 1}});
  const storage = memory();
  const wallet = createWallet({win, storage, genesis: () => source.genesis});
  return {source, win, control, storage, wallet};
};

test("no wallet: says it isn't installed", async () => {
  const wallet = createWallet({win: {}, storage: memory()});
  const s = await wallet.connect();
  assert.equal(s.status, "missing");
  assert.match(explain(s.error), /isn’t installed/);
  assert.equal(await findWallet({}, 0), null);
});

test("connect, pick an account, reconnect silently, revoke", async () => {
  const {wallet, storage, win, control, source} = setup();
  const s = await wallet.connect();
  assert.equal(s.status, "connected");
  assert.equal(s.address, MOCK_ACCOUNTS[0].address);
  assert.equal(s.network.genesisHash, source.genesis);
  wallet.select(MOCK_ACCOUNTS[1].address);
  // A new page load reconnects to the chosen account without a prompt.
  const again = createWallet({win, storage, genesis: () => source.genesis});
  await again.resume();
  assert.equal(again.state.address, MOCK_ACCOUNTS[1].address);
  control.revoke();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(again.state.accounts.length, 0);
  assert.equal(again.state.address, null);
});

test("submit walks through the statuses and applies the call", async () => {
  const {wallet, source} = setup();
  await wallet.connect();
  const seen = [];
  const book = await source.book(1);
  const last = await wallet.submit({pallet: "OrderBook", method: "place_offer", args: {netuid: 1, side: "Buy", amount: "2000000000", price: book.asks[2].price, stake_to: null, from_hotkey: null, on_limit: "Cancel"}},
    {onStatus: s => seen.push(s.status)});
  assert.deepEqual(seen, ["awaiting-approval", "submitted", "in-block", "final"]);
  assert.equal(last.status, "final");
  assert.ok(last.events.some(e => e.name === "Trade"));
  assert.ok((await source.account(wallet.state.address)).alpha.some(a => a.netuid === 1 && a.free > 0n));
});

test("failures come back as statuses, never throws", async () => {
  const {wallet, source} = setup();
  const notConnected = await wallet.submit({pallet: "Staking", method: "chill", args: {}});
  assert.equal(notConnected.error.code, "Unauthorized");
  await wallet.connect();
  const unsupported = await wallet.submit({pallet: "Balances", method: "transfer_keep_alive", args: {}});
  assert.equal(unsupported.error.code, "UnsupportedCall");
  const chain = await wallet.submit({pallet: "OrderBook", method: "cancel_offer", args: {offer_id: "1"}});
  assert.equal(chain.status, "failed");
  assert.equal(chain.error.code, "ChainError");
  assert.match(explain(chain.error), /OfferNotFound/);
  const other = createWallet({win: {injectedWeb3: {"silt-wallet": {enable: async () => ({accounts: {get: async () => MOCK_ACCOUNTS, subscribe: () => () => {}}, silt: {network: async () => ({genesisHash: "0x01"}), submit: async () => ({})}})}}}, storage: memory(), genesis: () => source.genesis});
  await other.connect();
  assert.equal(other.networkMatches(), false);
  assert.equal((await other.submit({pallet: "Staking", method: "chill", args: {}})).error.code, "WrongNetwork");
});

test("request checks match the agreed API", () => {
  assert.equal(checkRequest({pallet: "Sudo", method: "sudo", args: {}}).code, "UnsupportedCall");
  assert.equal(checkRequest({pallet: "OrderBook", method: "place_offer", args: {netuid: 1, side: "Buy", amount: "1.5", price: {n: 1, d: 2}, stake_to: null, from_hotkey: null, on_limit: "Rest"}}).code, "BadArgs");
  assert.equal(checkRequest({pallet: "Staking", method: "nominate", args: {targets: []}}).code, "BadArgs");
  assert.equal(checkRequest({pallet: "AutoBuy", method: "set_plan", args: {plan: []}}).code, "UnsupportedCall"); // auto-buy removed from v2 (Lee, Dec 10)
});

test("network choice: mock only locally, never a URL-chosen node on a public host", () => {
  const loc = (href) => new URL(href);
  assert.equal(pickNetwork(loc("http://127.0.0.1:8794/portal/")).mode, "mock");
  assert.equal(pickNetwork(loc("http://127.0.0.1:8794/portal/?node=ws://127.0.0.1:29971")).mode, "v2");
  { const m = pickNetwork(loc("https://siltapp.io/portal/?node=ws://evil.example")); assert.equal(m.mode, "v2"); assert.equal(m.network.endpoint, NETWORKS.mainnet.endpoint, "a URL never chooses the node on a public host: it is the mainnet RPC"); } // mainnet is live: it uses its own configured node
  assert.notEqual(pickNetwork(loc("https://localnet.siltapp.io/portal/")).mode, "mock"); // no public name gets mock data or the mock wallet
  assert.notEqual(pickNetwork(loc("https://siltapp.io/portal/?data=mock")).mode, "mock");
  // testnet.siltapp.io and ?net=testnet locally use the configured testnet; ?net= is ignored on public hosts
  assert.equal(pickNetwork(loc("https://testnet.siltapp.io/portal/")).network.label, "Silt testnet");
  assert.equal(pickNetwork(loc("http://127.0.0.1:8794/portal/?net=testnet")).network.label, "Silt testnet");
  assert.equal(pickNetwork(loc("http://127.0.0.1:8794/portal/?net=toString")).mode, "mock");
  assert.equal(pickNetwork(loc("https://siltapp.io/portal/?net=testnet")).network.endpoint, NETWORKS.mainnet.endpoint); // ?net= is ignored on public hosts: siltapp.io stays mainnet
});

test("connecting doesn't wait on a wallet whose network() never answers", async () => {
  const win = {injectedWeb3: {"silt-wallet": {enable: async () => ({accounts: {get: async () => MOCK_ACCOUNTS, subscribe: () => () => {}}, silt: {network: () => new Promise(() => {}), submit: async () => ({})}})}}};
  const wallet = createWallet({win, storage: memory()});
  const t = Date.now();
  const s = await wallet.connect();
  assert.equal(s.status, "connected");
  assert.ok(Date.now() - t < 3000);
});
