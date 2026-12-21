# Silt Console: spec (draft for Lee and W7; no code yet)

Status: **draft, Dec 20. Nothing here is built.** This replaces the earlier from-scratch plan in `DEVELOPER-SPEC.md` (kept for its wallet-side terms, which still hold).

Silt Console is our own build of polkadot.js Apps (Apache-2.0), with all its tabs and its look, served at `siltapp.io/console/` (testnet: `testnet.siltapp.io/console/`), on one network at a time with the network switch. Accounts come only from Silt Wallet, and every signature goes through it.

## 1. What we host
- A fork of `polkadot-js/apps`, pinned to one upstream release tag, built to static files and served by the same Caddy as the portal. No server code, no new container.
- All upstream tabs stay: Accounts, Network (Explorer, Blocks, Staking, ...), Developer (Chain state, Extrinsics, RPC calls, Sudo, ...), Settings. Look and colours unchanged. Silt-only changes are listed in section 3 and are small.
- Credit: upstream `LICENSE` and a `NOTICE` entry (Apache-2.0 section 4: keep the licence, mark changed files, keep notices). Third-party material rules apply: nothing from `design/references/`.
- Network: one endpoint per site (mainnet `wss://rpc.siltnetwork.org`, testnet `wss://testnet-rpc.siltnetwork.org/`). The endpoint picker is reduced to the site's own network; the custom-endpoint box is removed, so a page can't be pointed at an attacker's node (the wallet checks the genesis anyway). The network switch is the portal's pill menu, which lands on the same Console tab on the other site.

## 2. Hard problems, to settle by a spike before any build
These decide whether "1:1" is possible. A spike is a throwaway local build against testnet, about 2-3 days, no shipping.
1. **Reading Silt blocks.** Silt extrinsics carry an ML-DSA signer address (account, version, algorithm, generation, key, commitment, signature; about 5,367 bytes) in the address slot, and the metadata declares only the three classic signature types (W3). Stock polkadot.js decodes blocks and extrinsics from the metadata, so Explorer, block pages and any extrinsic list may fail or mis-decode. Likely fix: a type override and a small decoder patch in `@polkadot/types` use (or a custom `ExtrinsicV4` shape) for Silt, the way the portal's `decodeExtrinsic` already does. If it can't be fixed without a deep fork, the Explorer tab becomes the portal's explorer (a link, not 1:1) and we say so.
2. **Signing.** polkadot.js signs with a `signer` object whose result is a signature over a payload. Silt Wallet has no `signPayload` (an ML-DSA envelope doesn't fit it), only `silt.submit({call})`, where the wallet composes, shows and signs the call itself. So Console replaces the signing step: instead of "sign this payload, then submit", the Extrinsics page and every "Submit transaction" dialog call a Silt submit adapter with `{pallet, method, args}` taken from the call the user built. The wallet's review screen is the approval. The adapter must also report the status steps back (in block, finalised, failed with the decoded error) into upstream's status toasts.
3. **Accounts.** Upstream keeps accounts in the keyring (browser-stored keys, or extension accounts through `injectedWeb3`). We remove the keyring creators (see section 3) and expose Silt Wallet's accounts (after `enable()`) as the only account source, as extension-like accounts, which upstream already supports for display and selection. Balances, staking pages and the like then read them through the normal API.
4. **Public RPC limits.** Our nodes run `--rpc-methods safe`. Upstream's Developer > RPC calls and some Network pages use unsafe methods; those return errors. Plan: leave them (they say "not available on this node"), and hide the RPC calls tab. To be confirmed in the spike.
5. **Hosting under `/console/`.** Upstream builds at the site root; we must confirm the build works with a path prefix and hash or query routing (it uses `#/` paths already, which is the usual fix), with a strict Content-Security-Policy that has no `unsafe-eval` if the bundle allows it (the WASM crypto needs `wasm-unsafe-eval`; to confirm).

**W3 confirmed point 1 on the testnet metadata (Dec 20):** it lists the signature enum as Ed25519/Sr25519/Ecdsa only (extrinsic versions 4 and 5), and polkadot.js fails on a Silt-signed extrinsic ("Expected input with 64 bytes... found 63"). So Explorer's block and extrinsic views break on signed Silt transactions until either the chain's metadata declares the ML-DSA variant (a runtime decision for Lee and the fork session) or Console patches its type registry. W3's probe scripts are in `/private/tmp/claude-501/s/485540573857/scratchpad/pjs` for the spike.

If 1 or 2 fails, we stop and tell Lee before spending more: the fallback is the reduced from-scratch Developer section in `DEVELOPER-SPEC.md`.

## 3. The Silt patch set (kept as small and separate as we can)
All our changes live in one overlay package and a short, fixed list of patched upstream files, never spread through the code.
1. **Chain config**: only the Silt network per site; ticker `SILT`, 9 decimals, SS58 prefix 42 (5… addresses); our genesis hashes; our logo and name; no other chains in the picker.
2. **Accounts**: keyring creators off (Add account, Add via seed, Restore from JSON, Add via Qr, Add hardware, Create multisig/proxy-to-keyring, Derive). The Accounts tab says plainly, at the top: "Accounts come from Silt Wallet. Silt rejects in-browser keys (they aren't post-quantum), so creating or importing accounts is turned off here." Silt Wallet accounts show with a "Silt Wallet" badge.
3. **Signing**: the Silt submit adapter (section 2.2) replaces the signer for every send. No in-browser signing path remains, and a build check fails if `keyring.pair` signing code is reachable.
4. **Address display**: only 5… addresses; "Silt address" wording; "round", not "era", in text we control (labels coming from upstream i18n are overridden in our locale file, so the diff is small).
5. **Hide-list** (section 5), applied once, from metadata, in one place.
6. **Out of the build**: telemetry, "Add website to your bookmarks", external links to non-Silt services we don't vouch for, the endpoint box, auto-update checks to polkadot.js services, and any third-party script or font loaded from another origin (the CSP forbids them).

## 4. Wallet side (agreed in principle with W3 and W7 for the *portal* design; **re-agree for Console**)
What is already agreed (see `DEVELOPER-SPEC.md`): `silt.capabilities()` (after `enable()`, `{network, specVersion, advanced, calls[]}`), `silt.submit({advanced: true})`, error `AdvancedNotAllowed`, the wallet composes and decodes calls from its own metadata, refuses by type any `RuntimeCall`, opaque bytes or encrypted payload, refuses unknown calls, and runs the unseen-address and rewards-destination guards (and fund-moving proxy types, which Lee adds) on the decoded call.

**This conflicts with Lee's direction and needs his decision.** W7 ruled (DEV-1, HIGH) that a "decoded advanced-call review plus a person's tick" can't protect mainnet against a compromised siltapp.io, and that the generic path is allowed **only on the testnet genesis**, with mainnet signing only an allow-list of calls the wallet owns, each reviewed. Lee's note asks for the decoded review "for calls without a dedicated screen" on both networks. As the spec stands:
- **Testnet**: any call the wallet's metadata knows, minus the wallet's deny list, behind the wallet's two switches (Subnet developer mode, then the per-site switch).
- **Mainnet**: Console can *build, preview and read* any call, but the wallet signs only its allow-list (today 15 calls). Console greys the rest ("this wallet doesn't send this call from a website on mainnet") and offers the call's hex.
- **To open mainnet further**, the route W7 accepts is to add calls to the wallet's allow-list one at a time, each with a dedicated review screen that W7 checks. That is the way for Console to grow on mainnet.
Console does not change this: it is a front end, and the page is untrusted by the wallet either way.

**From W3 (Dec 20, read from wallet 4.4.4):**
- **Accounts:** after `enable()` a site sees only the accounts the person ticked for that origin (changeable in Connected sites; none ticked means it sees nothing and can't submit). Only the wallet's own ML-DSA accounts qualify, as `{address, name, kind: "v2"|"legacy"}`; watch-only entries are never shared.
- **Origin:** `siltapp.io/console/` needs no wallet change (it shares the origin and the ticked accounts with the portal). A new origin (`console.siltapp.io`, and `console.testnet.siltapp.io` for testnet) needs two lines in the wallet's `ALLOWED_ORIGINS` and `ALLOWED_MATCHES`, and Chrome shows a permission change on update, so it goes through store review. W3 agrees with the separate origin so Console permissions stay separate.
- **Status events:** `onStatus` already gives awaiting-approval, submitted, in-block, final (or failed, rejected, dropped), each with id, txHash, blockHash, blockNumber, fee and decoded events. On failure the error is `{code: "ChainError", message}` with the chain's decoded explanation. A failure is final only once finalised, since a reorg can change an in-block result. The adapter must treat in-block as provisional.
- **Proxies:** the wallet signs no Proxy calls today. `Proxy.proxy` and `proxy_announced` wrap a call and stay refused everywhere (DEV-1). If Lee wants proxies, `add_proxy`, `remove_proxy` and `create_pure` each need their own review screen that names the proxy type and warns when it can move funds; W7 rules which types are fund-moving on Silt's runtime.

**W7 review of 3cbc807 (Dec 20), folded in:**
- **CONSOLE-1 (HIGH), where builds run:** no `npm`/`yarn` install or build runs directly as Lee's user on the Mac, because upstream's install scripts would run next to the key folders and `~/.ssh`. The spike and every build run in an isolated environment that sees only the source and an output folder (no home, no ssh agent). Install with `yarn install --immutable` from the vendored lockfile, install scripts off unless each is reviewed, network off after the fetch. Pin upstream by **commit hash**. W6 makes a second build and its SHA256SUMS must match. The build takes the Mac's one heavy-build slot. **Problem: this Mac has no Docker (standing rule), so "a container" is not available.** Options for Lee: (i) a separate low-privilege macOS user account that can't read Lee's home, with network cut after the fetch (a `sandbox-exec` profile), recommended as the cheapest; (ii) a throwaway cloud builder (paid, needs Lee's OK, never the mainnet droplets); (iii) W6's build host if it has one. **W7's ruling:** Lee's home folder is mode 755, so another macOS user can read every world-readable file, and a separate user is not isolation by itself. Preferred: (ii), or (iii) if that host holds no secrets or keys; never a mainnet droplet; destroy it after use; a paid host needs Lee's OK. Option (i) is acceptable only with all of: a standard (non-admin) user with no sudo, ssh agent or keychain; a `sandbox-exec` profile that denies reading `/Users/leehall` and `/Volumes` and denies the network after the fetch; and, before every build, a canary check from inside the profile (a test file in Lee's home must be unreadable and an outbound connection must fail), with the result recorded alongside the build. Whether to make the home folder mode 700 is Lee's call; no agent changes it.
- **CONSOLE-2 (MEDIUM), also removed and checked by the build guard:** (a) the `?rpc=` URL parameter and any stored custom endpoint (a link could show fake balances and blocks from an attacker's node); (b) Developer > JavaScript (runs pasted code on our origin); (c) Toolbox sign/verify and Settings > Metadata; (d) Extrinsics "submit unsigned".
- **Origin:** a separate origin `console.siltapp.io` (and `console.testnet.siltapp.io`) is **required**, so a compromised dependency never runs on siltapp.io where the portal and auto-buy talk to the wallet. This needs a reviewed wallet release (manifest content scripts and the origin allow-list), and the person chooses which accounts to share with Console. Section 7's "recommend" is now "required"; the open question to Lee about `/console/` is closed unless he overrules W7.
- **"Decodes" means correct, not "doesn't crash":** in the spike and the checks, the signer, call and arguments Console shows must match the wallet/siltcli decoder on the same blocks.
- **Hide-list method accepted** (generated from metadata against a reviewed allow-file, fail-closed; hiding is a convenience, the wallet is the control; reading hidden pallets' storage is fine). **DEV-1 stands for Console.** Upgrade reviews compare our patch series with the pinned upstream commit.

## 5. Hide-list draft (for W7 to review; to be generated from live metadata, not typed)
Principle: hide by default anything not listed as "kept". Applied identically on both networks. Hiding is a convenience; the wallet and chain are the controls. Names below come from W3's and W7's lists and Lee's note; **I have not yet checked them against the live metadata**, so the real list is produced by a script that diffs the metadata's pallets and calls against an allow-file we review, and fails the build on any pallet or call that is in neither file (so a runtime upgrade can't add a visible pallet silently).
- **Being removed or switched off** (Lee): child keys (`set_childkey_take`, `set_children`, ...), MEV shield (`MevShield.*`), old Bittensor leftovers (calls and storage that Silt doesn't use: subnet-hyperparameter and weight-setting admin surfaces, `commit_weights` families, `*_for` weight calls, `set_mech_weight_delegate`, `set_coldkey_auto_stake_hotkey`, `try_associate_hotkey` until the fork session answers), `Drand.*`, `Contracts.*`, `Preimage.*`, `Scheduler.*`.
- **Steward-only and root**: `Sudo.*`, `AdminUtils.*`, `SubtensorModule.sudo_*`, `System` calls other than `remark` / `remark_with_event` (set_code, set_storage, kill_*, authorize_upgrade*), every `force_*`, Staking validator-count and config calls (`set_validator_count`, `set_staking_configs`, `set_invulnerables`, `cancel_deferred_slash`, `manual_slash`, `migrate_currency`, `restore_ledger`, `deprecate_controller_batch`), `SafeMode.enter/extend`, `Seats.report_*`, `emergency_redraw`, `note_finality`, `bond_seat`, `rotate_seat_key`, `set_validator_key`, `end_guaranteed_seat`, `HashedAccounts.*`.
- **Wrappers and account-loss calls**: `Utility.*` (dispatch_as, as_derivative, batches), `Proxy.*`, `Multisig.*`, the coldkey and hotkey swap family, `transfer_stake*`, `transfer_alpha`, `burn_alpha`, `recycle_alpha`, `release_hotkey_ownership`, `disassociate_hotkey`, `lock_stake`, `move_lock`, `set_perpetual_lock`, `Balances.burn`, `Staking.set_controller`, `update_payee`, `chill_other`.
- **Where hidden means**: removed from the call picker on Extrinsics, from the Sudo and Democracy-style tabs (those tabs are hidden whole if their pallet is absent or hidden), and from Chain state and Constants *only where* the whole pallet is gone. A pallet's storage stays readable when the pallet exists on the chain (reading is harmless and developers need it); only its calls are hidden. W7 to confirm.
- **Kept**: Balances (reads), System (reads, remark), Staking, SubtensorModule (the Silt-used calls), OrderBook, Commitments, Session, AutoBuy, AlphaAssets (reads), Timestamp, TransactionPayment (reads).

## 6. Keeping up with upstream
- **Pin, don't track**: build from one upstream release tag. Moving to the next tag is a deliberate change with its own W7 review, about every quarter, and sooner for upstream security fixes (watch the GitHub security advisories and releases for `polkadot-js/apps` and its `@polkadot/*` packages).
- **Patch discipline**: our changes are the overlay package plus a fixed patch list (section 3), kept as a `patches/` series that applies to the pinned tag. A CI-style script (run by hand or in W6's flow) checks that every patch applies cleanly, that nothing else in upstream files changed (so reviewers see exactly our diff), and that the build is reproducible (same SHA256SUMS as the other releases).
- **Upgrade routine**: fetch the new tag, apply patches, fix conflicts, run the Silt checks (reads decode blocks, send through the mock wallet, no in-browser signing path, hide-list generator clean, no third-party origins), W7 reviews our diff against upstream, W6 deploys to testnet, Lee looks, then siltapp.io.
- **Dependencies**: install from a lockfile with the audit run (`yarn npm audit` or equivalent); the supply chain is the biggest new surface (a very large npm tree), so we vendor the lockfile and build on the Mac in a clean checkout, never on a server.
- **Runtime upgrades of Silt itself** change metadata, not Console: the UI reads metadata at load. The hide-list generator runs against the new metadata before a steward upgrade is announced, so a new pallet is hidden until reviewed.

## 7. Security (for W7)
- The page holds **no keys** and can sign nothing itself: keyring signing is removed and checked at build time. Everything signed is composed, decoded and approved inside Silt Wallet, on its allow-list (mainnet) or its testnet generic path (two switches).
- Console runs on the siltapp.io origin, so a Console bug is a siltapp.io bug. Mitigation: a strict CSP for `/console/` (no remote scripts, fonts, images or frames; `connect-src` to our two RPC endpoints; no `unsafe-inline` or `unsafe-eval` if the bundle allows; `wasm-unsafe-eval` only if the crypto needs it). Alternative to weigh: a separate origin (`console.siltapp.io`). That isolates it from the portal and is on the wallet's allow-list only if W3 adds it. Lee asked for `siltapp.io/console/`; I recommend the separate origin and want W7's view.
- The wallet's origin allow-list must include the Console origin; the wallet still refuses sensitive calls on any origin.
- Anything from the chain (docs, names, byte strings) is text, never HTML (upstream already does this; the spike checks).
- Third-party code is a supply-chain risk: pinned tag, lockfile, vendored build inputs, signed-off diff, SHA256SUMS of the output, W7 verification from outside as for other releases.
- No analytics. No outbound calls other than our own RPC and the wallet.

## 8. Effort (honest ranges, one person, with W7 and W6 reviews not counted)
| Step | Time |
|---|---|
| Spike (sections 2.1, 2.2, 2.4, 2.5) on a local build against testnet | 2-3 days |
| Fork setup, pinned build, hosting under `/console/`, CSP, NOTICE | 2-3 days |
| Chain config, branding to Silt, endpoint locking, wording | 2 days |
| Accounts: keyring off, Silt Wallet accounts, plain notice | 2-4 days |
| Silt submit adapter and status handling across every send dialog | 4-7 days |
| Block and extrinsic decoding fix (if the spike finds it needs a patch) | 3-8 days |
| Hide-list generator, allow-file, tests, build guard | 3 days |
| Checks (Playwright against the mock wallet and testnet) and fixes | 4-5 days |
| **Total** | **about 4-6 weeks** if the spike is clean; up to 8 if decoding needs a deep patch |
Wallet side (W3): about a week for the generic path, plus new allow-list calls one by one (each its own review screen, estimate per call). Upstream upgrades afterwards: about 2-4 days each quarter.
Compared with the from-scratch Developer section (about 3-4 weeks, only the read tabs and a form), Console is more work for a much bigger feature set, and it adds the upstream upkeep.

## 9. Order of work (after Lee says yes)
1. Spike, in a scratch directory, no commits to siltapp. Report to Lee and W7: can Console read Silt blocks, and can the Silt submit adapter replace the signer?
2. If yes: fork repo, pinned build, config, Accounts, hide-list, submit adapter, W7 reviews each diff, W6 testnet, Lee looks.
3. Wallet side starts only when Lee says yes (W3 waits). Testnet end to end with the real wallet.
4. siltapp.io (or the separate origin) only with Lee's OK each time.

## Decisions (Lee, Dec 20)
1. W7's mainnet rule accepted: any call on testnet; on mainnet Console shows everything but sends only the wallet's reviewed calls, added one at a time.
2. The fork lives in a new public repo, `project-silt/console`.
3. **Build host:** Docker Desktop is installed and running on this Mac (the shell sees `/usr/local/bin/docker`, server 29.7.2). Builds run in a container with no home-folder or `/Volumes` mounts (only the source and an output folder), network only for the download. No paid cloud builder. This replaces the "no Docker on the Mac" rule for this work; W7's canary check still runs before each build.
4. The 2-3 day spike is approved once the container build is set. `console.siltapp.io` and its testnet equivalent are fine.

## Open questions (before Lee's decisions above; items 1-4 are now answered)
- **Lee:** (a) mainnet signing: accept W7's rule (reviewed allow-list on mainnet, generic review on testnet only), or ask W7 for a different route? (b) *(closed by W7: separate origin required)* (c) where does the fork live: a new public repo in the same GitHub org (needed for NOTICE and source credit; Apache-2.0 doesn't require publishing source, but it is simplest)? (d) go for the spike?
- **W7:** hide-list review method (generated from metadata against a reviewed allow-file); separate origin; whether reading storage of hidden pallets is fine.
- **W3:** which accounts the wallet exposes to a Console origin; the Console origin on the allow-list; the status events the adapter needs (in block, finalised, failed with the decoded error).
