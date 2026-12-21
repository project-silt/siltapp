import test from "node:test";
import assert from "node:assert/strict";
import {sniff, isPublicIp, checkUrl, fetchLogo, createLogoCache, MAX_BYTES} from "./logo.mjs";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test("the file type comes from the first bytes, never from what the server says; SVG and HTML are refused", () => {
  assert.equal(sniff(PNG), "image/png");
  assert.equal(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(sniff(Buffer.from("GIF89a")), "image/gif");
  assert.equal(sniff(Buffer.from("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(sniff(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), null);
  assert.equal(sniff(Buffer.from("<html><script>alert(1)</script>")), null);
});

test("addresses inside a network are not public", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "224.0.0.1"]) assert.equal(isPublicIp(ip), false, ip);
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPublicIp(ip), true, ip);
});

test("only https://name/… with no credentials and port 443 is accepted", () => {
  assert.ok(checkUrl("https://example.com/logo.png"));
  for (const bad of ["http://example.com/a.png", "https://127.0.0.1/a.png", "https://[::1]/a.png", "https://user:pw@example.com/a.png", "https://example.com:8443/a.png", "https://localhost/a.png", "data:image/png;base64,AAAA", "javascript:alert(1)", "ftp://example.com/a.png", "not a url"]) assert.equal(checkUrl(bad), null, bad);
});

test("fetching: a good image is returned; a redirect to an unsafe address, a wrong type, too large, a failure and too many redirects are not", async () => {
  const ok = async () => ({status: 200, headers: {}, body: PNG});
  assert.deepEqual(await fetchLogo("https://example.com/a.png", {get: ok}), {type: "image/png", bytes: PNG});
  const toPrivate = async () => ({status: 302, headers: {location: "https://127.0.0.1/a.png"}, body: null});
  assert.equal(await fetchLogo("https://example.com/a.png", {get: toPrivate}), null);
  const toHttp = async () => ({status: 301, headers: {location: "http://example.com/a.png"}, body: null});
  assert.equal(await fetchLogo("https://example.com/a.png", {get: toHttp}), null);
  assert.equal(await fetchLogo("https://example.com/a.png", {get: async () => ({status: 200, headers: {}, body: Buffer.from("<svg/>")})}), null);
  assert.equal(await fetchLogo("https://example.com/a.png", {get: async () => ({status: 200, headers: {}, body: Buffer.concat([PNG, Buffer.alloc(MAX_BYTES)])})}), null);
  assert.equal(await fetchLogo("https://example.com/a.png", {get: async () => { throw new Error("boom"); }}), null);
  assert.equal(await fetchLogo("https://example.com/a.png", {get: async () => ({status: 302, headers: {location: "https://example.com/b.png"}, body: null})}), null); // loops past 3 hops
  let hops = 0;
  const twice = async () => (hops++ < 2 ? {status: 302, headers: {location: "/next.png"}, body: null} : {status: 200, headers: {}, body: PNG});
  assert.equal((await fetchLogo("https://example.com/a.png", {get: twice}))?.type, "image/png");
});

test("the cache asks the chain for the logo address, fetches once, and remembers a miss for a while", async () => {
  let reads = 0, fetched = 0, t = 0;
  // SubnetIdentitiesV3: 6 text fields (all empty but the description), then the logo address, then additional.
  const text = s => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([b.length << 2]), b]); };
  const wire = "0x" + Buffer.concat([text("n"), text(""), text(""), text(""), text(""), text("d"), text("https://example.com/a.png"), text("")]).toString("hex");
  const rpc = async () => { reads++; return wire; };
  const logo = createLogoCache({rpc, now: () => t, fetchImpl: async url => { fetched++; assert.equal(url, "https://example.com/a.png"); return {type: "image/png", bytes: PNG}; }});
  assert.equal((await logo(7)).type, "image/png");
  assert.equal((await logo(7)).type, "image/png");
  assert.equal(fetched, 1);
  const none = createLogoCache({rpc: async () => null, now: () => t});
  assert.equal(await none(7), null);
  assert.equal(await none(7), null);
  const failing = createLogoCache({rpc, now: () => t, fetchImpl: async () => { fetched++; return null; }});
  const before = fetched;
  await failing(7); await failing(7);
  assert.equal(fetched, before + 1);
  t += 11 * 60_000;
  await failing(7);
  assert.equal(fetched, before + 2);
});
