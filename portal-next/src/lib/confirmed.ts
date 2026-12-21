/** When the newest confirmed block was made: its own time if it is in the latest-blocks list, else the newest block's time less 3 s for each block between them (counted from the list's own newest block, which can lag the head), else unknown. */
export const confirmedAt = (finalized: number, blocks: { height: number; time: number }[] | null): number | null =>
	blocks?.find((b) => b.height === finalized)?.time ?? (blocks?.[0] ? blocks[0].time - (blocks[0].height - finalized) * 3000 : null)
