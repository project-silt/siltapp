// Chain configuration for Siltapp. The page never lets a URL hash choose a data source.
// Silt v2 (the Subtensor-based chain) is switched on by filling in V2 below in a release.

const UNIT = 1_000_000_000n;

export const MILESTONES = Object.freeze({
  // The chain installs the v47 rules at this block.
  bridge: 300_000,
  // The last proof-of-work block.
  lastMined: 400_000,
  // The first Silt v2 block height.
  v2First: 400_001,
});

// 0.25 SILT per mined block for blocks 1 to 400,000.
export const BLOCK_SUBSIDY_GRAINS = 250_000_000n;
export const MINED_SUPPLY_GRAINS = BigInt(MILESTONES.lastMined) * BLOCK_SUBSIDY_GRAINS; // 100,000 SILT
export const UNIT_GRAINS = UNIT;
export const TARGET_BLOCK_MS = 3000;

// Where the mining-era (v1) explorer reads the old chain and its history. One setting. At the launch
// switch rpc.siltnetwork.org serves v2 only, so the launch change is this line: "https://v1-rpc.siltnetwork.org".
export const LEGACY_RPC_BASE = "https://v1-rpc.siltnetwork.org";

export const LEGACY = Object.freeze({
  name: "Silt mainnet",
  endpoint: LEGACY_RPC_BASE + "/",
  history: LEGACY_RPC_BASE + "/history/v1",
  genesis: "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b",
  // Dec 4, 2026, 19:50 UTC, the genesis time as given by Lee (the launch record). Block 0 has no mining clock of its own; block 1's clock
  // reads 2026-12-04 19:52:12 UTC (checked against the chain), which fits.
  genesisTimeMs: Date.UTC(2026, 11, 4, 19, 50),
});
// The first chain's genesis message: plain UTF-8 text stored at this raw key (ASCII "silt:genesis:message").
export const GENESIS_MESSAGE_KEY = "0x73696c743a67656e657369733a6d657373616765";

// Silt v2 starts from a new genesis built from the state at block 400,000.
// Leave endpoint and genesis null until the signed v2 genesis hash is published.
// heightOffset maps a v2 block number to the network height shown in Siltapp
// (null: show v2 block numbers as they are).
export const V2 = Object.freeze({
  name: "Silt v2",
  endpoint: null,
  genesis: null,
  slotMs: 3000,
  heightOffset: null,
});
