// Siltapp's single entry point for chain reads.
// Through block 400,000 it reads the proof-of-work chain. Once Silt v2 is configured in
// chain/config.mjs and its observer serves the pinned genesis, every read moves to v2.
import {createLegacy} from "./legacy.mjs";
import {createV2} from "./v2.mjs";
import {LEGACY, V2, MILESTONES, MINED_SUPPLY_GRAINS} from "./config.mjs";

export {MILESTONES, MINED_SUPPLY_GRAINS};
export {milestoneEstimates, countdownParts, minedShareBps} from "./milestones.mjs";

export function createChain({legacy = createLegacy(LEGACY), v2 = createV2(V2)} = {}) {
  let active = legacy;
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
    readBlock: delegate("readBlock"),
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
export const {loadNetwork, era, readNetworkStats, readRecentBlocks, readBlock, readAccount, readFundedAccounts,
  readRankedAccounts, readMarket, readSubnet, readSubnetPosition} = chain;
