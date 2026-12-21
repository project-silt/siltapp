// siltapp v2 portal: shell, router and shared context. Pages live in ./pages and load on first use.
import {pickNetwork, mockWalletAllowed, WALLET_INSTALL_URL, V1_EXPLORER_URL} from "./config.mjs";
import {createWallet, explain, findWallet} from "./wallet.mjs";
import {installTooltips} from "./tooltip.mjs";
import {h, clear, toastHost, short, amount, setAddressSource} from "./ui.mjs";

const ROUTES = {markets: "markets", trade: "trade", stake: "stake", subnets: "subnets", portfolio: "portfolio", activity: "activity",
  validators: "validators", validator: "validator", subnet: "subnets",
  explorer: "explorer", network: "network", blocks: "explorer", block: "block", tx: "tx", account: "portfolio", accounts: "portfolio"};
// Pages a nav link highlights for (an account page belongs to Explorer).
const NAV_OF = {validator: "validators", block: "explorer", tx: "explorer", account: "explorer", accounts: "explorer", blocks: "explorer", network: "explorer"};
const LOW_FEE = 50_000_000n; // 0.05 SILT

const $ = id => document.getElementById(id);
const pick = pickNetwork(location);

async function openSource() {
  if (pick.mode === "mock") {
    const {createMock} = await import("./data/mock.mjs");
    const source = createMock();
    if (mockWalletAllowed(pick)) {
      const {installMockWallet} = await import("./data/mock-wallet.mjs");
      if (!window.injectedWeb3?.["silt-wallet"]) installMockWallet(window, source);
    }
    return source;
  }
  if (pick.mode === "v2") {
    const {createV2} = await import("./data/v2.mjs");
    return createV2(pick.network);
  }
  return null;
}

const ctx = {
  pick, source: null, wallet: null, markets: [], pending: [],
  faucet: pick.mode === "v2" && pick.network.faucet ? {...pick.network.faucet} : null, // a copy: the amount is read from the faucet itself
  marketOf: netuid => ctx.markets.find(m => m.netuid === netuid) ?? null,
  go: hash => { location.hash = hash; },
  /** Transactions sent from this page, shown in Activity until the indexer has them. */
  recordPending({what}) {
    const row = {what, status: "awaiting-approval", at: Date.now(), txHash: null, block: null, fee: null, error: null};
    ctx.pending.unshift(row); ctx.pending.length = Math.min(ctx.pending.length, 50);
    return {update: s => { Object.assign(row, {status: s.status, txHash: s.txHash ?? row.txHash, block: s.blockNumber ?? row.block, fee: s.fee !== undefined ? BigInt(s.fee) : row.fee, error: s.error ?? null}); window.dispatchEvent(new Event("portal:pending")); }};
  },
};

// ---- Header -------------------------------------------------------------------------------------
function magnifier() {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 20 20"); svg.setAttribute("width", "18"); svg.setAttribute("height", "18"); svg.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "8.5"); c.setAttribute("cy", "8.5"); c.setAttribute("r", "5.5");
  const l = document.createElementNS(NS, "path"); l.setAttribute("d", "M13 13l4.5 4.5");
  for (const e of [c, l]) { e.setAttribute("fill", "none"); e.setAttribute("stroke", "currentColor"); e.setAttribute("stroke-width", "2"); e.setAttribute("stroke-linecap", "round"); svg.append(e); }
  return svg;
}
// Phones: the bottom bar holds five pages and "More" for the rest.
function setMore(open) { $("moresheet").hidden = !open; $("more").setAttribute("aria-expanded", String(open)); }
$("more").addEventListener("click", e => { e.stopPropagation(); setMore($("moresheet").hidden); });
document.addEventListener("click", e => { if (!$("moresheet").hidden && !e.target.closest("#moresheet")) setMore(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape") setMore(false); });
let lastBest = 0, lastBlockAt = 0;
function renderNetwork(head) {
  const el = $("network");
  el.title = (ctx.source?.label ?? "Silt") + (head?.best ? ` · latest block #${head.best.toLocaleString("en-US")}` : "") + (head?.finalized ? ` · confirmed #${head.finalized.toLocaleString("en-US")}` : "") + (lastBlockAt ? ` · ${Math.round((Date.now() - lastBlockAt) / 1000)} s ago` : "");
  if (head?.best && head.best !== lastBest) { lastBest = head.best; lastBlockAt = Date.now(); }
  const badge = ctx.source?.kind === "mock" ? h("span.chip.warn", {title: "Made-up markets for trying the portal. Nothing here is on chain."}, "Demo data")
    : pick.network?.badge ? h("span.chip.netbadge", {title: "Test network: test SILT has no value."}, pick.network.badge) : null;
  clear(el, badge, h("span.dot", {class: head?.best ? "live" : ""}),
    h("span.net-text", (badge ? "" : (ctx.source?.label ?? "Silt") + " · ") + (head?.best ? "#" + head.best.toLocaleString("en-US") : "connecting…")));
}

let account = null, menuOpen = false;
function renderWallet() {
  const w = ctx.wallet.state, el = $("wallet");
  $("get-wallet").hidden = w.status === "connected"; // a small header link until a wallet is connected
  $("get-wallet").href = WALLET_INSTALL_URL;
  if (w.status === "connected") {
    const a = w.accounts.find(x => x.address === w.address);
    clear(el, h("button.account", {type: "button", "aria-haspopup": "true", "aria-expanded": String(menuOpen), on: {click: () => { menuOpen = !menuOpen; renderWallet(); }}},
      h("span.dot.live"), h("span.mono", short(w.address)), account ? h("span.small.sub", amount(account.free, {dp: 2}) + " SILT") : null),
      menuOpen ? h("div.menu", {role: "menu"},
        w.accounts.map(x => h("button", {type: "button", role: "menuitemradio", "aria-checked": String(x.address === w.address), on: {click: () => { ctx.wallet.select(x.address); menuOpen = false; }}},
          h("b", x.name || "Account"), " ", h("div.mono.small.sub", short(x.address)))),
        h("hr"),
        h("a", {href: "#portfolio", role: "menuitem", on: {click: () => { menuOpen = false; renderWallet(); }}}, "Portfolio"),
        h("a", {href: "#activity", role: "menuitem", on: {click: () => { menuOpen = false; renderWallet(); }}}, "Activity"),
        h("hr"),
        h("button", {type: "button", on: {click: () => { navigator.clipboard?.writeText(w.address); menuOpen = false; renderWallet(); }}}, "Copy address"),
        h("a", {href: "#account/" + w.address, role: "menuitem"}, "View in Explorer"),
        ctx.faucet ? h("button", {type: "button", on: {click: () => { menuOpen = false; renderWallet(); claimTestSilt(); }}}, "Get test SILT") : null,
        h("button", {type: "button", on: {click: () => { ctx.wallet.disconnect(); menuOpen = false; }}}, "Disconnect")) : null);
  } else {
    clear(el, h("button.connect", {type: "button", disabled: w.status === "connecting" || !ctx.source, on: {click: openConnect}}, w.status === "connecting" ? "Connecting…" : [h("span.long", "Connect Silt Wallet"), h("span.short", "Connect")]));
  }
  renderBanners();
}

function renderBanners() {
  const w = ctx.wallet?.state, el = $("banners");
  const items = [];
  if (w?.status === "connected" && !ctx.wallet.networkMatches()) items.push(h("p.banner.warn", `Silt Wallet is on ${w.network?.name ?? "another network"}. Switch it to ${ctx.source?.label ?? "Silt"} in the wallet’s Network settings; nothing can be signed until they match.`));
  if (w?.status === "connected" && ctx.faucet && (faucetState || (account && account.free < 1_000_000_000n))) {
    // Testnet: a new account has nothing; offer test SILT right here.
    if (faucetState?.done && account && account.free >= 1_000_000_000n) {
      items.push(h("p.banner", `Arrived: this account has ${amount(account.free, {dp: 2})} test SILT. Next: `,
        h("a.inline", {href: "#stake"}, "stake it"), ", ", h("a.inline", {href: "#trade"}, "swap for a subnet’s subnet token"), " or ", h("a.inline", {href: "#trade/" + (ctx.markets[0]?.netuid ?? 1) + "/advanced"}, "place an order"), "."));
    } else items.push(h("p.banner", faucetState?.text ?? `This testnet account has ${amount(account.free, {dp: 2})} SILT. Test SILT is free and has no value.`, " ",
      faucetState?.busy ? null : faucetState?.done ? null
        : h("button.primary.small", {type: "button", on: {click: claimTestSilt}}, `Get ${ctx.faucet.amount} test SILT`),
      faucetState?.link ? [" ", h("a.inline", {href: ctx.faucet.page, rel: "noopener", target: "_blank"}, "Open the faucet ↗")] : null));
  } else if (w?.status === "connected" && account && account.free < LOW_FEE) items.push(h("p.banner.warn", "Keep a little SILT for fees: fees are paid in SILT only, and this account has less than 0.05 SILT free."));
  clear(el, items);
}

// Testnet faucet: claim for the connected account. If the page can't reach the claim URL, link to
// the faucet's own page with the address copied.
let faucetState = null;
// The faucet's own status says how much one claim pays (it changes), so the buttons and messages follow it.
if (ctx.faucet) fetch(ctx.faucet.claim.replace(/\/claim$/, "/status"), {signal: AbortSignal.timeout(8000)}).then(r => r.ok ? r.json() : null)
  .then(b => { if (b && Number(b.amount) > 0) { ctx.faucet.amount = Number(b.amount); renderBanners(); } }).catch(() => {});
async function claimTestSilt() {
  const address = ctx.wallet.state.address;
  if (!address || !ctx.faucet) return;
  faucetState = {busy: true, text: "Asking the faucet…"}; renderBanners();
  try {
    const r = await fetch(ctx.faucet.claim, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({address}), signal: AbortSignal.timeout(20_000)});
    const body = await r.json().catch(() => ({}));
    if (r.ok) faucetState = {done: true, text: `On its way: ${ctx.faucet.amount} test SILT should arrive in a block or two.`};
    else if (r.status === 429 || r.status === 400) faucetState = {text: "The faucet said: " + (body.error ?? "try again later") + ".", link: true};
    else throw new Error(String(r.status));
  } catch {
    navigator.clipboard?.writeText(address).catch(() => {});
    faucetState = {text: "Couldn’t reach the faucet from this page. Your address is copied: paste it on the faucet’s page.", link: true};
  }
  renderBanners();
  if (faucetState.done) setTimeout(() => { faucetState = null; renderBanners(); }, 60_000);
}

async function openConnect() {
  const dlg = $("connect");
  // Say "install" straight away when there's no wallet, rather than after a failed attempt.
  if (ctx.wallet.state.status !== "connected" && !(await findWallet(window, 300))) ctx.wallet.markMissing?.();
  const w = ctx.wallet.state;
  const store = /chromewebstore|chrome\.google\.com/.test(WALLET_INSTALL_URL);
  clear(dlg.querySelector(".dialog-body"),
    h("h2", w.status === "missing" ? "Install Silt Wallet" : "Connect Silt Wallet"),
    w.status === "missing"
      ? [h("p", "Silt Wallet is a browser extension for Chrome, Brave and Edge. It keeps your keys on your computer and signs every Silt transaction; Siltapp never sees them."),
         h("ol.steps",
           h("li", h("a.inline", {href: WALLET_INSTALL_URL, rel: "noopener", target: "_blank"}, store ? "Add Silt Wallet from the Chrome Web Store ↗" : "Download the signed Silt Wallet release ↗"), store ? null : " and load it in your browser (the release page shows how)."),
           h("li", "Create an account in the wallet and write down its recovery words."),
           h("li", "Come back here and press ", h("b", "Try again"), "."),
           ctx.faucet ? h("li", "On the testnet, get free test SILT from the button that appears once you’re connected.") : null),
         h("p.small.sub", "Just looking? Every page works without a wallet, and Portfolio can show any address read-only.")]
      : [h("p", "Silt Wallet will ask which accounts to share with this site. Siltapp only sees addresses."),
         ctx.source?.kind === "mock" ? h("p.small.sub", "On this local demo a mock wallet answers instead of the real extension.") : null],
    h("p.notice", "Siltapp is an interface to the on-chain order book; your wallet signs every order. Siltapp never holds keys or funds."),
    w.error && w.status !== "missing" ? h("p.error", explain(w.error)) : null,
    h("div.row",
      h("button", {type: "button", on: {click: () => dlg.close()}}, "Close"),
      w.status === "missing" ? h("button.primary", {type: "button", on: {click: async () => { await ctx.wallet.connect(); if (ctx.wallet.state.status === "connected") dlg.close(); else openConnect(); }}}, "Try again")
        : h("button.primary", {type: "button", on: {click: async () => { await ctx.wallet.connect(); if (ctx.wallet.state.status === "connected") dlg.close(); else openConnect(); }}}, "Open Silt Wallet")));
  if (!dlg.open) dlg.showModal();
}
ctx.openConnect = openConnect;

// ---- Router -------------------------------------------------------------------------------------
let cleanup = null, routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  const [name = "markets", ...params] = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
  const page = ROUTES[name] ?? "markets";
  const navPage = NAV_OF[name] ?? page;
  for (const a of document.querySelectorAll("nav.main a, #moresheet a")) a.toggleAttribute("aria-current", a.dataset.page === navPage);
  $("more").toggleAttribute("aria-current", ["validators", "activity", "explorer"].includes(navPage));
  $("wallet").querySelector("button.account")?.toggleAttribute("aria-current", ["portfolio", "activity"].includes(navPage));
  setMore(false);
  cleanup?.(); cleanup = null; document.body.classList.remove("full");
  const view = $("view");
  if (!ctx.source) return;
  try {
    const mod = await import(`./pages/${page}.mjs`);
    if (seq !== routeSeq) return;
    clear(view);
    view.dataset.page = page;
    cleanup = await mod.render(ctx, view, params.map(decodeURIComponent));
    document.title = (mod.title?.(params) ?? page[0].toUpperCase() + page.slice(1)) + " · Siltapp";
  } catch (e) {
    console.error(e);
    clear(view, h("div.panel.error", "This page couldn’t load: " + (e.message ?? e)));
  }
  view.focus({preventScroll: true});
}

// No first block after 8 s, or none for 30 s: say so, with a way to retry (the page keeps trying on its own).
function watchConnection() {
  const bar = h("div.panel.error.offline", {role: "alert", hidden: true});
  $("view").before(bar);
  let last = 0, seen = Date.now();
  let bound = false;
  setInterval(() => {
    if (!bound && ctx.source) { bound = true; ctx.source.onHead(hd => { if (hd?.best) { last = hd.best; seen = Date.now(); } }); }
    const late = Date.now() - seen > (last ? 30_000 : 8_000);
    if (late && bar.hidden) {
      const name = /test/i.test(pick.network?.label ?? "") ? "the Silt testnet" : "the Silt network";
      clear(bar, h("span", last ? "No new block for a while: the connection to " + name + " may have dropped. Retrying." : "Can’t reach " + name + ". Retrying."), " ",
        h("button.small", {type: "button", on: {click: () => location.reload()}}, "Try again"));
      bar.hidden = false;
    } else if (!late && !bar.hidden) bar.hidden = true;
  }, 2000);
}

// ---- Start --------------------------------------------------------------------------------------
async function main() {
  toastHost($("toasts")); installTooltips();
  renderNetwork(null);
  if (pick.mode === "not-live") {
    clear($("view"), h("section.panel.not-live", h("h1", "The portal opens with Silt"),
      h("p", "Trading, staking and subnets move here at block 400,001, when Silt moves to its new chain. Until then, follow the countdown in the Explorer."),
      h("p", h("a.button.primary", {href: V1_EXPLORER_URL}, "Open the Explorer"))));
    $("wallet").hidden = true;
    return;
  }
  watchConnection(); // from the start: opening the connection can itself hang
  try { ctx.source = await openSource(); setAddressSource(list => ctx.source.addressInfo?.(list) ?? Promise.resolve(new Map())); }
  catch (e) {
    const name = /test/i.test(pick.network?.label ?? "") ? "the Silt testnet" : "the Silt network";
    clear($("view"), h("div.panel.error", h("span", /reach/i.test(e.message) ? "Can’t reach " + name + "." : explain({message: e.message}) || "Can’t reach " + name + "."), " ", h("button.small", {type: "button", on: {click: () => location.reload()}}, "Try again")));
    return;
  }
  ctx.wallet = createWallet({appName: "siltapp", genesis: () => ctx.source.genesis});
  ctx.source.onHead(renderNetwork);
  ctx.source.onMarkets(ms => { ctx.markets = ms; window.dispatchEvent(new Event("portal:markets")); });
  let unsubAccount = null, watching = null;
  ctx.wallet.onChange(w => {
    if (w.address !== watching) {
      unsubAccount?.(); account = null; watching = w.address;
      if (w.address) unsubAccount = ctx.source.onAccount(w.address, a => { if (watching !== a.address && a.address) return; account = a; ctx.account = a; renderWallet(); window.dispatchEvent(new Event("portal:account")); });
      ctx.account = null;
      window.dispatchEvent(new Event("portal:account"));
    }
    // Close the connect dialog once connected, however the connection finished (it is modal: left
    // open, nothing behind it takes input).
    if (w.status === "connected" && $("connect").open) $("connect").close();
    renderWallet();
    window.dispatchEvent(new Event("portal:wallet"));
  });
  ctx.wallet.resume();
  // Search from every page (block, hash, address, subnet, validator name).
  import("./pages/explorer.mjs").then(m => {
    // Wide screens show the box; narrower ones a magnifier that opens it over the nav.
    const box = $("hsearch"), form = m.searchForm(ctx), input = form.querySelector("input");
    const setOpen = open => { box.classList.toggle("open", open); icon.setAttribute("aria-expanded", String(open)); if (open) input.focus(); };
    const icon = h("button.hsearch-icon", {type: "button", "aria-label": "Search the chain", "aria-expanded": "false", title: "Search block, tx, address, subnet…", on: {click: () => setOpen(!box.classList.contains("open"))}}, magnifier());
    form.addEventListener("submit", () => setOpen(false));
    input.addEventListener("keydown", e => { if (e.key === "Escape") setOpen(false); });
    input.addEventListener("blur", () => setTimeout(() => { if (!box.contains(document.activeElement)) setOpen(false); }, 150));
    form.querySelector("input").after(h("kbd", {title: "Press / to search"}, "/"));
    document.addEventListener("keydown", e => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault(); setOpen(true);
    });
    clear(box, icon, form);
  }).catch(() => {});
  ctx.source.staking?.().then(s => { ctx.validators = s.validators.map(v => ({name: v.name, address: v.stash})); }).catch(() => {});
  document.addEventListener("click", e => { if (menuOpen && !$("wallet").contains(e.target)) { menuOpen = false; renderWallet(); } });
  window.addEventListener("hashchange", route);
  route();
}

main();
