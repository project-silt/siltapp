import assert from "node:assert/strict";
import test from "node:test";
import {resolveSite} from "./site.mjs";

test("hosted sites preserve their environment and route only explicit demo bookmarks", () => {
  const demo = "https://localnet.siltapp.io/";
  const fakePreview = {previewSite: "mainnet", previewLocalnet: "Fake.html"};
  const localnet = resolveSite(new URL(demo), fakePreview);
  assert.equal(localnet.localnet, true);
  assert.equal(localnet.redirect("#subnets/recorded/SN1"), null);
  const mainnet = resolveSite(new URL("https://siltapp.io/?source=demo"), {previewSite: "localnet"});
  assert.equal(mainnet.localnet, false);
  for (const hash of ["#localnet", "#localnet/"]) assert.equal(mainnet.redirect(hash), demo);
  assert.equal(mainnet.redirect("#subnets/recorded/SN2"), demo + "#subnets/recorded/SN2");
  for (const hash of ["#trade/SCI", "#trade/VEC/terminal", "#subnets/SN1", "#subnets/recordedly"]) {
    assert.equal(mainnet.redirect(hash), null);
  }
  assert.equal(resolveSite(new URL("https://project-silt.github.io/siltapp/")).redirect("#trade/VEC"), demo + "#trade/VEC");
});

test("portable previews can link between sibling files and never override a hosted site", () => {
  const options = {previewSite:"mainnet", previewLocalnet:"Localnet.html", previewMainnet:"Mainnet.html"};
  for (const base of ["http://127.0.0.1:8797/", "file:///tmp/review/"]) {
    const url = new URL("Mainnet.html", base);
    const site = resolveSite(url, options);
    assert.equal(site.localnet, false);
    assert.equal(site.redirect("#subnets/recorded/SN1"), base + "Localnet.html#subnets/recorded/SN1");
    assert.equal(resolveSite(url).localnet, true);
  }
  assert.equal(resolveSite(new URL("https://siltapp.io/"), options).localnetUrl, "https://localnet.siltapp.io/");
});
