import assert from "node:assert/strict";
import test from "node:test";
import {createExplorer} from "./live.mjs";

test("market snapshots can skip ancestry and Explorer later reads the same pinned head", async () => {
  const block = height => "0x" + height.toString(16).padStart(64, "0");
  let best = 10;
  const headers = [];
  async function observer(_endpoint, method, ...params) {
    switch (method) {
      case "chain_getBlockHash": return block(params[0] ?? best);
      case "system_chain": return "Test network";
      case "state_getRuntimeVersion": return {specVersion: 30, specName: "silt-sdk"};
      case "chain_getFinalizedHead": return block(0);
      case "chain_getHeader": {
        const height = Number(BigInt(params[0]));
        headers.push(height);
        return {number: "0x" + height.toString(16), parentHash: block(Math.max(0, height - 1))};
      }
      case "state_call":
        if (params[0] === "SiltApi_consensus_state") return "0x000000";
        if (params[0] === "SiltApi_holder_query" && params[1] === "0x00") return "0x" + "00".repeat(66);
        if (params[0] === "SiltApi_holder_query" && params[1].startsWith("0x04")) return "0x040000";
    }
    throw new Error("Unexpected observer call " + method);
  }

  const explorer = createExplorer({endpoint: "test", genesis: block(0)}, observer);
  const view = await explorer.loadNetwork(null, null, false);
  assert.deepEqual(headers, [0, 10]);
  assert.deepEqual(view.recentBlocks, []);
  best++;
  const recent = await explorer.readRecentBlocks(view);
  assert.deepEqual(recent.map(row => row.hash), [10, 9, 8, 7, 6].map(block));
  assert.deepEqual(headers, [0, 10, 10, 9, 8, 7, 6]);
});
