import { V1_EXPLORER_URL } from "@silt/config.mjs"
import { useSilt } from "@/silt/SiltProvider"

/** The mainnet height of this chain's block 0 (400,000 on Silt mainnet; 0 where the chain keeps its own numbering). */
export const useHeightOffset = (): number => useSilt().source?.heightOffset ?? 0
/** The height shown for a block number the chain reports. The genesis block of a chain that continues the first one (offset > 0) has none: it
 *  is never "#400,000", which is always the first chain's last mined block. */
export const shownHeight = (raw: number, offset: number): number => raw + offset
export const isGenesis = (raw: number, offset: number): boolean => offset > 0 && raw === 0
/** A block of the first Silt chain (height 0 to the offset), or its hash, in the first chain's explorer (read-only, from v1's own RPC and history). */
export const v1BlockUrl = (ref: number | string): string => `${V1_EXPLORER_URL}/${ref}`
/** Heights up to the offset belong to the first chain. */
export const isV1Height = (shown: number, offset: number): boolean => offset > 0 && shown <= offset
