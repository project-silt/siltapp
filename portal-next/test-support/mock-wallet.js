// TEST ONLY: a stand-in for Silt Wallet, injected by the browser tests with page.addInitScript. It is never part of the build or the package.
;(() => {
	const opts = window.__MOCK_WALLET__ ?? {}
	const subs = []
	const accounts = opts.accounts ?? [{ address: "5CkpHuYL2ja61aQESAhAnsyhVqvhnwMN65RsPP9fkFyYR6H7", name: "Test account", kind: "v2" }]
	window.__mockCalls = []
	window.injectedWeb3 = { "silt-wallet": { version: "1.1.0", enable: async (origin) => {
		window.__mockCalls.push(["enable", origin])
		if (opts.reject) throw { code: "Rejected" }
		const silt = {
			network: async () => opts.noGenesis ? { name: "Silt Testnet" } : ({ genesisHash: opts.genesis ?? "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534", name: "Silt Testnet", endpoint: "x", specVersion: 504 }),
			subscribeNetwork: () => () => {},
			submit: async (req, onStatus) => { window.__mockCalls.push(["submit", req]); onStatus?.({ id: "1", status: "awaiting-approval" }); const s = opts.submitStatus ? { id: "1", status: opts.submitStatus, error: opts.error } : { id: "1", status: "final", txHash: "0x" + "ab".repeat(32), blockNumber: 123, fee: "1500000" }; onStatus?.(s); return s },
		}
		if (!opts.old) silt.capabilities = async () => ({ network: "testnet", specVersion: 504, advanced: false, calls: opts.calls ?? ["Balances.transfer_keep_alive", "Staking.bond"] })
		return { accounts: { get: async () => accounts, subscribe: (cb) => { subs.push(cb); return () => {} } }, silt }
	} } }
})()
