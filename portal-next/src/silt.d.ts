// Silt's chain and indexer code are plain ES modules shared with the current portal.
declare module "@silt/*" {
	const mod: any
	export = mod
}
declare module "@silt/config.mjs" {
	export const pickNetwork: (loc: Location) => any
	export const NETWORKS: Record<string, any>
	export const mockWalletAllowed: (pick: any) => boolean
	export const WALLET_INSTALL_URL: string
	export const V1_EXPLORER_URL: string
	export const TESTNET_FAUCET_URL: string
	export const DOCS_URL: string
	export const RUN_A_NODE_URL: string | null
}
declare module "@silt/wallet.mjs" {
	export const createWallet: (opts: any) => any
	export const explain: (e: any) => string
}
declare module "@silt/data/v2.mjs" {
	export const createV2: (network: any) => any
}
declare module "@silt/data/mock.mjs" {
	export const createMock: (opts?: any) => any
}
declare module "@silt/data/mock-wallet.mjs" {
	export const installMockWallet: (win: any, source: any) => void
}
declare module "@silt/search.mjs" {
	export const resolve: (input: string, ctx: any) => Promise<{ to: string | null; reason?: string }>
}
declare module "@silt/lib/units.mjs" {
	export const parsePrice: (text: string, round?: string) => any
	export const siltFor: (alpha: bigint, p: any, round?: string) => bigint
	export const alphaFor: (silt: bigint, p: any, round?: string) => bigint
	export const comparePrice: (a: any, b: any) => number
	export const formatPrice: (p: any, sig?: number) => string
	export const formatPercent: (x: number | null | undefined, ...r: any[]) => string
	export const formatAmount: (g: bigint, o?: any) => string
	export const shortAddress: (a: string) => string
	export const formatCompact: (g: bigint | null | undefined) => string
	export const formatPrice: (p: { n: number | bigint; d: number | bigint } | null | undefined, sig?: number) => string
	export const priceValue: (p: { n: number | bigint; d: number | bigint }) => number
	export const siltFor: (alpha: bigint, p: { n: number | bigint; d: number | bigint }, round?: string) => bigint
}
declare module "@silt/lib/book.mjs" {
	export const groupingSteps: (p: any) => number[]
	export const depthCurve: (book: any) => { bids: number[][]; asks: number[][] }
	export const spread: (book: any) => number | null
	export const quoteBuy: (book: any, o: { spend?: bigint | null; receive?: bigint | null }) => any
	export const quoteSell: (book: any, o: { spend?: bigint | null; receive?: bigint | null }) => any
	export const guardPrice: (q: any, bps: number, side: "buy" | "sell") => any
	export const excludeOwn: (book: any, side: "buy" | "sell", own: any[]) => any
	export const ownCrossed: (own: any[], side: "buy" | "sell", guard: any) => any[]
	export const effectiveImpact: (q: any, last: any) => { impact: number | null; vsLast: number | null }
	export const impactLevel: (i: number | null) => "low" | "medium" | "high"
	export const groupLevels: (levels: any[], side: "bid" | "ask", step?: number) => { price: number; exact: any; alpha: bigint; silt: bigint; offers: number; cumAlpha: bigint; cumSilt: bigint }[]
}
declare module "@silt/lib/units.mjs" {
	export const yearlyRate: (dailyReward: bigint, totalStaked: bigint, commission?: number) => number | null
	export const formatRate: (x: number | null | undefined) => string
	export const rateTooHigh: (x: number | null | undefined) => boolean
	export const RATE_TOO_HIGH: string
}
declare module "@silt/lib/return-now.mjs" {
	export const avgCommission: (validators: any[]) => number
	export const networkYearly: (x: { rewardPerDay: bigint; totalStaked: bigint; validators: any[] }) => number | null
	export const amountReturn: (x: { rewardPerDay: bigint; totalStaked: bigint; amount: bigint; validators: any[]; picks?: string[] }) => { perDay: bigint; pct: number; yearly: number } | null
}
declare module "@silt/lib/glossary.mjs" {
	export const GLOSSARY: Record<string, string>
	export const explain: (label: unknown) => string | null
}
declare module "@silt/ui.mjs" {
	export const blockDate: (n: number, head: any, blockMs?: number) => string
	export const feeFor: (ctx: any, call: any, redraw: () => void) => bigint | null
	export const feeText: (f: bigint | null) => string
	export const offerTemplate: (netuid: number, side: "buy" | "sell") => any
	export const orderLeft: (ctx: any, o: any) => string
	export const FEE_TITLE: string
	export const summarizeEvents: (events: any[] | undefined, ctx?: any) => string
}
declare module "@silt/lib/units.mjs" {
	export const parseAmount: (text: string) => bigint | null
	export const GRAIN: bigint
}
declare module "@silt/lib/address.mjs" {
	export const readAddress: (input: string) => { ok: true; account: string; silt?: string } | { ok: false; code: string; message: string }
	export const TEXT: { unknownTitle: string; unknownBody: string; unknownTick: string }
	export const pastedAs: (account: string) => string
}
declare module "@silt/pages/cost.mjs" {
	export const costFacts: (sch: any, block: number) => { allowedAt: number; waitBlocks: number; waitMs: number; now: bigint; perBlock: bigint; perHour: bigint; toFloorMs: number; atFloor: boolean; nextAfterRegistration: bigint }
}
declare module "@silt/lib/hotkey-earnings.mjs" {
	export const earningText: (e: { role: "validator" | "miner"; perDay: bigint }, shown: string, unit: string) => string
	export const siltValue: (grains: bigint, price: { n: number | bigint; d: number | bigint } | null | undefined) => bigint | null
}

declare module "@silt/lib/rpc.mjs" {
	export class Rpc { constructor(url: string, opts?: any); call(method: string, params?: any[]): Promise<any>; close(): void }
}
declare module "@silt/lib/meta.mjs" {
	export const readRegistry: (hex: string) => any
	export const decodeEvents: (reg: any, wire: string | null) => any[]
	export const describeError: (reg: any, e: any) => string | null
}
declare module "@silt/lib/tree.mjs" {
	export const TREE_LIMITS: { maxDepth: number; maxNodes: number; maxMs: number; maxInputBytes: number; maxShownItems: number; maxShownBytes: number }
	export class TreeLimit extends Error {}
	export const decodeTree: (types: any, id: number, input: any, limits?: any, now?: () => number) => { node: any; bytesUsed: number; bytesLeft: number }
	export const nodeText: (node: any) => string
	export const showText: (text: string) => string
}
declare module "@silt/lib/console-state.mjs" {
	export const PAGE: number
	export const HASHER_NAMES: string[]
	export const listable: (hashers: number[]) => boolean
	export const keyTypes: (reg: any, entry: any) => number[]
	export const keyInputKind: (types: any, typeId: number) => { kind: string; label: string; bits?: number; len?: number }
	export const storageKeyFor: (reg: any, pallet: string, item: string, inputs: string[]) => { key: string; complete: boolean }
	export const decodeKey: (reg: any, pallet: string, item: string, fullKey: string) => any[]
}
declare module "@silt/lib/block.mjs" {
	export const readBlock: (rpc: (m: string, p?: any[]) => Promise<any>, id: number | string, registryAt: (at: string) => Promise<any>) => Promise<any>
	export const explainBlock: (b: any, describeError: (e: any) => string | null) => any
}

declare module "@silt/lib/console-form.mjs" {
	export const MAX_DEPTH: number
	export type CallInfo = { pallet: string; method: string; docs: string; fields: { name: string; type: number; typeName?: string; docs: string }[] }
	export const shape: (types: any, id: number, rootCall: number) => any
	export const blank: (types: any, id: number, rootCall: number, depth?: number) => any
	export const blankVariant: (types: any, id: number, rootCall: number, variant: number, depth?: number) => any
	export const finish: (types: any, id: number, draft: any, rootCall: number, path?: string, depth?: number) => any
	export const listCalls: (reg: any) => CallInfo[]
	export const blankCall: (reg: any, call: CallInfo) => any[]
	export const buildCall: (reg: any, call: CallInfo, drafts: any[]) => { args: Record<string, any>; bytes: Uint8Array }
}
declare module "@silt/lib/console-hide.mjs" {
	export const isShown: (file: any, pallet: string, method: string) => boolean
	export const classify: (file: any, calls: { pallet: string; method: string }[]) => { ok: boolean; unclassified: string[]; overlaps: string[]; stale: string[]; shown: number; total: number }
}
