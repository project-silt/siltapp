/** When the newest confirmed block was made: its own time if it is in the latest-blocks list, else the newest block's time less 3 s a block, else unknown. */
export const confirmedAt = (finalized: number, best: number | undefined, blocks: { height: number; time: number }[] | null): number | null =>
	blocks?.find((b) => b.height === finalized)?.time ?? (blocks?.[0] && best ? blocks[0].time - (best - finalized) * 3000 : null)
