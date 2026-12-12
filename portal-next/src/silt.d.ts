// Silt's chain and indexer code are plain ES modules shared with the current portal.
declare module "@silt/*" {
	const mod: any
	export = mod
}
declare module "@silt/config.mjs" {
	export const pickNetwork: (loc: Location) => any
	export const mockWalletAllowed: (pick: any) => boolean
	export const WALLET_INSTALL_URL: string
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
