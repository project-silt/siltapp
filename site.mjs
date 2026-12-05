// The origin selects the environment. Hashes can select a page, never a data source.
export function resolveSite(url, preview = {}) {
  const local = url.protocol === "file:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const legacy = ["project-silt.github.io", "siltnetwork.org"].includes(url.hostname);
  const localnet = url.hostname === "localnet.siltapp.io" || (local && preview.previewSite !== "mainnet");

  function entry(filename, canonical) {
    if (local && typeof filename === "string" && /^[\w-]+\.html$/.test(filename)) {
      return new URL(filename, url).href;
    }
    return canonical;
  }

  const mainnetUrl = entry(preview.previewMainnet, "https://siltapp.io/");
  const localnetUrl = entry(preview.previewLocalnet, "https://localnet.siltapp.io/");
  function redirect(hash) {
    // Both legacy hosts previously served the recorded books.
    if (legacy) return localnetUrl + hash;
    if (!localnet && /^#subnets\/recorded(?:\/|$)/.test(hash)) return localnetUrl + hash;
    if (!localnet && /^#localnet(?:\/|$)/.test(hash)) return localnetUrl;
    return null;
  }

  return {localnet, mainnetUrl, localnetUrl, redirect};
}
