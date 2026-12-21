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
- Not offered, whatever the wallet might allow: calls that send funds to another account (`Balances.transfer*`, `SubtensorModule.transfer_alpha`, `transfer_stake`), `Sudo`, `Utility` batches, `Proxy`, `Multisig`, `AdminUtils`, runtime upgrades (`System.set_code*`). The page greys them with the reason. This is a convenience: the wallet enforces the same list.

## 3. Constants, events and errors (read-only, from metadata)
- **Constants**: pallet → constant, decoded with its type, docs shown ("Existential deposit", "Max nominators"…), amounts read as SILT as in "Showing values".
- **Events**: pallet → event with its fields and docs. A "Recent" button reads the last 20 blocks' `System.Events` and lists the ones of this event, linked to their blocks (the page's own decode, no indexer needed).
- **Errors**: pallet → error with docs. The page also decodes a pasted error index (`Module(index, error)`), because that is what a failed call shows.
- **Calls**: the Extrinsics list doubles as the reference for what each call takes.

## 4. Networks
- The page uses the network it is on. The network switch (pill menu) keeps `#/developer/...` as a page that exists on both sites, so it lands on the same tab and item.
- The metadata is read once per runtime version and kept for the visit; it is read again when the head's spec version changes.
- Mainnet: read tools work as on testnet. For Extrinsics see "Mainnet and testnet" below.

## How Silt Wallet would sign an arbitrary call
Today the wallet's dApp API (design/WALLET-DAPP-API.md v1) takes `silt.submit({address, genesisHash, call: {pallet, method, args}})`, but only for the 15 calls in its table. Anything else returns `UnsupportedCall` before any prompt, and `injected.signer` (polkadot.js `signPayload`) is deliberately absent, because a polkadot.js signature can't carry the 5,367-byte ML-DSA-65 envelope. So the page must not build or sign anything: the wallet has to compose the call from the chain metadata itself (it already does this for the table) and show its own decoding. What W3 would add, as a small, opt-in change:

1. **A per-site switch in the wallet.** In the wallet's Connected sites page, each site gets "Allow developer calls" (default **off**). It can only be turned on inside the wallet, with a warning, never from the page, and it only applies to the origins already on the allow-list (siltapp.io, testnet.siltapp.io, localhost for development).
2. **A new request, not a loosened old one:** `silt.submit({address, genesisHash, call, memo, advanced: true})`. With `advanced` absent the wallet behaves exactly as today. With `advanced: true` and the switch off it fails with a new code `AdvancedNotAllowed`, before any prompt. With the switch on:
   - the wallet **composes the call from its own copy of the runtime metadata** from `{pallet, method, args}` (the same JSON shapes as today: amounts as decimal strings of grains, accounts as SS58, one-key objects for enum variants) and fails with `BadArgs` naming the field if it doesn't encode;
   - it **still refuses** everything it refuses now (`Sudo`, `Utility` batches, `Proxy`, `Multisig`, `AdminUtils`, `Balances.transfer*`, `transfer_alpha`, `transfer_stake`, any call that sends funds away) and adds `System.set_code*` and nested calls. These fail with `UnsupportedCall` even with the switch on;
   - the review screen shows the wallet's own decoding of the bytes it will sign, argument by argument, from the metadata, with a red **Advanced call: Silt Wallet doesn't explain this one in plain words** banner, the fee and balance as now, and **Approve is enabled only after the person ticks "I know what this call does"**. The page's memo is shown below, marked "from <origin>", as today;
   - **the existing guards run generically:** every account-typed argument goes through the unseen-address check, and a destination-type argument (a payee, a `dest`, a `stake_to`) gets the rewards-destination warning; calls already in the table keep their special reviews and are not affected by `advanced`;
   - one prompt at a time per origin, and the same status steps and events as today.
3. **Not a general signer.** No `signPayload`/`signRaw`, no signing of bytes the wallet did not compose and decode.

Fallback if W3 would rather not ship this: the Extrinsics tab shows the same preview and the encoded call hex, with a note "Silt Wallet doesn't send this kind of call from a site yet", and a Copy button, so a developer can use the wallet's own screens or tools. The three read-only tabs don't depend on any of this.

## Mainnet and testnet
Recommended: ship the read-only tabs first on both networks. Ship Extrinsics after the wallet change, **enabled by default on testnet; on mainnet it works the same but the tab opens with a one-line notice** ("This is the real network; calls here use real SILT for fees") and the wallet's switch (default off) is the real gate. *(Lee to confirm both networks from the start, or testnet first.)*

## Safety notes (for W7)
- The page never builds a signed transaction, and holds no keys. All bytes the wallet signs are composed and decoded by the wallet.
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
- **Lee:** footer-and-drawer link, or a header item? Extrinsics on mainnet from the start, or testnet first?
- **W3:** is the per-site "Allow developer calls" switch and `advanced: true` acceptable, and what is its deny list for the generic path?
- **W7:** is the generic guard set (account-typed arguments and destination arguments) enough, or must the generic path refuse calls that touch a staking or rewards destination entirely?
