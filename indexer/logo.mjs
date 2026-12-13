// Subnet logos for the portal. A subnet's owner sets a logo address on the chain; the portal's strict content
// policy does not allow loading arbitrary sites, and a page must not hand every visitor's address to the owner's
// server. So the indexer fetches it once, checks it, keeps it, and serves the checked copy from our own address.
//
// What is checked: https only (port 443), no address that points inside a network (looked up and checked at the
// moment of connecting, so a name that later points inward is refused too), at most 3 redirects (each checked the
// same way), 5 seconds, at most 256 KB, and the file must be a PNG, JPEG, WebP or GIF by its first bytes (never SVG).
// Nothing is run or rendered here; the bytes are served back with a fixed type, `nosniff` and a no-content policy.
import {request} from "node:https";
import {lookup} from "node:dns";
import {isIP} from "node:net";
import {Scale, storageKey, enc, blake2_128Concat} from "../portal/lib/scale.mjs";

export const MAX_BYTES = 256 * 1024;
const SIGNATURES = [
  ["image/png", b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["image/jpeg", b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/webp", b => b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP"],
  ["image/gif", b => b.toString("latin1", 0, 3) === "GIF"],
];
export const sniff = bytes => SIGNATURES.find(([, ok]) => ok(bytes))?.[0] ?? null;

// True for an address that is on the public internet (not loopback, private, link-local, shared, multicast, reserved).
export function isPublicIp(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0));
  }
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    return !(x === "::" || x === "::1" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith("ff") || x.startsWith("2001:db8") || x.startsWith("64:ff9b"));
  }
  return false;
}

// The address must be https://name/..., a name rather than an address literal, no credentials, port 443 only.
export function checkUrl(text) {
  let u;
  try { u = new URL(text); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443") || isIP(u.hostname.replace(/^\[|\]$/g, "")) || !u.hostname.includes(".")) return null;
  return u;
}

const safeLookup = (host, opts, cb) => lookup(host, {...opts, all: true}, (err, addrs) => {
  if (err) return cb(err);
  const ok = addrs.filter(a => isPublicIp(a.address));
  if (!ok.length || ok.length !== addrs.length) return cb(new Error("address is not public"));
  return opts.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
});

// One GET with the limits above; resolves {status, headers, body} or rejects. Never follows a redirect itself.
function getOnce(u, {timeoutMs, lookupImpl = safeLookup}) {
  return new Promise((resolve, reject) => {
    const req = request({protocol: "https:", hostname: u.hostname, port: 443, path: u.pathname + u.search, method: "GET", lookup: lookupImpl, timeout: timeoutMs,
      headers: {accept: "image/png,image/jpeg,image/webp,image/gif", "user-agent": "siltapp-logo-cache", "accept-encoding": "identity"}}, res => {
      if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) { res.resume(); return resolve({status: res.statusCode, headers: res.headers, body: null}); }
      if (Number(res.headers["content-length"] ?? 0) > MAX_BYTES) { req.destroy(); return reject(new Error("too large")); }
      const chunks = []; let n = 0;
      res.on("data", c => { n += c.length; if (n > MAX_BYTES) { req.destroy(); reject(new Error("too large")); } else chunks.push(c); });
      res.on("end", () => resolve({status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}));
      res.on("error", reject);
    });
    req.on("timeout", () => { req.destroy(); reject(new Error("timed out")); });
    req.on("error", reject);
    req.setTimeout(timeoutMs);
    req.end();
  });
}

/** Fetch a logo address safely: {type, bytes} or null. `get` is replaceable for tests. */
export async function fetchLogo(text, {get = getOnce, timeoutMs = 5000} = {}) {
  let u = checkUrl(text);
  for (let hop = 0; u && hop <= 3; hop++) {
    let r;
    try { r = await get(u, {timeoutMs}); } catch { return null; }
    if (r.status >= 300 && r.status < 400) { u = r.headers.location ? checkUrl(new URL(r.headers.location, u).href) : null; continue; }
    if (r.status !== 200 || !r.body?.length || r.body.length > MAX_BYTES) return null;
    const type = sniff(r.body);
    return type ? {type, bytes: r.body} : null;
  }
  return null;
}

// The logo address the owner set (SubnetIdentitiesV3, 7th field), or "" when none.
export async function logoAddressOf(rpc, netuid) {
  const wire = await rpc("state_getStorage", [storageKey("SubtensorModule", "SubnetIdentitiesV3", [blake2_128Concat, enc.u16(netuid)])]);
  if (!wire) return "";
  try { const s = new Scale(wire); for (let i = 0; i < 6; i++) s.text(); return s.text().trim(); } catch { return ""; }
}

/** A small cache in front of the above: a found logo is kept for an hour, a missing or failed one for ten minutes (so a broken site isn't asked again at once). */
export function createLogoCache({rpc, fetchImpl = fetchLogo, now = () => Date.now(), okMs = 3_600_000, missMs = 600_000, max = 300}) {
  const kept = new Map(); // netuid → {at, ttl, address, value}
  const pending = new Map();
  return async function logo(netuid) {
    const hit = kept.get(netuid);
    if (hit && now() - hit.at < hit.ttl) return hit.value;
    if (pending.has(netuid)) return pending.get(netuid);
    const p = (async () => {
      let address = "", value = null;
      try {
        address = await logoAddressOf(rpc, netuid);
        value = address ? await fetchImpl(address) : null;
      } catch { /* a failed read counts as no logo for a while */ }
      kept.set(netuid, {at: now(), ttl: value ? okMs : missMs, address, value});
      if (kept.size > max) kept.delete(kept.keys().next().value);
      return value;
    })().finally(() => pending.delete(netuid));
    pending.set(netuid, p);
    return p;
  };
}
