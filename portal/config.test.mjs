import test from "node:test";
import assert from "node:assert/strict";
import {NETWORKS, HOSTS, pickNetwork, hasPinnedGenesis} from "./config.mjs";

const at = hostname => ({hostname, search: ""});
const G = "0x" + "ab".repeat(32);

test("release check: every configured network that has an endpoint pins a 32-byte genesis", () => {
  for (const [name, n] of Object.entries(NETWORKS)) if (n.endpoint) assert.ok(hasPinnedGenesis(n), `${name} has an endpoint but no pinned genesis`);
});
test("a public host with an endpoint but no genesis is not live", () => {
  const nets = {mainnet: {label: "Silt", endpoint: "wss://rpc.example/", genesis: null, indexer: null}};
  const pick = pickNetwork(at("siltapp.io"), nets);
  assert.equal(pick.mode, "not-live");
  assert.equal(pick.reason, "genesis-not-pinned");
});
test("a malformed genesis is refused too (short, no 0x, upper case is fine to refuse)", () => {
  for (const g of ["0x1234", "ab".repeat(32), "0x" + "zz".repeat(32), "0x" + "AB".repeat(32), "", undefined]) {
    assert.equal(hasPinnedGenesis({genesis: g}), false, String(g));
    assert.equal(pickNetwork(at("siltapp.io"), {mainnet: {endpoint: "wss://rpc.example/", genesis: g}}).mode, "not-live");
  }
});
test("a public host with endpoint and pinned genesis runs", () => {
  const pick = pickNetwork(at("siltapp.io"), {mainnet: {label: "Silt", endpoint: "wss://rpc.example/", genesis: G}});
  assert.equal(pick.mode, "v2");
});
test("mainnet with the placeholder genesis is not live; testnet is live", () => {
  assert.equal(pickNetwork(at("siltapp.io")).mode, hasPinnedGenesis(NETWORKS.mainnet) ? "v2" : "not-live");
  assert.equal(pickNetwork(at("testnet.siltapp.io")).mode, "v2");
});
test("unknown public host falls to mainnet rules, never to mock or a dev node", () => {
  assert.equal(pickNetwork({hostname: "evil.example", search: "?data=mock&node=ws://x"}).mode, hasPinnedGenesis(NETWORKS.mainnet) ? "v2" : "not-live");
});
