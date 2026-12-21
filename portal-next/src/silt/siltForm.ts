// Addresses are shown as 5… everywhere (ADDRESS-RULE-DEC17.md): shortened in lists, the full value on hover, with copy.
// silt_… strings are only ever read when pasted (see AddressField); they are never shown.

/** 5EPaW…kA3Yo */
export const shortAddr = (a: string | null | undefined) => (!a ? "" : a.length > 14 ? a.slice(0, 5) + "…" + a.slice(-5) : a)
