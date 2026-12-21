import { useSilt } from "@/silt/SiltProvider"
import { pickNetwork } from "@silt/config.mjs"

/** True only on the Silt testnet (never on mainnet). The local mock chain counts as the testnet only when a test asks for it. */
export const useIsTestnet = (): boolean => {
	const { pick } = useSilt() as any
	return pick?.network?.badge === "Testnet" || (pick?.mode === "mock" && (globalThis as any).__SILT_MOCK_TESTNET === true)
}

/** The same answer outside React (route guards): the page address decides the network, exactly as the provider does. */
export const isTestnetNow = (): boolean => {
	const pick = pickNetwork(location) as any
	return pick?.network?.badge === "Testnet" || (pick?.mode === "mock" && (globalThis as any).__SILT_MOCK_TESTNET === true)
}
