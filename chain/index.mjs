// Siltapp's single entry point for chain reads.
// Through block 400,000 it reads the proof-of-work chain. Once Silt v2 is configured in
// chain/config.mjs and its observer serves the pinned genesis, every read moves to v2.
import {createLegacy} from "./legacy.mjs";
import {createV2} from "./v2.mjs";
import {LEGACY, V2, MILESTONES, MINED_SUPPLY_GRAINS} from "./config.mjs";

export {MILESTONES, MINED_SUPPLY_GRAINS};
export {milestoneEstimates, countdownParts, minedShareBps} from "./milestones.mjs";

const HEIGHT = /^(0|[1-9][0-9]{0,9})$/, BLOCK_HASH = /^0x[0-9a-f]{64}$/;

export function createChain({legacy = createLegacy(LEGACY), v2 = createV2(V2)} = {}) {
  let active = legacy;
  // The first chain stays readable, read-only, from its own node and history index, whatever the page is showing: heights 0 to
  // 400,000 and its block hashes. Reads of it need a view of that chain, kept for a minute.
  let first = null;
  const firstView = async () => {
    if (!first || Date.now() - first.at > 60_000) first = {at: Date.now(), view: await legacy.loadNetwork(null, null, false)};
    return first.view;
  };
  async function readBlock(input, view) {
    if (active === legacy) return legacy.readBlock(input, view);
    const q = String(input).trim().toLowerCase();
    // Heights up to the last mined block are always the first chain's, so #400,000 is its last block and Silt v2's first block is #400,001.
    // The boundary is the offset v2 was started with (its chain's own SiltHeightOffset, set at its release); the mined chain's end if none is set.
    const boundary = v2.network?.heightOffset ?? MILESTONES.lastMined;
    if (HEIGHT.test(q) && Number(q) <= boundary) return legacy.readBlock(q, await firstView());
    try { return await v2.readBlock(input, view); }
    catch (error) {
      if (!BLOCK_HASH.test(q)) throw error;
      try { return await legacy.readBlock(q, await firstView()); } // a hash Silt v2 doesn't know may be a block of the first chain
      catch { throw error; }
    }
  }
  async function loadNetwork(...args) {
    if (v2.configured) {
      try {
        const view = await v2.loadNetwork();
        if (view.height > 0) { active = v2; return view; }
      } catch (error) {
        // Before v2 starts, or while its observer is unreachable, the PoW chain stays the source.
        if (active === v2) throw error;
      }
    }
    return legacy.loadNetwork(...args);
  }
  const delegate = name => (...args) => active[name](...args);
  return {
    loadNetwork,
    era: () => active.era,
    readNetworkStats: delegate("readNetworkStats"),
    readRecentBlocks: delegate("readRecentBlocks"),
    readBlock,
    // Always the first chain's: its genesis message.
    readGenesisMessage: async () => (await legacy.readGenesisMessage?.()) ?? null,
    readAccount: delegate("readAccount"),
    readFundedAccounts: delegate("readFundedAccounts"),
    readRankedAccounts: delegate("readRankedAccounts"),
    readMarket: delegate("readMarket"),
    readSubnet: delegate("readSubnet"),
    readSubnetPosition: delegate("readSubnetPosition"),
  };
}

export const MAINNET_GENESIS = LEGACY.genesis;
export const chain = createChain();
export const {loadNetwork, era, readNetworkStats, readRecentBlocks, readBlock, readGenesisMessage, readAccount, readFundedAccounts,
  readRankedAccounts, readMarket, readSubnet, readSubnetPosition} = chain;
