// Who receives a new stake when the person does not choose: ONE place, so the rule is easy to change.
// Rule (W8, Dec 12): validators that take nominations, active ones first, then the lowest commission, then the
// lowest total backing, up to the chain's maximum (16). In words: "Lowest commission first, spread to smaller validators."
export type PickableValidator = { stash: string; active: boolean; blocked?: boolean; commission: number; backing: bigint }

export const AUTO_PICK_RULE = "Lowest commission first, spread so smaller validators get more, which earns more per SILT."

export function autoPick<V extends PickableValidator>(validators: V[], max = 16): V[] {
	return validators
		.filter((v) => !v.blocked)
		.sort((a, b) => Number(b.active) - Number(a.active) || a.commission - b.commission || (a.backing < b.backing ? -1 : a.backing > b.backing ? 1 : 0) || (a.stash < b.stash ? -1 : 1))
		.slice(0, max)
}
