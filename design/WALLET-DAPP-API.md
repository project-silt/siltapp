<!-- Copy of the agreed API: wallet repo project-silt/wallet, branch v2-silt-only, WALLET-DAPP-API.md (commit e53e6ec). Do not edit here; change it there by agreement and copy it back. -->

# Silt Wallet ↔ dApp connection API (v1)

Status: **agreed between W3 (wallet) and W4 (siltapp), Dec 10.** This file is the source of truth.
siltapp's `design/WALLET-DAPP-API.md` follows it. Change it only by agreement, and bump `version`.

Plan task: D8 (wallet), E2 (siltapp).

## Why the wallet builds the transaction

Silt v2 signatures are 5,367-byte ML-DSA-65 envelopes (`signature_version` 8, or the legacy
profile-11 format for migrated v1 accounts). A dApp that built its own extrinsic would need the
wallet's post-quantum codec and the runtime metadata. siltapp is a static site with no build
step. So the **wallet builds, decodes, previews, signs and submits** the call. The dApp only says
which call with which arguments, then follows the status.

The user always reviews the wallet's own decoding of the exact call bytes it signs (D7), never
the dApp's description. There is no blind signing.

## 1. Discovery

```js
window.injectedWeb3["silt-wallet"] = { version: "1.0.0", enable(originName) → Promise<Injected> }
```

- The key is `silt-wallet`, not `talisman`, so a page can tell Silt Wallet from other extensions.
- The wallet injects at `document_start`. A page should still wait up to about 1 s before saying
  "not installed".

## 2. enable(originName)

- The first call from an origin opens the wallet's connect prompt. It shows the origin and the
  name the page gave. The user picks which accounts to share.
- Rejected → throws `{code: "Rejected"}`.
- Origin not on the allow-list → throws `{code: "Unauthorized"}` without a prompt.
- Allow-list for v1:
  - `https://siltapp.io`
  - `https://testnet.siltapp.io`
  - `https://localnet.siltapp.io`
  - `http://127.0.0.1:<any port>` and `http://localhost:<any port>`, for development.
- Revoking a site in the wallet's **Connected sites** page makes every later call throw
  `Unauthorized`. It also fires `accounts.subscribe` with `[]`.
- Locked wallet: `enable` and `submit` open the wallet's unlock prompt. The page never sees the
  password. If the user closes it, they throw `{code: "Locked"}`.

Returns `Injected`:

```ts
{
  accounts: {
    get(): Promise<Account[]>,
    subscribe(cb: (accounts: Account[]) => void): () => void,   // returns unsubscribe
  },
  silt: SiltApi,
}
Account = { address: string /* SS58, prefix 42 */, name?: string, kind: "v2" | "legacy" }
```

Watch-only accounts are never shared.

**Not in v1:** the polkadot.js `signer` (`signPayload`, `signRaw`). A polkadot.js signature can't
carry a 5,367-byte ML-DSA envelope or signature version 8, so a generic dApp couldn't use it
anyway. `injected.signer` is `undefined` in v1. It may come later, returning `signedTransaction`.

## 3. The Silt API (`injected.silt`)

```ts
silt.network(): Promise<{ genesisHash: "0x…", name: string, endpoint: string, specVersion: number }>
silt.subscribeNetwork(cb): () => void

silt.submit(request: {
  address: string,                 // one of the shared accounts
  genesisHash: "0x…",              // the chain the page is showing; the wallet refuses if different
  call: { pallet: string, method: string, args: object },
  memo?: string,                   // short line the page suggests; the wallet shows its OWN
                                   // decoding first and the memo below it, marked "from <origin>"
}, onStatus?: (s: TxStatus) => void): Promise<TxStatus /* the last one */>

TxStatus = {
  id: string,                       // the wallet's request id
  status: "awaiting-approval" | "rejected" | "submitted" | "in-block" | "final"
        | "failed" | "dropped",
  txHash?: "0x…", blockHash?: "0x…", blockNumber?: number,
  fee?: string,                     // actual fee in grains of SILT, from TransactionFeePaid
  events?: { pallet: string, name: string, data: object }[],   // this extrinsic's events only
  error?: { code: ErrorCode, message: string },  // set for rejected, failed and dropped
}
```

- The promise resolves on `final`, `failed`, `rejected` or `dropped`. It never rejects once a
  request id exists. `onStatus` sees every step.
- A call that fails in its block is `failed` with `ChainError` at `in-block`, and the promise
  resolves then. It does not wait for `final`.
- `events` lets the page show fills before its indexer catches up (`OrderBook.Trade`,
  `OrderBook.OfferPlaced`, `Staking.Bonded`, and so on). Values are JSON: big numbers are
  decimal strings, accounts are SS58.
- Fees are SILT only. If the account's free SILT can't pay the quoted fee, the wallet shows the
  warning and disables Approve. If the user closes the prompt then, the result is `failed` with
  `InsufficientFee`.
- One prompt at a time per origin. A second `submit` while one is awaiting approval waits in a
  queue. The wallet shows "2 requests" in the prompt.

### Units and shapes

- Amounts are **decimal strings in grains**: 1 SILT = 1 alpha = 10⁹ grains. This is the same unit
  siltapp calls rao.
- Prices are exact fractions `{n, d}` (u32 each), SILT per alpha, as `Price` in
  `pallet-silt-orderbook`. Both tokens have 9 decimals, so the grain ratio is the token ratio.
- Accounts are SS58 strings.
- Percents are integers from 0 to 100.
- Unit enum variants are strings (`"Buy"`, `"Rest"`, `"Staked"`). A variant with data is a
  one-key object (`{"Account": "5…"}`).

### Calls a page may send (v1)

| pallet.method | args | notes |
|---|---|---|
| `OrderBook.place_offer` | `{netuid, side: "Buy"\|"Sell", amount, price: {n,d}, stake_to: ss58\|null, from_hotkey: ss58\|null, on_limit: "Rest"\|"Cancel"}` | `on_limit: "Cancel"` refunds the rest only at `MaxCrossingsPerCall` or as dust; if the price guard stops matching, the rest rests on the book as an open order with a refundable deposit |
| `OrderBook.update_offer` | `{offer_id, new_amount, new_price: {n,d}}` | `new_amount` `"0"` cancels |
| `OrderBook.cancel_offer` | `{offer_id}` | |
| `Staking.bond` | `{value, payee}` | `payee`: `"Staked"`, `"Stash"`, `"None"` or `{"Account": ss58}` |
| `Staking.bond_extra` | `{max_additional}` | |
| `Staking.nominate` | `{targets: ss58[]}` | 1 to 16 targets |
| `Staking.unbond` | `{value}` | instant for nominators; see below |
| `Staking.withdraw_unbonded` | `{num_slashing_spans}` | only needed by validators (28-era delay) |
| `Staking.chill` | `{}` | stop nominating; the bond stays |
| `Staking.set_payee` | `{payee}` | |
| `Staking.payout_stakers` | `{validator_stash, era}` | anyone may call it |
| `AutoBuy.set_plan` | `{plan: [[netuid, percent], …]}` | at most 8 entries, total ≤ 100, no repeats. `{plan: []}` turns auto-buy off. There is no `clear_plan`. |
| `SubtensorModule.stake_alpha` | `{hotkey, netuid, amount}` | |
| `SubtensorModule.unstake_alpha` | `{hotkey, netuid, amount}` | |
| `SubtensorModule.register_network` | `{hotkey}` | the wallet shows the current burn |

- **Unstaking a nominator** (Silt rule): `unbond` releases the SILT at once when the account
  isn't a validator and hasn't been one in the last 28 eras. Unstaking during an era forfeits
  that era's reward on the part unstaked. The wallet says this in the preview.
- Anything not in the table → `failed` with `UnsupportedCall`, before any prompt.
- The wallet always refuses `Sudo`, `Utility` batches, `Proxy`, `Multisig`, `AdminUtils`,
  `Balances.transfer_*`, `SubtensorModule.transfer_alpha` and any other call that sends funds to
  another account. Transfers are made in the wallet itself.
- Bad or missing args → `failed` with `BadArgs`, and `message` names the field.

### Error codes

| code | meaning |
|---|---|
| `Rejected` | the user said no |
| `Unauthorized` | origin not allowed, not connected, or revoked |
| `WrongNetwork` | `genesisHash` differs from the wallet's network |
| `UnknownAccount` | `address` isn't one of the accounts shared with this origin |
| `UnsupportedCall` | the call isn't in the table above |
| `BadArgs` | the args don't encode for this runtime |
| `InsufficientFee` | not enough free SILT for the fee |
| `Locked` | the user closed the unlock prompt |
| `ChainError` | the call failed on chain; `message` is `Pallet.Error: docs` |
| `Dropped` | the node dropped or rejected the transaction, or it wasn't included in time |

## 4. Rules for the page

- Never ask for or handle a seed, key or password.
- Store only the connected addresses (for a silent reconnect on the next visit).
- Read balances, the book and staking from your own RPC node, not through the wallet.
- Show "siltapp is an interface to the on-chain order book; your wallet signs every order" on
  Trade and in the connect dialog.

## 5. How the wallet does it (for reviewers)

- A content script runs in every page at `document_start` and injects `page.js`. It relays
  messages only between that page and the background, tagged with the page's origin as the
  browser reports it (`sender.origin`), never as the page claims.
- The background keeps authorized sites in `chrome.storage.local` (`siltSites`): origin, the
  accounts shared, and when. It checks the origin on every message.
- A prompt opens as a small wallet window. Approving a `submit` runs the same review panel as the
  wallet's own screens: compose the call from the runtime metadata, decode those bytes back into
  plain words, show the SILT fee and balance, sign in the background, and submit.
