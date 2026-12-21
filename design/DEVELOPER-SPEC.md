# Siltapp "Developer" section: spec (draft for Lee and W7; no code yet)

Status: **draft, Dec 20.** Nothing here is built. A tool for people who work with the chain directly, like polkadot.js Apps, made for Silt: one page, read-only tools that need no wallet, and a form that sends any call through Silt Wallet. It runs on whichever network the page is on (mainnet at siltapp.io, testnet at testnet.siltapp.io), and the network switch moves between them.

## What is already in the repo (so this is mostly a front end)
- `portal/lib/meta.mjs` reads the chain's metadata (V14) into a type registry: types, the call and event variants, errors, and, per pallet, **storage items (hashers, key type, value type, default)** and **constants (raw bytes)**. It can encode a `{pallet, method, args}` call to SCALE bytes (`encodeCall`, used today only to ask the chain for a fee) and decode any value from a type id (`decodeValue`, `decodeEvents`).
- `portal/lib/scale.mjs` has storage-key building for every hasher the chain uses, and paged key reads already exist in `portal/data/v2.mjs`.
- The portal already has an address input (5… only, with the unseen-address check), a SILT amount input and the wallet connection.
- Gaps to fill: keep each pallet's call/event type ids and docs in the registry (today only the pallet's storage and constants are kept), support metadata V15 if the runtime moves to it, and turn raw values into readable ones (see "Showing values").

## Where it lives
- A new route `#/developer` with four tabs: **Chain state**, **Extrinsics**, **Constants**, **Events and errors**. A second-level address is kept in the hash (`#/developer/state/SubtensorModule/TotalStake`), so a page can be linked.
- Navigation: a "Developer" link in the footer and the phone drawer. Not in the header: it already holds six items at desktop width. *(Lee to confirm; the alternative is a seventh header item.)*
- Same layout, light/dark, local-time and wording rules as the rest of the site. No yearly figures. "Round", not "era", wherever a person reads it, except where the tab shows the chain's own names (a pallet, a storage item, an event): those are shown exactly as the chain spells them, and the page says so once at the top.

## 1. Chain state (read-only, no wallet)
- Pick **pallet → storage item**. The list comes from the metadata. Each item shows its docs, its key types and its value type.
- **Plain value** (no key): read it and show it.
- **Map with keys**: for items whose key hasher is `Blake2_128Concat`, `Twox64Concat` or `Identity` the page can list keys (50 at a time, "Next 50", never "all") by reading keys paged and decoding the key tail. For other hashers (`Blake2_128`, `Blake2_256`, `Twox128`, `Twox256`) keys can't be listed, so the page says so and asks for the key.
- **Look up one key**: one input per key part, built from the key type (address input for AccountId, integer for u16/u32/u64, hex for hashes). A value that isn't set shows "Not set" and says what the chain returns by default for this item.
- **At a block**: an optional "at block" field (a number, or a hash). State older than the node keeps is refused by the node; the page shows that message as it is. Default is the finalized head.
- All reads go through the node's `state_getStorage`, `state_getKeysPaged` and `state_getMetadata`, which the public RPC allows (`--rpc-methods safe`). No new node method, no indexer.
- Limits: 50 keys a page, one read in flight at a time, a value over 256 KB is shown as its size plus a "Show anyway" button.

### Showing values
A decoded value is a tree (structs, enums, lists, tuples), collapsed past two levels. Next to every raw number the page may add a reading, never in place of it:
- an account (32 bytes in an AccountId field) → its 5… address, linked to the Account page;
- an amount in a field the metadata names as a balance or currency type → "1.5 SILT" beside the raw grains (9 decimals);
- a block number → its mainnet height (with the offset the portal already applies), linked to the Block page;
- a hash → shortened with Copy.
"Raw" view shows the SCALE bytes in hex and a JSON copy button.

## 2. Extrinsics (needs Silt Wallet, and a wallet change: see below)
- Pick **pallet → call**. The list comes from the metadata, with each call's docs.
- The form is built from the call's argument types:
  - AccountId / MultiAddress → the address input (5… only; a Silt-address check, and the wallet's unseen-address warning as elsewhere);
  - a balance, or an amount in a currency type → a SILT amount input with 9 decimals, and the grains it means shown under the field ("= 1,500,000,000 grains"). The page treats a field as an amount only when its type name says so (Balance, Currency, Value…); any other integer shows a plain number input, and a "SILT / raw" switch on each integer lets a developer choose;
  - bool → a switch; enum → a select, then the chosen variant's fields; Option → "None / Some"; Vec → add and remove rows; bytes → text or `0x` hex; fixed arrays → rows; a nested call (`RuntimeCall` inside a call) → not offered.
- Every field shows its docs and its type name. A field can't be sent empty.
- **Preview** (before the wallet): the call as `Pallet.method` with every argument decoded back from the encoded bytes, the encoded call in hex with Copy, and the fee the chain quotes for it (the portal already asks `TransactionPaymentCallApi_query_call_info`).
- **Send with Silt Wallet** → the wallet's own review screen (see below). The result panel shows the status steps, the extrinsic hash and block, the fee, and the call's events decoded by the same registry, and links to the Block and Transaction pages.
- **What can be sent depends on the network (W7, DEV-1):**
  - **Testnet:** any call the wallet's reviewed metadata knows, except the permanent refusals below.
  - **Mainnet:** only the calls on the wallet's own allow-list (today the 15 in the wallet API's table, and any the wallet adds after W7 reviews each one). The call picker lists every call from the metadata so people can read about them, but calls off the allow-list are greyed with "Not sent from a website on mainnet", and the page also offers the preview and the hex for them. The page learns the allow-list from the wallet (`silt.capabilities()`, see below) and falls back to the 15-call table when the wallet is older.
  - **Never, on any network:** a call with an argument that is itself a call (`RuntimeCall`, e.g. `Utility`, `Scheduler`, `Sudo`, `Proxy`, `Multisig`), opaque call bytes, or an encrypted payload (`MevShield`); `System.set_code*`. The page greys these with the reason. This is a convenience: the wallet enforces it.

## 3. Constants, events and errors (read-only, from metadata)
- **Constants**: pallet → constant, decoded with its type, docs shown ("Existential deposit", "Max nominators"…), amounts read as SILT as in "Showing values".
- **Events**: pallet → event with its fields and docs. A "Recent" button reads the last 20 blocks' `System.Events` and lists the ones of this event, linked to their blocks (the page's own decode, no indexer needed).
- **Errors**: pallet → error with docs. The page also decodes a pasted error index (`Module(index, error)`), because that is what a failed call shows.
- **Calls**: the Extrinsics list doubles as the reference for what each call takes.

## 4. Networks
- The page uses the network it is on. The network switch (pill menu) keeps `#/developer/...` as a page that exists on both sites, so it lands on the same tab and item.
- The metadata is read once per runtime version and kept for the visit; it is read again when the head's spec version changes.
- Mainnet: read tools work as on testnet. For Extrinsics see "Mainnet and testnet" below.

## How Silt Wallet would sign these calls (revised after W7's review, DEV-1)
Today the wallet's dApp API (design/WALLET-DAPP-API.md v1) takes `silt.submit({address, genesisHash, call: {pallet, method, args}})` only for the 15 calls in its table; anything else returns `UnsupportedCall` before any prompt, and there is no polkadot.js signer (`signPayload`), because a polkadot.js signature can't carry the 5,367-byte ML-DSA-65 envelope. The page never builds or signs anything: the wallet composes the call from its own reviewed metadata and shows its own decoding.

**Why a deny list is not enough.** A list of "dangerous calls" can't be enforced mechanically on this runtime. Calls that move funds or control without being a plain transfer include: SubtensorModule coldkey swap and hotkey swap, HashedAccounts key rotation or registration, Contracts call/instantiate with value, MevShield (an opaque inner call), Scheduler and Preimage (deferred nested calls), AlphaAssets transfers, OrderBook place/update at any price, Staking bond/set_payee/validate (payee, commission), SafeMode deposits, `lock_stake`, Seats `set_validator_key`. Steward upgrades can add pallets before day 90, so any deny list goes stale. The threat is a compromised siltapp.io, and a person ticking a box is not a control against it. So the design is an allow-list on mainnet, and the generic path only where nothing real is at stake:

- **(a) The generic "advanced" path works only on the testnet.** The wallet checks **its own network's genesis hash** (not the page's claim, and not the origin). On any other genesis, including mainnet and any unknown chain, an `advanced` request fails with a new code `AdvancedNotAllowed` before any prompt.
- **(b) On mainnet the wallet signs only calls on an allow-list it owns,** each with its own review screen. Today that is the 15-call table. A call is added to it only by a wallet change that W7 reviews call by call (the Developer section itself adds none). The page asks `silt.capabilities()` and shows the answer.
- **(c) On every network the wallet refuses** any call with a `RuntimeCall`, opaque call-bytes or encrypted-payload argument (found by the call's types in the wallet's metadata, not by name).
- **(d) On every network the wallet refuses unknown pallets and calls:** anything not in the wallet's own reviewed metadata for the connected chain's spec version.
- **Two gates, both inside the wallet, neither reachable from the page (W3):** the wallet's existing global **Settings → "Subnet developer mode"** (off by default) must be on, and then a **per-site switch** "Allow developer calls" appears on that site's row in Connected sites, also off by default. Turning developer mode off turns every site's switch off. A site can't open the setting or deep-link to it; `AdvancedNotAllowed` carries plain text only and never says how to turn it on. The red banner and the tick before Approve stay too. None of this is what protects mainnet.
- **The testnet generic path is an allow-list by pallet, deny by default (W3):** the wallet allows only `SubtensorModule`, `Staking`, `OrderBook`, `Commitments`, `Session` and `System.remark` / `remark_with_event`, so a runtime upgrade that adds a pallet isn't allowed the moment it lands. Inside those pallets it still refuses: calls that hide or wrap another call (`Scheduler.*`, `MevShield.*`, `Utility` beyond plain batches, `Proxy.*`, `Multisig.*`, `Contracts.*`); calls that lose the account or its value (the coldkey and hotkey swap family, `transfer_stake*`, `transfer_alpha`, `burn_alpha`, `recycle_alpha`, `release_hotkey_ownership`, `disassociate_hotkey`, `lock_stake`, `move_lock`, `set_perpetual_lock`, `Balances.burn`, `Staking.set_controller`, `update_payee`, `chill_other`); root and sudo calls (`sudo_*`, `AdminUtils.*`, every `System` call but the two remarks, every `force_*`, the validator-count and staking-config calls); and deposit or key changes (`SafeMode.enter/extend`, `Preimage.*`, `Seats.bond_seat/rotate_seat_key/set_validator_key/end_guaranteed_seat`, `Commitments.set_commitment_to`). W3's full list is the wallet's to own and W7 reviews it; `HashedAccounts` and `Contracts` stay out entirely. W3 asks the fork session about `set_coldkey_auto_stake_hotkey`, `try_associate_hotkey` and the `*_for` weight calls (they act for another account); they are denied until answered.
- A site can set a payee only to `Staked` or `Stash`, in advanced calls too (`Staking.bond`, `set_payee`).
- On the testnet generic path the wallet shows its decoding of every argument with the banner and runs the unseen-address check on every account-typed argument. Its review screen shows raw integers with a caveat (a bare `u64` could be SILT grains or alpha) and converts to SILT or alpha only where the type name says so (`TaoCurrency`, `AlphaCurrency`); long `Vec` arguments are collapsed behind "show all" so Approve isn't buried; any argument the decoder can't name is refused.
- **No general signer.** No `signPayload` or `signRaw`, and no signing of bytes the wallet did not compose and decode.

New wallet API surface (v1.1, agreed with W3 on these terms):
```ts
silt.capabilities(): Promise<{
  network: "mainnet" | "testnet" | "other",
  specVersion: number,
  advanced: boolean,       // true only if Subnet developer mode AND this site's switch are on AND the wallet is on the testnet genesis; always false on mainnet
  calls: string[]          // exactly what the wallet signs from this site on this spec version, as "Pallet.method"
}>
silt.submit({ …, advanced?: true })   // unknown field ignored by v1 wallets
// new error code: AdvancedNotAllowed (plain text only; it never says how to turn the setting on)
```
- Available **only after `enable()`**, like `accounts.get`; before that it fails with the usual `Unauthorized`. It reveals no account, and nothing about other sites or settings.
- The **mainnet allow-list is per call** (`Pallet.method`), pinned to the reviewed spec version, not per pallet. The by-pallet list with its exceptions applies only to the testnet generic path. Also kept out of the testnet generic path, each only with its own review: AlphaAssets transfers, `OrderBook.place_offer` and `update_offer`, `SubtensorModule.lock_stake`, `Seats.set_validator_key`.
- `advanced` is only ever sent on the testnet and only when `capabilities().advanced` is true. A v1 wallet has neither the method nor the flag, so the page behaves as for a wallet that signs only the 15 calls.

Size (W3): one wallet release, about a week with tests, then W7's review; no manifest or permission change. polkadot.js Apps itself can't be used: the chain's metadata declares only Ed25519, Sr25519 and Ecdsa signatures, so it rejects the 5,367-byte ML-DSA signature; `silt.submit` is the practical route.

Fallback if W3 would rather not ship even the testnet path: the Extrinsics tab shows the preview and the hex everywhere, and sends only the calls the wallet already signs. The three read-only tabs depend on none of this.

## Mainnet and testnet
- **Read-only tabs** (state, constants, events and errors): the same on both, from the start (W7 accepted them as specified).
- **Extrinsics, mainnet:** the 15 reviewed calls, through the wallet's own reviews (nothing new that a person couldn't already do from Trade, Stake and the other pages), with the picker showing everything else read-only. A one-line notice on the tab: "This is the real network; calls here use real SILT for fees."
- **Extrinsics, testnet:** any call the wallet's metadata knows, behind the wallet's switch and the Advanced banner.

## Safety notes (for W7)
- The page never builds a signed transaction, and holds no keys. All bytes the wallet signs are composed and decoded by the wallet, and what a compromised page can make the wallet sign on mainnet is limited to the wallet's own allow-list, each reviewed.
- The preview's encoded call is the page's own encoding and is informational (the fee query). The wallet's decoding is the one the person is asked to approve.
- Reads only ask the node methods it already allows, one at a time, with page and size limits, so the tab can't be used to hammer the node. Every read has a timeout.
- Field values are never rendered as HTML. Text from the chain (docs, names, byte strings) is shown as text.
- Hex and address inputs are validated before encoding; a Silt-address field rejects anything but a 5… address.
- Metadata is untrusted input: sizes and nesting depth are capped in the registry reader (it already caps vector sizes); an unknown type shows "can't show this type" and the raw bytes rather than failing.
- No data leaves the browser except to the page's own RPC node.

## Build plan (after W7 accepts this spec)
1. Registry additions (pallet call/event types and docs, V15), key listing, value tree with readings. Unit tests against a recorded testnet metadata.
2. Chain state, Constants, Events and errors tabs. Testnet via W6, W7 review.
3. Form builder and preview, with the mock wallet. Then, once W3 ships the wallet change, the real send, tested with the real wallet (W3) on testnet.
4. siltapp.io after Lee's OK, each step W7 reviewed first.

## Open questions
- **Lee:** footer-and-drawer link, or a header item? Mainnet Extrinsics now means the 15 reviewed calls only (W7's rule); testnet gets any call. Is that what you want from the first release?
- **W3:** agreed in principle (Dec 20): testnet-only generic path, mainnet allow-list, by-pallet allow-list, two gates, about a week. To settle: `silt.capabilities()`.
- **W7:** is "allow-list on mainnet, generic only on the testnet genesis" what you require? Anything to add to the call-type refusals?
