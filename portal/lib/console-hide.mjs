// Silt Console's hide-list: which calls the Extrinsics call picker offers. Hiding is a convenience; Silt Wallet and the chain are the controls.
// The file (portal-next/src/console/hide-list.json) is reviewed by hand and checked against the live metadata, fail-closed:
//   { "pallets": { "Staking": { "keep": ["bond", ...], "hide": ["force_*" ...] }, "Sudo": { "hide": "*" } } }
// A pallet that is not in the file, or a call of a listed pallet that is in neither "keep" nor "hide" (when the pallet has a "keep" list),
// fails the build, so a new pallet or call stays unseen until someone has looked at it. At run time a call is shown only if it is in "keep".
// "hide": "*" next to a "keep" list means "everything that is not kept"; a hide list with names or prefixes hides exactly those.
const hidden = (p, method) => p.hide === "*" ? !matches(p.keep, method) : matches(p.hide, method);
const matches = (list, method) => list === "*" || (Array.isArray(list) && list.some(p => p.endsWith("*") ? method.startsWith(p.slice(0, -1)) : p === method));

/** True if Console's call picker may offer pallet.method. Anything not clearly kept is hidden. */
export function isShown(file, pallet, method) {
  const p = file?.pallets?.[pallet];
  return !!p && Array.isArray(p.keep) ? matches(p.keep, method) && !hidden(p, method) : false;
}

/** Check a hide-list against a registry's calls. Returns {unclassified, overlaps, stale, shown, total}; `ok` only if nothing is unclassified or overlapping. */
export function classify(file, calls) {
  const unclassified = [], overlaps = [], stale = [], pallets = file?.pallets ?? {};
  const byPallet = new Map();
  for (const c of calls) { if (!byPallet.has(c.pallet)) byPallet.set(c.pallet, []); byPallet.get(c.pallet).push(c.method); }
  for (const [pallet, methods] of byPallet) {
    const p = pallets[pallet];
    if (!p) { unclassified.push(`${pallet} (the whole pallet is not in the file)`); continue; }
    if (!Array.isArray(p.keep)) { if (p.hide !== "*") unclassified.push(`${pallet} (needs "hide": "*" or a "keep" list)`); continue; }
    for (const m of methods) {
      const k = matches(p.keep, m), h = hidden(p, m);
      if (k && h) overlaps.push(`${pallet}.${m}`);
      if (!k && !h) unclassified.push(`${pallet}.${m}`);
    }
  }
  for (const [pallet, p] of Object.entries(pallets)) {
    const methods = byPallet.get(pallet);
    if (!methods) { stale.push(`${pallet} (not in this runtime)`); continue; }
    for (const m of [...(Array.isArray(p.keep) ? p.keep : []), ...(Array.isArray(p.hide) ? p.hide : [])]) if (!m.endsWith("*") && !methods.includes(m)) stale.push(`${pallet}.${m}`);
  }
  const shown = calls.filter(c => isShown(file, c.pallet, c.method)).length;
  return {ok: !unclassified.length && !overlaps.length, unclassified, overlaps, stale, shown, total: calls.length};
}
