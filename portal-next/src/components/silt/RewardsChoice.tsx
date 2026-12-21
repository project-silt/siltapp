import { useEffect, useState } from "react"
import { ActionButton, Panel } from "@/components/silt/ui"
import { amount4, shortAddress } from "@/lib/format"
import { RESTAKE_NOTE } from "@/lib/rounds"
import { TxResult, useSendTx } from "@/silt/sendTx"

export const REWARDS_CHOICE_NOTE = "This choice covers all the SILT this account stakes. To do both, stake from two accounts and pick one choice on each."
const CHOICES = [["Staked", "Add rewards to my stake (compounds)"], ["Stash", "Pay to my free balance"]] as const

/** Where the chain pays this account's rewards, in words: the stake, the free balance, or something else a person may have set by hand. */
export const payeeText = (payee: any): string =>
	payee === "Staked" ? "Added to your stake (compounds)" : payee === "Stash" ? "Paid to your free balance"
		: payee === "Controller" ? "Paid to your controller account" : payee === "None" ? "Nowhere: rewards are not paid out"
		: payee && typeof payee === "object" && payee.Account ? `Paid to another account (${shortAddress(payee.Account)})` : "Somewhere other than your stake or free balance"

/**
 * "Where rewards go" for an account that already stakes: the current choice in words, both choices, and a Save that says what it changes.
 * (Silt Wallet takes Staking.set_payee from a page. The first stake sets it inside the Stake form.)
 */
export const RewardsChoice = ({ bonded, payee }: { bonded: bigint; payee: any }) => {
	const { send, state, busy } = useSendTx()
	const paidTo: "Staked" | "Stash" | null = payee === "Staked" || payee === "Stash" ? payee : null
	const [choice, setChoice] = useState<"Staked" | "Stash" | null>(paidTo)
	useEffect(() => setChoice(paidTo), [paidTo])
	const dirty = choice !== null && choice !== paidTo
	return (
		<div data-rewards-choice>
			<Panel title="Where rewards go" className="mt-4">
				<p className="mb-2 text-base" data-rewards-now><span className="text-foreground/60">Right now:</span> <b>{payeeText(payee)}</b></p>
				{paidTo === null ? <p className="border-warn/40 bg-warn/10 text-warn mb-2 rounded-lg border px-3 py-2 text-base">Your rewards go somewhere other than your stake or free balance. Choose one below and save to change it.</p> : null}
				<fieldset>
					<legend className="sr-only">Where rewards go</legend>
					{CHOICES.map(([v, text]) => (
						<label key={v} className="hover:bg-foreground/5 flex min-h-[4.4rem] cursor-pointer items-center gap-3 rounded-lg px-2 text-base">
							<input type="radio" name="where-rewards-go" value={v} checked={choice === v} onChange={() => setChoice(v)} className="accent-primary h-5 w-5" />
							{text}
						</label>
					))}
				</fieldset>
				<p className="text-foreground/70 mt-1 px-2 text-sm">{RESTAKE_NOTE}</p>
				<p className="text-foreground/60 mt-1 px-2 text-sm">{REWARDS_CHOICE_NOTE}</p>
				{dirty ? <p className="text-warn mt-2 px-2 text-base">This changes where rewards go for all {amount4(bonded)} SILT staked from this account.</p> : null}
				{dirty ? <ActionButton small disabled={busy} className="mt-1" onClick={() => choice && send({ pallet: "Staking", method: "set_payee", args: { payee: choice } }, { what: choice === "Staked" ? "Add rewards to my stake" : "Pay rewards to my free balance" })}>Save this choice</ActionButton> : null}
				<TxResult state={state} />
			</Panel>
		</div>
	)
}
